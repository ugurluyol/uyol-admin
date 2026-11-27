"""
UYOL Task Management — Notification Dispatcher & Background Scheduler.
- Always creates in-app notifications (works even while Meta templates await approval).
- Dispatches WhatsApp notifications honoring:
    1) global bot_enabled & workspace whatsapp_events,
    2) employee notification_settings & quiet hours (Asia/Baku),
    3) verified WhatsApp link,
    4) Meta 24-hour customer service window (interactive vs approved template).
- Optionally dispatches email notifications via existing UYOL SMTP server if enabled.
- Background loop (every 60s): 24h & 1h deadline reminders, overdue alerts,
  morning digest (skips weekends if enabled, respects quiet hours), and recurring tasks.
"""

import asyncio
import logging
import os
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Any, Dict, List, Optional, Tuple

from psycopg2.extras import RealDictCursor

from .config import MAIL_DOMAIN, SMTP_HOST, SMTP_PORT
from .db import get_conn
from .tasks_schema import (
    BAKU_TZ,
    DEFAULT_NOTIFICATION_EVENTS,
    format_baku_dt,
    get_workspace_settings,
    is_in_quiet_hours,
    next_task_code,
)
from .whatsapp_client import send_smart_notification
from .whatsapp_parser import PRIORITY_LABELS_AZ, STATUS_LABELS_AZ

logger = logging.getLogger("uyol-tasks-scheduler")


def get_employee_notification_settings(employee_id: int, cur=None) -> Dict[str, Any]:
    def _load(c) -> Dict[str, Any]:
        c.execute("SELECT * FROM notification_settings WHERE employee_id = %s", (employee_id,))
        row = c.fetchone()
        if not row:
            return {
                "employee_id": employee_id,
                "in_app_enabled": True,
                "whatsapp_enabled": True,
                "email_enabled": False,
                "quiet_hours_enabled": True,
                "quiet_start": "22:00",
                "quiet_end": "08:00",
                "morning_digest_enabled": True,
                "events": dict(DEFAULT_NOTIFICATION_EVENTS),
            }
        data = dict(row)
        merged_events = dict(DEFAULT_NOTIFICATION_EVENTS)
        merged_events.update(data.get("events") or {})
        data["events"] = merged_events
        return data

    if cur is not None:
        return _load(cur)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as c:
            return _load(c)


def _send_optional_email(to_email: str, subject: str, body: str) -> None:
    """Best-effort optional email notification via UYOL SMTP if configured."""
    if not to_email or "@" not in to_email:
        return
    smtp_user = os.getenv("TASK_NOTIFY_SMTP_USER", f"no-reply@{MAIL_DOMAIN}")
    smtp_pass = os.getenv("TASK_NOTIFY_SMTP_PASS", "").strip()
    if not smtp_pass:
        return
    try:
        msg = EmailMessage()
        msg["From"] = f"UYOL Tapşırıqlar <{smtp_user}>"
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(body)
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10) as server:
            server.starttls()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)
    except Exception as exc:
        logger.debug("Optional email notification skipped/failed: %s", exc)


async def dispatch_task_notification(
    employee_id: int,
    event_type: str,
    title: str,
    body: str,
    *,
    task_id: Optional[int] = None,
    wa_buttons: Optional[List[Tuple[str, str]]] = None,
    template_name: str = "uyol_task_status_changed",
    template_params: Optional[List[str]] = None,
    respect_quiet_hours: bool = True,
) -> None:
    """Delivers an event notification across enabled channels (in-app, WhatsApp, optional email)."""
    now_baku = datetime.now(BAKU_TZ)
    ws = get_workspace_settings()
    emp_cfg = get_employee_notification_settings(employee_id)

    # 1. Always create in-app notification if user has in_app_enabled
    if emp_cfg.get("in_app_enabled", True):
        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO task_notifications (employee_id, task_id, event_type, title, body, channel)
                        VALUES (%s, %s, %s, %s, %s, 'in_app')
                        """,
                        (employee_id, task_id, event_type, title[:255], body[:2000]),
                    )
        except Exception as exc:
            logger.warning("In-app notification insert failed: %s", exc)

    # Check quiet hours for push channels (WhatsApp / email)
    in_quiet = (
        respect_quiet_hours
        and emp_cfg.get("quiet_hours_enabled", True)
        and is_in_quiet_hours(now_baku, emp_cfg.get("quiet_start", "22:00"), emp_cfg.get("quiet_end", "08:00"))
    )

    # 2. WhatsApp channel
    ws_events = ws.get("whatsapp_events") or DEFAULT_NOTIFICATION_EVENTS
    emp_events = emp_cfg.get("events") or DEFAULT_NOTIFICATION_EVENTS
    wa_allowed = (
        ws.get("bot_enabled", True)
        and ws_events.get(event_type, True)
        and emp_cfg.get("whatsapp_enabled", True)
        and emp_events.get(event_type, True)
        and not in_quiet
    )
    if wa_allowed:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT phone_e164, last_inbound_at
                    FROM employee_whatsapp_links
                    WHERE employee_id = %s AND status = 'verified'
                    """,
                    (employee_id,),
                )
                link = cur.fetchone()
        if link and link.get("phone_e164"):
            await send_smart_notification(
                employee_id=employee_id,
                phone_e164=link["phone_e164"],
                last_inbound_at=link.get("last_inbound_at"),
                freeform_text=f"*{title}*\n{body}",
                freeform_buttons=wa_buttons,
                template_name=template_name,
                template_params=template_params or [title, body],
                task_id=task_id,
            )

    # 3. Optional Email channel
    if emp_cfg.get("email_enabled", False) and not in_quiet:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT email FROM users WHERE id = %s", (employee_id,))
                row = cur.fetchone()
                if row and row[0]:
                    await asyncio.to_thread(_send_optional_email, row[0], f"[UYOL Tapşırıq] {title}", body)


async def run_scheduler_tick() -> None:
    """Single 60-second tick: deadline reminders, overdue alerts, morning digest, recurring tasks."""
    now_utc = datetime.now(timezone.utc)
    now_baku = now_utc.astimezone(BAKU_TZ)
    ws = get_workspace_settings()

    # A. 24h & 1h Deadline Reminders + Overdue Alerts
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # 24h reminders
            if ws.get("reminder_24h_enabled", True):
                cur.execute(
                    """
                    SELECT t.id, t.code, t.title, t.deadline,
                           ARRAY(SELECT employee_id FROM task_assignees WHERE task_id = t.id) AS assignees
                    FROM tasks t
                    WHERE t.deleted_at IS NULL AND t.archived_at IS NULL
                      AND t.status NOT IN ('completed', 'cancelled')
                      AND t.deadline IS NOT NULL
                      AND t.reminded_24h_at IS NULL
                      AND t.deadline > NOW() + INTERVAL '1 hour'
                      AND t.deadline <= NOW() + INTERVAL '24 hours'
                    LIMIT 30
                    """
                )
                rows_24h = cur.fetchall()
                for row in rows_24h:
                    cur.execute("UPDATE tasks SET reminded_24h_at = NOW() WHERE id = %s", (row["id"],))
                    dl_str = format_baku_dt(row["deadline"])
                    for emp_id in (row["assignees"] or []):
                        await dispatch_task_notification(
                            emp_id,
                            "deadline_24h",
                            f"24 saat xatırlatma — {row['code']}",
                            f"*{row['code']}* — {row['title']}\nSon icra tarixi: {dl_str}",
                            task_id=row["id"],
                            wa_buttons=[(f"act:start:{row['code']}", "İcraya götür"), (f"act:done:{row['code']}", "Tamamla")],
                            template_name="uyol_deadline_reminder",
                            template_params=[row["code"], row["title"], "24 saat", dl_str],
                        )

            # 1h reminders
            if ws.get("reminder_1h_enabled", True):
                cur.execute(
                    """
                    SELECT t.id, t.code, t.title, t.deadline,
                           ARRAY(SELECT employee_id FROM task_assignees WHERE task_id = t.id) AS assignees
                    FROM tasks t
                    WHERE t.deleted_at IS NULL AND t.archived_at IS NULL
                      AND t.status NOT IN ('completed', 'cancelled')
                      AND t.deadline IS NOT NULL
                      AND t.reminded_1h_at IS NULL
                      AND t.deadline > NOW()
                      AND t.deadline <= NOW() + INTERVAL '1 hour'
                    LIMIT 30
                    """
                )
                rows_1h = cur.fetchall()
                for row in rows_1h:
                    cur.execute("UPDATE tasks SET reminded_1h_at = NOW() WHERE id = %s", (row["id"],))
                    dl_str = format_baku_dt(row["deadline"])
                    for emp_id in (row["assignees"] or []):
                        await dispatch_task_notification(
                            emp_id,
                            "deadline_1h",
                            f"1 saat qaldı — {row['code']}",
                            f"*{row['code']}* — {row['title']}\nSon icra tarixi: {dl_str}",
                            task_id=row["id"],
                            wa_buttons=[(f"act:start:{row['code']}", "İcraya götür"), (f"act:done:{row['code']}", "Tamamla")],
                            template_name="uyol_deadline_reminder",
                            template_params=[row["code"], row["title"], "1 saat", dl_str],
                        )

            # Overdue alerts (to assignees AND task creator/manager)
            cur.execute(
                """
                SELECT t.id, t.code, t.title, t.deadline, t.created_by,
                       ARRAY(SELECT employee_id FROM task_assignees WHERE task_id = t.id) AS assignees
                FROM tasks t
                WHERE t.deleted_at IS NULL AND t.archived_at IS NULL
                  AND t.status NOT IN ('completed', 'cancelled')
                  AND t.deadline IS NOT NULL
                  AND t.overdue_notified_at IS NULL
                  AND t.deadline < NOW()
                LIMIT 30
                """
            )
            overdue_rows = cur.fetchall()
            for row in overdue_rows:
                cur.execute("UPDATE tasks SET overdue_notified_at = NOW() WHERE id = %s", (row["id"],))
                dl_str = format_baku_dt(row["deadline"])
                recipients = set(row["assignees"] or [])
                if row.get("created_by"):
                    recipients.add(int(row["created_by"]))
                for emp_id in recipients:
                    await dispatch_task_notification(
                        emp_id,
                        "deadline_overdue",
                        f"Gecikmiş tapşırıq — {row['code']}",
                        f"*{row['code']}* — {row['title']}\nSon tarix keçib: {dl_str}",
                        task_id=row["id"],
                        wa_buttons=[(f"act:view:{row['code']}", "Detallara bax"), (f"act:done:{row['code']}", "Tamamla")],
                        template_name="uyol_task_overdue",
                        template_params=[row["code"], row["title"], dl_str, "Komanda üzvü"],
                    )

    # B. Morning Digest (default 09:00 Asia/Baku, skips Saturday/Sunday if configured)
    digest_hhmm = ws.get("morning_digest_time", "09:00")
    skip_weekends = bool(ws.get("skip_weekends_digest", True))
    is_weekend = now_baku.weekday() >= 5
    if not (skip_weekends and is_weekend) and now_baku.strftime("%H:%M") == digest_hhmm:
        today_baku = now_baku.date()
        start_today_utc = datetime(today_baku.year, today_baku.month, today_baku.day, 0, 0, tzinfo=BAKU_TZ).astimezone(timezone.utc)
        end_today_utc = start_today_utc + timedelta(days=1)

        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT u.id,
                           COALESCE(NULLIF(TRIM(u.first_name), ''), u.email) AS first_name,
                           ns.morning_digest_enabled,
                           ns.last_digest_date
                    FROM users u
                    JOIN users_roles ur ON ur.user_id = u.id
                    JOIN roles r ON r.id = ur.role_id
                    LEFT JOIN notification_settings ns ON ns.employee_id = u.id
                    WHERE r.name IN ('SUPER_ADMIN', 'ADMIN', 'OWNER', 'EMPLOYEE')
                      AND COALESCE(u.deleted, FALSE) = FALSE
                      AND COALESCE(u.is_active, TRUE) = TRUE
                    GROUP BY u.id, ns.morning_digest_enabled, ns.last_digest_date
                    """
                )
                team_rows = cur.fetchall()
                for member in team_rows:
                    if member.get("morning_digest_enabled") is False:
                        continue
                    if member.get("last_digest_date") == today_baku:
                        continue
                    emp_id = int(member["id"])
                    cur.execute(
                        """
                        SELECT
                            COUNT(*) AS total_open,
                            COUNT(*) FILTER (WHERE t.deadline >= %s AND t.deadline < %s) AS due_today,
                            COUNT(*) FILTER (WHERE t.deadline < NOW()) AS overdue_cnt
                        FROM tasks t
                        JOIN task_assignees ta ON ta.task_id = t.id
                        WHERE ta.employee_id = %s
                          AND t.deleted_at IS NULL AND t.archived_at IS NULL
                          AND t.status NOT IN ('completed', 'cancelled')
                        """,
                        (start_today_utc, end_today_utc, emp_id),
                    )
                    counts = cur.fetchone() or {}
                    total_open = int(counts.get("total_open") or 0)
                    due_today = int(counts.get("due_today") or 0)
                    overdue_cnt = int(counts.get("overdue_cnt") or 0)

                    cur.execute(
                        """
                        INSERT INTO notification_settings (employee_id, last_digest_date)
                        VALUES (%s, %s)
                        ON CONFLICT (employee_id) DO UPDATE SET last_digest_date = EXCLUDED.last_digest_date
                        """,
                        (emp_id, today_baku),
                    )
                    if total_open == 0:
                        continue
                    fname = member["first_name"]
                    await dispatch_task_notification(
                        emp_id,
                        "morning_digest",
                        "Səhər tapşırıq xülasəsi",
                        f"Sabahınız xeyir, {fname}! Bu gün {due_today} tapşırığınız, {overdue_cnt} gecikmiş və cəmi {total_open} açıq tapşırığınız var.",
                        wa_buttons=[("menu:today", "Bu gün"), ("menu:my_tasks", "Tapşırıqlarım")],
                        template_name="uyol_morning_digest",
                        template_params=[fname, str(due_today), str(overdue_cnt), str(total_open)],
                    )

    # C. Recurring Tasks Generator
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT rr.*, t.title, t.description, t.priority, t.category, t.created_by,
                       t.related_entity_type, t.related_entity_id, t.estimated_minutes,
                       ARRAY(SELECT employee_id FROM task_assignees WHERE task_id = t.id) AS assignees,
                       ARRAY(SELECT employee_id FROM task_watchers WHERE task_id = t.id) AS watchers
                FROM task_recurrence_rules rr
                JOIN tasks t ON t.id = rr.task_id
                WHERE rr.is_active = TRUE
                  AND rr.next_run_at IS NOT NULL
                  AND rr.next_run_at <= NOW()
                  AND t.deleted_at IS NULL
                LIMIT 20
                """
            )
            due_rules = cur.fetchall()
            for rule in due_rules:
                freq = rule["frequency"]
                iv = max(1, int(rule.get("interval_val") or 1))
                delta = timedelta(days=iv) if freq == "daily" else (
                    timedelta(weeks=iv) if freq == "weekly" else timedelta(days=30 * iv)
                )
                new_deadline = rule["next_run_at"] + delta
                new_code = next_task_code(cur)
                cur.execute(
                    """
                    INSERT INTO tasks (
                        code, title, description, status, priority, deadline, category,
                        created_by, related_entity_type, related_entity_id, estimated_minutes, source
                    ) VALUES (%s, %s, %s, 'new', %s, %s, %s, %s, %s, %s, %s, 'recurrence')
                    RETURNING id
                    """,
                    (
                        new_code, rule["title"], rule["description"], rule["priority"],
                        new_deadline, rule["category"], rule["created_by"],
                        rule["related_entity_type"], rule["related_entity_id"], rule["estimated_minutes"],
                    ),
                )
                new_task_id = cur.fetchone()["id"]
                for emp_id in (rule["assignees"] or []):
                    cur.execute(
                        "INSERT INTO task_assignees (task_id, employee_id, assigned_by) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                        (new_task_id, emp_id, rule["created_by"]),
                    )
                for emp_id in (rule["watchers"] or []):
                    cur.execute(
                        "INSERT INTO task_watchers (task_id, employee_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                        (new_task_id, emp_id),
                    )
                cur.execute(
                    """
                    INSERT INTO task_activity_log (task_id, actor_id, action, new_value, source)
                    VALUES (%s, %s, 'created', %s, 'recurrence')
                    """,
                    (new_task_id, rule["created_by"], f"Təkrarlanma qaydası ({freq}) ilə yaradıldı"),
                )
                cur.execute(
                    """
                    UPDATE task_recurrence_rules
                    SET last_generated_at = NOW(), next_run_at = %s
                    WHERE id = %s
                    """,
                    (new_deadline, rule["id"]),
                )


async def scheduler_loop() -> None:
    """Runs background task scheduler safely every 60 seconds."""
    logger.info("UYOL Tasks background scheduler started (60s interval)")
    while True:
        try:
            await run_scheduler_tick()
        except asyncio.CancelledError:
            logger.info("UYOL Tasks scheduler stopped")
            break
        except Exception as exc:
            logger.exception("Scheduler tick error: %s", exc)
        await asyncio.sleep(60)
