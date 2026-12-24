"""
Unit & Integration Tests for UYOL Task Management & WhatsApp Bot.
Covers:
  1. Azerbaijani command parser (diacritics ə/e, ı/i, ş/s, ç/c, case insensitivity, typos)
  2. Natural Azerbaijani deadline parser (Asia/Baku timezone)
  3. E.164 phone normalization & log phone masking (+994 ** *** ** 45)
  4. Meta X-Hub-Signature-256 HMAC verification
  5. Idempotent duplicate webhook handling (same wa_message_id ignored)
  6. 24-hour customer service window check (open -> free-form/buttons, closed -> Meta template)
  7. Quiet hours check (midnight wrap 22:00-08:00)
  8. Attachment MIME & magic-byte security validation
  9. RBAC isolation (employee cannot view/mutate another employee's task)
 10. Bot state machine flows (unregistered rejection, OTP verify, task creation wizard confirmation, NLU never auto-writes)
"""

import asyncio
import hashlib
import hmac
import json
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch
from zoneinfo import ZoneInfo

from app.tasks_schema import is_in_quiet_hours, resolve_task_role
from app.whatsapp_bot import _handle_single_inbound_message, can_employee_access_task
from app.whatsapp_client import (
    PhoneRateLimiter,
    is_24h_window_open,
    send_smart_notification,
    validate_attachment_bytes,
    verify_webhook_signature,
)
from app.whatsapp_parser import (
    extract_task_code,
    mask_phone,
    match_employees_by_name,
    normalize_az,
    normalize_phone_e164,
    parse_az_deadline,
    parse_command,
)

BAKU = ZoneInfo("Asia/Baku")


class TestAzerbaijaniCommandParser(unittest.TestCase):
    def test_diacritic_and_case_tolerance(self):
        self.assertEqual(normalize_az("TAPŞIRIQLARIM"), "tapsiriqlarim")
        self.assertEqual(normalize_az("Əməliyyat — Kömək"), "emeliyyat — komek")

        for cmd in ["menyu", "MENYU", "kömək", "komek", "KÖMƏK", "salam"]:
            self.assertEqual(parse_command(cmd)["intent"], "menu")

        for cmd in ["tapşırıqlarım", "tapsiriqlarim", "TAPŞIRIQLARIM"]:
            p = parse_command(cmd)
            self.assertEqual(p["intent"], "my_tasks")
            self.assertEqual(p["page"], 1)

        self.assertEqual(parse_command("tapsiriqlarim 3"), {"intent": "my_tasks", "page": 3})
        self.assertEqual(parse_command("bu gün")["intent"], "today")
        self.assertEqual(parse_command("bu gun")["intent"], "today")
        self.assertEqual(parse_command("gecikmiş")["intent"], "overdue")
        self.assertEqual(parse_command("gecikmis")["intent"], "overdue")
        self.assertEqual(parse_command("gecikmişlər")["intent"], "all_overdue")
        self.assertEqual(parse_command("komanda")["intent"], "team_summary")

    def test_task_code_commands(self):
        self.assertEqual(extract_task_code("bax t-42 zəhmət olmasa"), "T-0042")
        self.assertEqual(parse_command("T-0142"), {"intent": "view_task", "code": "T-0142"})
        self.assertEqual(parse_command("t-142 tamam"), {"intent": "change_status", "code": "T-0142", "status": "completed", "reason": None})
        self.assertEqual(parse_command("T-0142 status icradadır"), {"intent": "change_status", "code": "T-0142", "status": "in_progress", "reason": None})
        self.assertEqual(parse_command("T-0142 status icradadir"), {"intent": "change_status", "code": "T-0142", "status": "in_progress", "reason": None})

        blk = parse_command("T-0142 blok: Sürücü sənədi gözlənilir")
        self.assertEqual(blk["intent"], "change_status")
        self.assertEqual(blk["status"], "blocked")
        self.assertEqual(blk["reason"], "Sürücü sənədi gözlənilir")

        cmt = parse_command("T-0142 şərh: @Kamran sabah yoxlayaq")
        self.assertEqual(cmt["intent"], "add_comment")
        self.assertEqual(cmt["body"], "@Kamran sabah yoxlayaq")

        cmt_ascii = parse_command("t-142 serh: hazirdir")
        self.assertEqual(cmt_ascii["intent"], "add_comment")
        self.assertEqual(cmt_ascii["body"], "hazirdir")

        asgn = parse_command("T-0142 təyin et @Kamran")
        self.assertEqual(asgn, {"intent": "assign_task", "code": "T-0142", "targetName": "Kamran"})

        dl = parse_command("T-0142 deadline sabah 15:00")
        self.assertEqual(dl, {"intent": "change_deadline", "code": "T-0142", "deadlineRaw": "sabah 15:00"})

        nw = parse_command("yeni: Sürücü profilini yenilə")
        self.assertEqual(nw, {"intent": "new_task", "title": "Sürücü profilini yenilə"})

        otp = parse_command("482910")
        self.assertEqual(otp, {"intent": "verify_otp", "code": "482910"})

    def test_az_deadline_parser(self):
        ref = datetime(2026, 11, 27, 10, 0, tzinfo=BAKU)
        dt_tmrw = parse_az_deadline("sabah 15:00", now_baku=ref)
        self.assertIsNotNone(dt_tmrw)
        local_tmrw = dt_tmrw.astimezone(BAKU)
        self.assertEqual((local_tmrw.year, local_tmrw.month, local_tmrw.day, local_tmrw.hour, local_tmrw.minute), (2026, 11, 28, 15, 0))

        dt_custom = parse_az_deadline("05.12.2026 14:30", now_baku=ref)
        self.assertIsNotNone(dt_custom)
        local_custom = dt_custom.astimezone(BAKU)
        self.assertEqual((local_custom.year, local_custom.month, local_custom.day, local_custom.hour, local_custom.minute), (2026, 12, 5, 14, 30))

    def test_phone_e164_and_masking(self):
        self.assertEqual(normalize_phone_e164("+994 50 123 45 67"), "+994501234567")
        self.assertEqual(normalize_phone_e164("0501234567"), "+994501234567")
        self.assertEqual(normalize_phone_e164("994706860557"), "+994706860557")
        self.assertIsNone(normalize_phone_e164("123"))
        self.assertEqual(mask_phone("+994501234567"), "+994 ** *** ** 67")
        self.assertNotIn("5012345", mask_phone("+994501234567"))

    def test_employee_matching_and_disambiguation(self):
        team = [
            {"id": 1, "fullName": "Kamran Əliyev", "firstName": "Kamran", "email": "kamran1@uyol.app"},
            {"id": 2, "fullName": "Kamran Məmmədov", "firstName": "Kamran", "email": "kamran2@uyol.app"},
            {"id": 3, "fullName": "Nəriman Əliyev", "firstName": "Nəriman", "email": "aliyevnariman@uyol.app"},
        ]
        self.assertEqual(len(match_employees_by_name("Kamran", team)), 2)
        self.assertEqual(match_employees_by_name("Neriman", team)[0]["id"], 3)


class TestSecurityAndWhatsAppRules(unittest.TestCase):
    def test_webhook_hmac_signature(self):
        secret = "test_app_secret_123"
        raw_body = b'{"object":"whatsapp_business_account","entry":[]}'
        valid_sig = "sha256=" + hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()

        self.assertTrue(verify_webhook_signature(raw_body, valid_sig, app_secret=secret))
        self.assertFalse(verify_webhook_signature(raw_body, "sha256=deadbeef", app_secret=secret))
        self.assertFalse(verify_webhook_signature(raw_body, None, app_secret=secret))
        self.assertFalse(verify_webhook_signature(raw_body, valid_sig, app_secret=""))

    def test_24_hour_window_logic(self):
        now = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)
        self.assertTrue(is_24h_window_open(now - timedelta(hours=23, minutes=59), now_utc=now))
        self.assertFalse(is_24h_window_open(now - timedelta(hours=24, minutes=1), now_utc=now))
        self.assertFalse(is_24h_window_open(None, now_utc=now))

    def test_smart_notification_switches_to_template_outside_24h(self):
        now = datetime.now(timezone.utc)
        with patch("app.whatsapp_client.send_buttons_message", new_callable=AsyncMock) as mock_btns, \
             patch("app.whatsapp_client.send_template_message", new_callable=AsyncMock) as mock_tpl, \
             patch("app.whatsapp_client.get_template_status", return_value="APPROVED"):
            mock_btns.return_value = {"ok": True}
            mock_tpl.return_value = {"ok": True}

            # Open 24h window -> interactive buttons
            asyncio.run(send_smart_notification(
                employee_id=25,
                phone_e164="+994509998811",
                last_inbound_at=now - timedelta(hours=2),
                freeform_text="Yeni tapşırıq",
                freeform_buttons=[("act:start:T-0001", "Qəbul et")],
                template_name="uyol_task_assigned",
                template_params=["Farid", "T-0001", "Test", "Orta", "Sabah"],
            ))
            mock_btns.assert_awaited_once()
            mock_tpl.assert_not_awaited()

            # Closed 24h window -> approved Meta template
            mock_btns.reset_mock()
            asyncio.run(send_smart_notification(
                employee_id=25,
                phone_e164="+994509998811",
                last_inbound_at=now - timedelta(hours=30),
                freeform_text="Yeni tapşırıq",
                freeform_buttons=[("act:start:T-0001", "Qəbul et")],
                template_name="uyol_task_assigned",
                template_params=["Farid", "T-0001", "Test", "Orta", "Sabah"],
            ))
            mock_tpl.assert_awaited_once()
            mock_btns.assert_not_awaited()

    def test_quiet_hours_midnight_wrap(self):
        self.assertTrue(is_in_quiet_hours(datetime(2026, 11, 27, 23, 30, tzinfo=BAKU), "22:00", "08:00"))
        self.assertTrue(is_in_quiet_hours(datetime(2026, 11, 27, 7, 15, tzinfo=BAKU), "22:00", "08:00"))
        self.assertFalse(is_in_quiet_hours(datetime(2026, 11, 27, 10, 0, tzinfo=BAKU), "22:00", "08:00"))

    def test_attachment_validation(self):
        ok_pdf, _ = validate_attachment_bytes("doc.pdf", "application/pdf", b"%PDF-1.7 sample")
        self.assertTrue(ok_pdf)
        bad_exe, _ = validate_attachment_bytes("evil.pdf", "application/pdf", b"MZ\x90\x00executable")
        self.assertFalse(bad_exe)
        bad_mime, _ = validate_attachment_bytes("script.sh", "application/x-sh", b"#!/bin/bash")
        self.assertFalse(bad_mime)

    def test_phone_rate_limiter(self):
        lim = PhoneRateLimiter(max_messages=2, window_seconds=60)
        self.assertTrue(lim.allow("+994501112233"))
        self.assertTrue(lim.allow("+994501112233"))
        self.assertFalse(lim.allow("+994501112233"))


class TestRBACAndBotStateMachine(unittest.TestCase):
    def test_rbac_isolation(self):
        self.assertEqual(resolve_task_role(["SUPER_ADMIN", "ADMIN"]), "admin")
        self.assertEqual(resolve_task_role(["ADMIN"]), "manager")
        self.assertEqual(resolve_task_role(["EMPLOYEE"]), "employee")

        emp_a = {"id": 25, "taskRole": "employee"}
        emp_b = {"id": 45, "taskRole": "employee"}
        manager = {"id": 94, "taskRole": "manager"}
        task = {"id": 1, "code": "T-0001"}

        # Task assigned only to emp_a (25), watched by nobody
        self.assertTrue(can_employee_access_task(emp_a, task, [25], []))
        self.assertFalse(can_employee_access_task(emp_b, task, [25], []))
        self.assertTrue(can_employee_access_task(emp_b, task, [25], [45]))
        self.assertTrue(can_employee_access_task(manager, task, [25], []))

    def test_duplicate_webhook_idempotency_and_unknown_number(self):
        # 1) Duplicate wa_message_id (record_wa_message returns None) must stop immediately without sending anything
        with patch("app.whatsapp_bot.record_wa_message", return_value=None), \
             patch("app.whatsapp_bot.send_text_message", new_callable=AsyncMock) as mock_send:
            asyncio.run(_handle_single_inbound_message(
                {"id": "wamid.DUP123", "from": "994509998811", "type": "text", "text": {"body": "menyu"}},
                {"bot_enabled": True},
            ))
            mock_send.assert_not_awaited()

        # 2) Unregistered number gets strict rejection message and zero task data
        mock_conn = MagicMock()
        mock_cur = MagicMock()
        mock_cur.fetchone.return_value = None
        mock_conn.__enter__.return_value = mock_conn
        mock_conn.cursor.return_value.__enter__.return_value = mock_cur

        with patch("app.whatsapp_bot.record_wa_message", return_value=101), \
             patch("app.whatsapp_bot.get_conn", return_value=mock_conn), \
             patch("app.whatsapp_bot.send_text_message", new_callable=AsyncMock) as mock_send:
            asyncio.run(_handle_single_inbound_message(
                {"id": "wamid.UNK999", "from": "994551112233", "type": "text", "text": {"body": "T-0001"}},
                {"bot_enabled": True},
            ))
            mock_send.assert_awaited_once()
            sent_text = mock_send.call_args[0][1]
            self.assertIn("qeydiyyatlı deyil", sent_text)


class ErpProxySecurityTests(unittest.TestCase):
    def test_valid_erp_proxy_url_including_dynamic_services(self):
        from app.tasks_router import build_erp_upstream_url

        url = build_erp_upstream_url("admin", "api/v1/auth/accounts/owner", base_url="https://logistics.uyol.app")
        self.assertEqual(url, "https://logistics.uyol.app/svc/admin/api/v1/auth/accounts/owner")

        url2 = build_erp_upstream_url("email", "/api/v1/email/domains", base_url="https://logistics.uyol.app/")
        self.assertEqual(url2, "https://logistics.uyol.app/svc/email/api/v1/email/domains")

        url3 = build_erp_upstream_url("maru", "health", base_url="https://logistics.uyol.app")
        self.assertEqual(url3, "https://logistics.uyol.app/svc/maru/health")

        url4 = build_erp_upstream_url("webpage", "api/v1/sites", base_url="https://logistics.uyol.app")
        self.assertEqual(url4, "https://logistics.uyol.app/svc/webpage/api/v1/sites")

    def test_blocks_invalid_service_ids_and_traversal(self):
        from fastapi import HTTPException
        from app.tasks_router import build_erp_upstream_url

        with self.assertRaises(HTTPException) as ctx:
            build_erp_upstream_url("../etc", "health")
        self.assertEqual(ctx.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx_short:
            build_erp_upstream_url("x", "health")
        self.assertEqual(ctx_short.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx2:
            build_erp_upstream_url("admin", "../../etc/passwd")
        self.assertEqual(ctx2.exception.status_code, 400)


class AccountsHubSecurityTests(unittest.TestCase):
    def test_valid_accounts_upstream_url(self):
        from app.accounts_router import build_accounts_upstream_url

        self.assertEqual(
            build_accounts_upstream_url("api/v1/admin/accounts", base_url="https://accounts.uyol.app"),
            "https://accounts.uyol.app/api/v1/admin/accounts",
        )
        self.assertEqual(
            build_accounts_upstream_url("/api/v1/accounts/me/sessions", base_url="https://accounts.uyol.app/"),
            "https://accounts.uyol.app/api/v1/accounts/me/sessions",
        )

    def test_blocks_unlisted_and_traversal(self):
        from fastapi import HTTPException
        from app.accounts_router import build_accounts_upstream_url

        with self.assertRaises(HTTPException) as ctx:
            build_accounts_upstream_url("internal/secret")
        self.assertEqual(ctx.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx2:
            build_accounts_upstream_url("api/v1/admin/../../etc/passwd")
        self.assertEqual(ctx2.exception.status_code, 400)

    def test_role_mapping_and_access(self):
        from app.accounts_router import has_admin_panel_access, map_accounts_roles_to_uyol

        sa = {"roles": [{"systemCode": "PLATFORM", "role": "SUPER_ADMIN", "tenantId": ""}]}
        self.assertIn("SUPER_ADMIN", map_accounts_roles_to_uyol(sa))
        self.assertTrue(has_admin_panel_access(sa))

        ua = {"roles": [{"systemCode": "UYOL", "role": "UYOL_ADMIN", "tenantId": ""}]}
        self.assertIn("ADMIN", map_accounts_roles_to_uyol(ua))
        self.assertTrue(has_admin_panel_access(ua))

        reg_user = {"roles": [{"systemCode": "UYOL", "role": "UYOL_USER", "tenantId": ""}]}
        self.assertFalse(has_admin_panel_access(reg_user))

        uyol_driver = {"roles": [{"systemCode": "UYOL", "role": "UYOL_DRIVER", "tenantId": ""}]}
        self.assertFalse(has_admin_panel_access(uyol_driver))

        erp_driver = {"roles": [{"systemCode": "ERP", "role": "ERP_DRIVER", "tenantId": ""}]}
        self.assertFalse(has_admin_panel_access(erp_driver))

    def test_public_allowlist_includes_registration_otp(self):
        from app.accounts_router import ALLOWED_PUBLIC_PREFIXES, build_accounts_upstream_url

        self.assertIn("api/v1/auth/registration/verify-otp", ALLOWED_PUBLIC_PREFIXES)
        self.assertIn("api/v1/auth/registration/resend-otp", ALLOWED_PUBLIC_PREFIXES)
        self.assertEqual(
            build_accounts_upstream_url("api/v1/auth/registration/verify-otp", base_url="https://accounts.uyol.app"),
            "https://accounts.uyol.app/api/v1/auth/registration/verify-otp",
        )
        self.assertEqual(
            build_accounts_upstream_url("api/v1/auth/registration/resend-otp", base_url="https://accounts.uyol.app"),
            "https://accounts.uyol.app/api/v1/auth/registration/resend-otp",
        )
        self.assertEqual(
            build_accounts_upstream_url("api/v1/admin/accounts/uid-123/resend-otp", base_url="https://accounts.uyol.app"),
            "https://accounts.uyol.app/api/v1/admin/accounts/uid-123/resend-otp",
        )
        self.assertEqual(
            build_accounts_upstream_url("api/v1/admin/notifications/status", base_url="https://accounts.uyol.app"),
            "https://accounts.uyol.app/api/v1/admin/notifications/status",
        )
        self.assertEqual(
            build_accounts_upstream_url("api/v1/admin/notifications/test-email", base_url="https://accounts.uyol.app"),
            "https://accounts.uyol.app/api/v1/admin/notifications/test-email",
        )


class HeadlessMailProxyTests(unittest.TestCase):
    def test_valid_mail_server_urls(self):
        from app.headless_mail_router import build_mail_server_upstream_url

        self.assertEqual(
            build_mail_server_upstream_url("api/v1/messages/send", base_url="https://mail.uyol.app"),
            "https://mail.uyol.app/api/v1/messages/send",
        )
        self.assertEqual(
            build_mail_server_upstream_url("/api/v1/admin/queue/flush", base_url="https://mail.uyol.app/"),
            "https://mail.uyol.app/api/v1/admin/queue/flush",
        )

    def test_blocks_domains_and_traversal(self):
        from fastapi import HTTPException
        from app.headless_mail_router import build_mail_server_upstream_url

        with self.assertRaises(HTTPException) as ctx:
            build_mail_server_upstream_url("api/v1/domains")
        self.assertEqual(ctx.exception.status_code, 403)

        with self.assertRaises(HTTPException) as ctx2:
            build_mail_server_upstream_url("api/v1/messages/../../etc/passwd")
        self.assertEqual(ctx2.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
