"""
UYOL WhatsApp Bot — DB-backed State Machine (15-minute session TTL).
Handles:
- Unregistered phone rejection (leaks ZERO internal data).
- 6-digit OTP verification flow (10-minute validity).
- Interactive menu (list/buttons) + full Azerbaijani text commands (diacritic-tolerant).
- Multi-step task creation wizard ("yeni: Başlıq" -> description -> assignee -> priority -> deadline -> confirmation).
- Task card display ("T-0142") + quick action buttons ([İcraya götür], [Tamamla], [Şərh yaz], [Fayl əlavə et]).
- Inline updates: status, tamam, blok: səbəb, şərh:, təyin et @ad, deadline, prioritet.
- Media attachment confirmation ("Bu fayl T-0142-yə əlavə olunsun?").
- Voice note transcription + confirmation before task/comment creation.
- Manager/Admin commands: "komanda", "gecikmişlər".
- Optional LLM NLU free-text parsing (ALWAYS shows confirmation card; NEVER writes without confirmation).
- Strict RBAC: employees can ONLY view/update tasks assigned to or watched by them.
"""

import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from psycopg2.extras import RealDictCursor

from .db import get_conn
from .tasks_schema import (
    BAKU_TZ,
    format_baku_dt,
    get_employee_by_id,
    get_team_directory,
    get_workspace_settings,
    next_task_code,
)
from .tasks_scheduler import dispatch_task_notification
from .whatsapp_client import (
    download_wa_media,
    record_wa_message,
    save_attachment_file,
    send_buttons_message,
    send_list_message,
    send_text_message,
    update_wa_message_status,
    validate_attachment_bytes,
    wa_inbound_limiter,
)
from .whatsapp_parser import (
    PRIORITY_ALIASES,
    PRIORITY_LABELS_AZ,
    STATUS_LABELS_AZ,
    extract_task_code,
    mask_phone,
    match_employees_by_name,
    normalize_az,
    normalize_phone_e164,
    parse_az_deadline,
    parse_command,
    parse_natural_language_task,
    transcribe_audio_bytes,
)

logger = logging.getLogger("uyol-wa-bot")
SESSION_TTL_MINUTES = 15


# ---------------------------------------------------------------------------
# RBAC & Task Lookup Helpers
# ---------------------------------------------------------------------------


def can_employee_access_task(employee: Dict[str, Any], task_row: Dict[str, Any], assignees: List[int], watchers: List[int]) -> bool:
    """Strict RBAC check: Admin/Manager see all; Employee sees ONLY assigned or watched tasks."""
    if employee.get("taskRole") in ("admin", "manager"):
        return True
    emp_id = int(employee["id"])
    return emp_id in assignees or emp_id in watchers


def can_employee_assign(employee: Dict[str, Any], ws_settings: Dict[str, Any]) -> bool:
    if employee.get("taskRole") in ("admin", "manager"):
        return True
    return bool(ws_settings.get("employee_can_assign", False))


def _load_task_by_code(code: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT t.*,
                       ARRAY(SELECT employee_id FROM task_assignees WHERE task_id = t.id) AS assignee_ids,
                       ARRAY(SELECT employee_id FROM task_watchers WHERE task_id = t.id) AS watcher_ids,
                       (
                           SELECT body FROM task_comments
                           WHERE task_id = t.id ORDER BY created_at DESC LIMIT 1
                       ) AS last_comment
                FROM tasks t
                WHERE UPPER(t.code) = UPPER(%s) AND t.deleted_at IS NULL
                """,
                (code,),
            )
            row = cur.fetchone()
            return dict(row) if row else None


# ---------------------------------------------------------------------------
# Session Management (15-min TTL in PostgreSQL bot_sessions)
# ---------------------------------------------------------------------------


def get_bot_session(employee_id: int) -> Dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SELECT * FROM bot_sessions WHERE employee_id = %s", (employee_id,))
            row = cur.fetchone()
            if not row:
                return {"state": "idle", "context": {}, "last_task_id": None, "last_task_code": None}
            now = datetime.now(timezone.utc)
            if row["expires_at"] and row["expires_at"] < now:
                # Session expired after 15 minutes — reset state to idle, keep last_task_code gently cleared
                return {"state": "idle", "context": {}, "last_task_id": None, "last_task_code": None}
            return {
                "state": row["state"] or "idle",
                "context": row["context"] or {},
                "last_task_id": row["last_task_id"],
                "last_task_code": row["last_task_code"],
            }


def save_bot_session(
    employee_id: int,
    phone_e164: str,
    state: str,
    context: Dict[str, Any],
    *,
    last_task_id: Optional[int] = None,
    last_task_code: Optional[str] = None,
) -> None:
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=SESSION_TTL_MINUTES)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO bot_sessions (employee_id, phone_e164, state, context, last_task_id, last_task_code, expires_at, updated_at)
                VALUES (%s, %s, %s, %s::jsonb, %s, %s, %s, NOW())
                ON CONFLICT (employee_id) DO UPDATE SET
                    phone_e164 = EXCLUDED.phone_e164,
                    state = EXCLUDED.state,
                    context = EXCLUDED.context,
                    last_task_id = COALESCE(EXCLUDED.last_task_id, bot_sessions.last_task_id),
                    last_task_code = COALESCE(EXCLUDED.last_task_code, bot_sessions.last_task_code),
                    expires_at = EXCLUDED.expires_at,
                    updated_at = NOW()
                """,
                (employee_id, phone_e164, state, json.dumps(context, ensure_ascii=False), last_task_id, last_task_code, expires_at),
            )


def clear_bot_session(employee_id: int, phone_e164: str) -> None:
    save_bot_session(employee_id, phone_e164, "idle", {})


# ---------------------------------------------------------------------------
# Menu & Formatting Helpers
# ---------------------------------------------------------------------------


def _format_task_card(task: Dict[str, Any], team_map: Dict[int, Dict[str, Any]]) -> str:
    st_label = STATUS_LABELS_AZ.get(task["status"], task["status"])
    pr_label = PRIORITY_LABELS_AZ.get(task["priority"], task["priority"])
    dl_str = format_baku_dt(task.get("deadline"))
    assignees = [team_map[i]["fullName"] for i in (task.get("assignee_ids") or []) if i in team_map]
    assignee_str = ", ".join(assignees) if assignees else "Təyin edilməyib"
    lines = [
        f"📋 *{task['code']}* — {task['title']}",
        f"• Status: *{st_label}*",
        f"• Prioritet: *{pr_label}*",
        f"• Son tarix: {dl_str}",
        f"• Məsul: {assignee_str}",
    ]
    if task.get("category"):
        lines.append(f"• Kateqoriya: {task['category']}")
    if task.get("status_reason"):
        lines.append(f"• Səbəb: {task['status_reason']}")
    if task.get("last_comment"):
        lines.append(f"• Son şərh: _{task['last_comment'][:140]}_")
    return "\n".join(lines)


async def _send_main_menu(phone_e164: str, employee: Dict[str, Any]) -> None:
    rows = [
        {"id": "menu:my_tasks", "title": "Mənim tapşırıqlarım", "description": "Sizə təyin olunan açıq tapşırıqlar"},
        {"id": "menu:new_task", "title": "Yeni tapşırıq", "description": "Addım-addım yeni tapşırıq yaradın"},
        {"id": "menu:today", "title": "Bu gün / Gecikmiş", "description": "Bu gün bitən və vaxtı keçən tapşırıqlar"},
        {"id": "menu:search", "title": "Axtarış", "description": "Kod, başlıq və ya təsvirlə tapşırıq tapın"},
        {"id": "menu:help", "title": "Kömək", "description": "Bütün sürətli mətn komandaları"},
    ]
    if employee.get("taskRole") in ("admin", "manager"):
        rows.append({"id": "menu:team", "title": "Komanda xülasəsi", "description": "Əməkdaş üzrə açıq və gecikmiş saylar"})
        rows.append({"id": "menu:all_overdue", "title": "Bütün gecikmişlər", "description": "Komandanın vaxtı keçmiş tapşırıqları"})

    await send_list_message(
        phone_e164,
        f"Salam, {employee['fullName']}! UYOL Tapşırıq Botuna xoş gəlmisiniz. Aşağıdakı menyudan seçim edin və ya komanda yazın:",
        "Menyunu aç",
        [{"title": "Əsas əməliyyatlar", "rows": rows}],
        header="UYOL Tapşırıq İdarəetməsi",
        footer="İstənilən vaxt 'menyu' yazın",
        employee_id=employee["id"],
    )


async def _send_help_text(phone_e164: str, employee: Dict[str, Any]) -> None:
    lines = [
        "📖 *UYOL Tapşırıq Botu — Sürətli Komandalar*",
        "• `menyu` / `kömək` — Əsas menyunu göstərir",
        "• `tapşırıqlarım` — Açıq tapşırıqlarınız (məs: `tapşırıqlarım 2`)",
        "• `bu gün` — Bu gün son tarixi olanlar",
        "• `gecikmiş` — Vaxtı keçmiş tapşırıqlarınız",
        "• `T-0142` — Tapşırıq kartı və sürətli düymələr",
        "• `yeni: Başlıq` — Yeni tapşırıq yaratma axını",
        "• `T-0142 status icradadır` — Statusu dəyişir",
        "• `T-0142 tamam` — Tapşırığı tamamlayır",
        "• `T-0142 blok: səbəb` — Bloklayır (səbəb məcburidir)",
        "• `T-0142 şərh: mətn` — Şərh əlavə edir",
        "• `T-0142 deadline sabah 15:00` — Son tarixi yeniləyir",
        "• `T-0142 təyin et @ad` — Başqa əməkdaşa təyin edir",
        "• `axtar: söz` — Tapşırıq axtarışı",
        "📎 Şəkil/PDF/səs göndərib ən son açılmış tapşırığa əlavə edə bilərsiniz.",
    ]
    if employee.get("taskRole") in ("admin", "manager"):
        lines.extend([
            "\n👔 *Menecer / Admin komandaları:*",
            "• `komanda` — Əməkdaş üzrə açıq/gecikmiş xülasə",
            "• `gecikmişlər` — Komandadakı bütün gecikmiş tapşırıqlar",
            "• `T-0142 prioritet yüksək` — Prioriteti dəyişir",
        ])
    await send_text_message(phone_e164, "\n".join(lines), employee_id=employee["id"])


async def _send_task_card_with_actions(phone_e164: str, employee: Dict[str, Any], task: Dict[str, Any]) -> None:
    team_map = {m["id"]: m for m in get_team_directory()}
    card_text = _format_task_card(task, team_map)
    save_bot_session(
        employee["id"],
        phone_e164,
        "idle",
        {},
        last_task_id=task["id"],
        last_task_code=task["code"],
    )
    # Meta interactive button limit is 3 buttons; choose the 3 most contextual + note file option in footer
    code = task["code"]
    buttons: List[Tuple[str, str]] = []
    if task["status"] not in ("in_progress", "completed"):
        buttons.append((f"act:start:{code}", "İcraya götür"))
    if task["status"] != "completed":
        buttons.append((f"act:done:{code}", "Tamamla"))
    buttons.append((f"act:comment:{code}", "Şərh yaz"))
    if len(buttons) < 3:
        buttons.append((f"act:attach:{code}", "Fayl əlavə et"))

    await send_buttons_message(
        phone_e164,
        card_text,
        buttons[:3],
        footer=f"Fayl əlavə etmək üçün faylı göndərin ({code})",
        task_id=task["id"],
        employee_id=employee["id"],
    )


# ---------------------------------------------------------------------------
# Core Task Mutations Executed From WhatsApp (logged as source='whatsapp')
# ---------------------------------------------------------------------------


async def _execute_status_change(
    employee: Dict[str, Any],
    phone_e164: str,
    task: Dict[str, Any],
    new_status: str,
    reason: Optional[str],
) -> None:
    if new_status in ("blocked", "cancelled") and not (reason or "").strip():
        save_bot_session(
            employee["id"],
            phone_e164,
            "awaiting_block_reason",
            {"task_code": task["code"], "target_status": new_status},
            last_task_id=task["id"],
            last_task_code=task["code"],
        )
        label = STATUS_LABELS_AZ.get(new_status, new_status)
        await send_text_message(
            phone_e164,
            f"*{task['code']}* tapşırığını *{label}* statusuna keçirmək üçün səbəb yazın:",
            task_id=task["id"],
            employee_id=employee["id"],
        )
        return

    old_status = task["status"]
    completed_expr = "NOW()" if new_status == "completed" else "NULL"
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                UPDATE tasks
                SET status = %s,
                    status_reason = %s,
                    completed_at = {completed_expr},
                    updated_at = NOW()
                WHERE id = %s
                """,
                (new_status, (reason or "").strip() or None, task["id"]),
            )
            cur.execute(
                """
                INSERT INTO task_activity_log (task_id, actor_id, action, field_name, old_value, new_value, source)
                VALUES (%s, %s, 'status_changed', 'status', %s, %s, 'whatsapp')
                """,
                (task["id"], employee["id"], old_status, new_status),
            )

    new_label = STATUS_LABELS_AZ.get(new_status, new_status)
    await send_text_message(
        phone_e164,
        f"✅ *{task['code']}* statusu *{new_label}* olaraq yeniləndi."
        + (f"\nSəbəb: {reason}" if reason else ""),
        task_id=task["id"],
        employee_id=employee["id"],
    )

    # Notify watchers & creator (except actor)
    notify_ids = set(task.get("assignee_ids") or []) | set(task.get("watcher_ids") or [])
    if task.get("created_by"):
        notify_ids.add(int(task["created_by"]))
    notify_ids.discard(int(employee["id"]))
    for rid in notify_ids:
        await dispatch_task_notification(
            rid,
            "status_changed",
            f"Status dəyişdi — {task['code']}",
            f"{employee['fullName']} *{task['code']}* ({task['title']}) tapşırığını *{new_label}* statusuna keçirdi (WhatsApp vasitəsilə).",
            task_id=task["id"],
            wa_buttons=[(f"act:view:{task['code']}", "Detallara bax")],
            template_name="uyol_task_status_changed",
            template_params=[task["code"], task["title"], employee["fullName"], new_label],
        )


async def _execute_add_comment(employee: Dict[str, Any], phone_e164: str, task: Dict[str, Any], body: str) -> None:
    clean = (body or "").strip()
    if not clean:
        save_bot_session(
            employee["id"],
            phone_e164,
            "awaiting_comment",
            {"task_code": task["code"]},
            last_task_id=task["id"],
            last_task_code=task["code"],
        )
        await send_text_message(
            phone_e164,
            f"💬 *{task['code']}* üçün şərhinizi yazın (ləğv etmək üçün `menyu` yazın):",
            task_id=task["id"],
            employee_id=employee["id"],
        )
        return

    team = get_team_directory()
    mentioned_ids: List[int] = []
    for m_tok in [w[1:] for w in clean.split() if w.startswith("@") and len(w) > 1]:
        matches = match_employees_by_name(m_tok, team)
        for m in matches:
            if m["id"] not in mentioned_ids:
                mentioned_ids.append(m["id"])

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO task_comments (task_id, author_id, body, mentions, source)
                VALUES (%s, %s, %s, %s::jsonb, 'whatsapp')
                """,
                (task["id"], employee["id"], clean, json.dumps(mentioned_ids)),
            )
            cur.execute(
                """
                INSERT INTO task_activity_log (task_id, actor_id, action, new_value, source)
                VALUES (%s, %s, 'comment_added', %s, 'whatsapp')
                """,
                (task["id"], employee["id"], clean[:200]),
            )

    await send_text_message(
        phone_e164,
        f"💬 Şərhiniz *{task['code']}* tapşırığına əlavə olundu.",
        task_id=task["id"],
        employee_id=employee["id"],
    )

    # Notify mentioned users + assignees/watchers
    notify_ids = set(mentioned_ids) | set(task.get("assignee_ids") or []) | set(task.get("watcher_ids") or [])
    notify_ids.discard(int(employee["id"]))
    for rid in notify_ids:
        await dispatch_task_notification(
            rid,
            "comment_mention",
            f"Yeni şərh — {task['code']}",
            f"{employee['fullName']} *{task['code']}* ({task['title']}) tapşırığına şərh yazdı: \"{clean[:160]}\"",
            task_id=task["id"],
            wa_buttons=[(f"act:view:{task['code']}", "Detallara bax")],
            template_name="uyol_task_mention",
            template_params=[employee["fullName"], task["code"], task["title"], clean[:120]],
        )


async def _create_task_from_draft(employee: Dict[str, Any], phone_e164: str, draft: Dict[str, Any]) -> Dict[str, Any]:
    deadline_dt = None
    if draft.get("deadline_iso"):
        try:
            deadline_dt = datetime.fromisoformat(draft["deadline_iso"])
            if deadline_dt.tzinfo is None:
                deadline_dt = deadline_dt.replace(tzinfo=BAKU_TZ)
            deadline_dt = deadline_dt.astimezone(timezone.utc)
        except Exception:
            deadline_dt = None

    assignee_ids: List[int] = draft.get("assignee_ids") or [employee["id"]]
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            code = next_task_code(cur)
            cur.execute(
                """
                INSERT INTO tasks (
                    code, title, description, status, priority, deadline, category, created_by, source
                ) VALUES (%s, %s, %s, 'new', %s, %s, %s, %s, 'whatsapp')
                RETURNING *
                """,
                (
                    code,
                    draft["title"][:255],
                    draft.get("description") or "",
                    draft.get("priority") or "medium",
                    deadline_dt,
                    draft.get("category"),
                    employee["id"],
                ),
            )
            task = dict(cur.fetchone())
            for aid in assignee_ids:
                cur.execute(
                    "INSERT INTO task_assignees (task_id, employee_id, assigned_by) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                    (task["id"], aid, employee["id"]),
                )
            cur.execute(
                """
                INSERT INTO task_activity_log (task_id, actor_id, action, new_value, source)
                VALUES (%s, %s, 'created', %s, 'whatsapp')
                """,
                (task["id"], employee["id"], task["title"]),
            )
            task["assignee_ids"] = assignee_ids
            task["watcher_ids"] = []

    clear_bot_session(employee["id"], phone_e164)
    await send_text_message(
        phone_e164,
        f"✅ Yeni tapşırıq yaradıldı: *{task['code']}* — {task['title']}",
        task_id=task["id"],
        employee_id=employee["id"],
    )

    # Notify assignees (other than creator)
    team_map = {m["id"]: m for m in get_team_directory()}
    dl_str = format_baku_dt(deadline_dt)
    pr_label = PRIORITY_LABELS_AZ.get(task["priority"], task["priority"])
    for aid in assignee_ids:
        if aid != employee["id"] and aid in team_map:
            await dispatch_task_notification(
                aid,
                "task_assigned",
                f"Yeni tapşırıq — {task['code']}",
                f"*{task['code']}* — {task['title']}\nPrioritet: {pr_label}\nSon tarix: {dl_str}",
                task_id=task["id"],
                wa_buttons=[(f"act:start:{task['code']}", "Qəbul et"), (f"act:view:{task['code']}", "Detallara bax")],
                template_name="uyol_task_assigned",
                template_params=[team_map[aid]["fullName"], task["code"], task["title"], pr_label, dl_str],
            )
    return task


async def _show_draft_confirmation(phone_e164: str, employee: Dict[str, Any], draft: Dict[str, Any]) -> None:
    team_map = {m["id"]: m for m in get_team_directory()}
    a_ids = draft.get("assignee_ids") or [employee["id"]]
    a_names = ", ".join(team_map[i]["fullName"] for i in a_ids if i in team_map) or employee["fullName"]
    dl_dt = None
    if draft.get("deadline_iso"):
        try:
            dl_dt = datetime.fromisoformat(draft["deadline_iso"])
        except Exception:
            dl_dt = None
    pr_label = PRIORITY_LABELS_AZ.get(draft.get("priority", "medium"), "Orta")
    preview = (
        "📝 *Yeni tapşırıq təsdiqi*\n"
        f"• Başlıq: *{draft['title']}*\n"
        f"• Təsvir: {draft.get('description') or '—'}\n"
        f"• Məsul: {a_names}\n"
        f"• Prioritet: {pr_label}\n"
        f"• Son tarix: {format_baku_dt(dl_dt)}\n\n"
        "Yaratmaq üçün təsdiqləyin:"
    )
    save_bot_session(employee["id"], phone_e164, "new_confirm", draft)
    await send_buttons_message(
        phone_e164,
        preview,
        [("wiz:confirm_create", "Yarat"), ("wiz:cancel", "Ləğv et")],
        employee_id=employee["id"],
    )


# ---------------------------------------------------------------------------
# List Queries for Bot ("tapşırıqlarım", "bu gün", "gecikmiş", "komanda")
# ---------------------------------------------------------------------------


async def _send_my_tasks(phone_e164: str, employee: Dict[str, Any], page: int = 1) -> None:
    per_page = 6
    offset = (max(1, page) - 1) * per_page
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT COUNT(DISTINCT t.id) AS total
                FROM tasks t
                JOIN task_assignees ta ON ta.task_id = t.id
                WHERE ta.employee_id = %s AND t.deleted_at IS NULL AND t.archived_at IS NULL
                  AND t.status NOT IN ('completed', 'cancelled')
                """,
                (employee["id"],),
            )
            total = int((cur.fetchone() or {}).get("total") or 0)
            cur.execute(
                """
                SELECT t.code, t.title, t.status, t.priority, t.deadline
                FROM tasks t
                JOIN task_assignees ta ON ta.task_id = t.id
                WHERE ta.employee_id = %s AND t.deleted_at IS NULL AND t.archived_at IS NULL
                  AND t.status NOT IN ('completed', 'cancelled')
                ORDER BY
                    CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
                    t.deadline ASC NULLS LAST
                LIMIT %s OFFSET %s
                """,
                (employee["id"], per_page, offset),
            )
            rows = cur.fetchall()

    if not rows:
        await send_text_message(
            phone_e164,
            "🎉 Hazırda açıq tapşırığınız yoxdur.",
            employee_id=employee["id"],
        )
        return

    now_utc = datetime.now(timezone.utc)
    lines = [f"📋 *Açıq tapşırıqlarınız* (Səhifə {page}, cəmi {total}):\n"]
    for r in rows:
        overdue_mark = "🔴 " if (r["deadline"] and r["deadline"] < now_utc) else ""
        pr = PRIORITY_LABELS_AZ.get(r["priority"], r["priority"])
        st = STATUS_LABELS_AZ.get(r["status"], r["status"])
        lines.append(f"{overdue_mark}*{r['code']}* — {r['title']}\n   {st} | {pr} | {format_baku_dt(r['deadline'])}")
    lines.append("\nDetallar üçün tapşırıq kodunu yazın (məs: `T-0001`).")

    buttons: List[Tuple[str, str]] = []
    if offset + per_page < total:
        buttons.append((f"page:my:{page + 1}", "Növbəti səhifə"))
    buttons.append(("menu:main", "Əsas menyu"))
    await send_buttons_message(phone_e164, "\n".join(lines), buttons, employee_id=employee["id"])


async def _send_today_or_overdue(phone_e164: str, employee: Dict[str, Any], mode: str) -> None:
    now_baku = datetime.now(BAKU_TZ)
    start_today = datetime(now_baku.year, now_baku.month, now_baku.day, 0, 0, tzinfo=BAKU_TZ).astimezone(timezone.utc)
    end_today = start_today + timedelta(days=1)

    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if mode == "today":
                cur.execute(
                    """
                    SELECT t.code, t.title, t.status, t.priority, t.deadline
                    FROM tasks t
                    JOIN task_assignees ta ON ta.task_id = t.id
                    WHERE ta.employee_id = %s AND t.deleted_at IS NULL AND t.archived_at IS NULL
                      AND t.status NOT IN ('completed', 'cancelled')
                      AND t.deadline >= %s AND t.deadline < %s
                    ORDER BY t.deadline ASC
                    LIMIT 15
                    """,
                    (employee["id"], start_today, end_today),
                )
                header = "📅 *Bu gün son tarixi olan tapşırıqlarınız:*"
            elif mode == "overdue":
                cur.execute(
                    """
                    SELECT t.code, t.title, t.status, t.priority, t.deadline
                    FROM tasks t
                    JOIN task_assignees ta ON ta.task_id = t.id
                    WHERE ta.employee_id = %s AND t.deleted_at IS NULL AND t.archived_at IS NULL
                      AND t.status NOT IN ('completed', 'cancelled')
                      AND t.deadline < NOW()
                    ORDER BY t.deadline ASC
                    LIMIT 15
                    """,
                    (employee["id"],),
                )
                header = "🔴 *Vaxtı keçmiş tapşırıqlarınız:*"
            else:  # all_overdue (manager/admin)
                cur.execute(
                    """
                    SELECT t.code, t.title, t.status, t.priority, t.deadline
                    FROM tasks t
                    WHERE t.deleted_at IS NULL AND t.archived_at IS NULL
                      AND t.status NOT IN ('completed', 'cancelled')
                      AND t.deadline < NOW()
                    ORDER BY t.deadline ASC
                    LIMIT 20
                    """
                )
                header = "🔴 *Komandadakı bütün gecikmiş tapşırıqlar:*"
            rows = cur.fetchall()

    if not rows:
        await send_text_message(phone_e164, f"{header}\n\nTapşırıq tapılmadı ✅", employee_id=employee["id"])
        return

    lines = [header, ""]
    for r in rows:
        lines.append(f"• *{r['code']}* — {r['title']} ({format_baku_dt(r['deadline'])})")
    await send_text_message(phone_e164, "\n".join(lines), employee_id=employee["id"])


async def _send_team_summary(phone_e164: str, employee: Dict[str, Any]) -> None:
    if employee.get("taskRole") not in ("admin", "manager"):
        await send_text_message(phone_e164, "⛔ Bu komanda yalnız Menecer və Admin üçündür.", employee_id=employee["id"])
        return

    team = get_team_directory()
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT ta.employee_id,
                       COUNT(*) AS open_cnt,
                       COUNT(*) FILTER (WHERE t.deadline < NOW()) AS overdue_cnt
                FROM task_assignees ta
                JOIN tasks t ON t.id = ta.task_id
                WHERE t.deleted_at IS NULL AND t.archived_at IS NULL
                  AND t.status NOT IN ('completed', 'cancelled')
                GROUP BY ta.employee_id
                """
            )
            stats = {int(r["employee_id"]): r for r in cur.fetchall()}

    lines = ["👥 *Komanda Tapşırıq Xülasəsi:*\n"]
    for m in team:
        s = stats.get(m["id"], {})
        oc = int(s.get("open_cnt") or 0)
        ov = int(s.get("overdue_cnt") or 0)
        ov_str = f" | 🔴 {ov} gecikmiş" if ov > 0 else ""
        lines.append(f"• *{m['fullName']}*: {oc} açıq{ov_str}")
    await send_text_message(phone_e164, "\n".join(lines), employee_id=employee["id"])


# ---------------------------------------------------------------------------
# Main Webhook Event Processor (Idempotent, Rate-Limited, State Machine)
# ---------------------------------------------------------------------------


async def process_whatsapp_webhook(payload: Dict[str, Any]) -> None:
    """Processes Meta WhatsApp webhook entries asynchronously after immediate 200 ACK."""
    # Update last_webhook_at heartbeat
    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("UPDATE task_workspace_settings SET last_webhook_at = NOW(), last_webhook_error = NULL WHERE id = 1")
    except Exception:
        pass

    ws = get_workspace_settings()
    for entry in payload.get("entry") or []:
        for change in entry.get("changes") or []:
            value = change.get("value") or {}

            # 1. Delivery status callbacks (sent / delivered / read / failed)
            for st in value.get("statuses") or []:
                wa_id = st.get("id")
                status_val = st.get("status")
                err_msg = None
                if st.get("errors"):
                    err_msg = "; ".join(e.get("title") or e.get("message") or "" for e in st["errors"])
                update_wa_message_status(wa_id, status_val, err_msg)

            # 2. Inbound messages
            for msg in value.get("messages") or []:
                await _handle_single_inbound_message(msg, ws)


async def _handle_single_inbound_message(msg: Dict[str, Any], ws: Dict[str, Any]) -> None:
    wa_msg_id = msg.get("id")
    from_raw = msg.get("from") or ""
    phone_e164 = normalize_phone_e164(from_raw)
    msg_type = msg.get("type") or "text"

    if not phone_e164:
        return

    # Spam & per-phone rate limit protection
    if not wa_inbound_limiter.allow(phone_e164):
        logger.warning("Rate limit exceeded for %s", mask_phone(phone_e164))
        return

    # Idempotency check via UNIQUE wa_message_id
    logged_id = record_wa_message(
        direction="inbound",
        message_type=msg_type,
        status="received",
        phone_e164=phone_e164,
        payload=msg,
        wa_message_id=wa_msg_id,
    )
    if wa_msg_id and logged_id is None:
        # Already processed duplicate webhook delivery
        logger.info("Duplicate WA webhook message ignored: %s", wa_msg_id)
        return

    if not ws.get("bot_enabled", True):
        return

    # Extract text or interactive button/list reply id
    text_body = ""
    interactive_id = ""
    if msg_type == "text":
        text_body = (msg.get("text") or {}).get("body") or ""
    elif msg_type == "interactive":
        inter = msg.get("interactive") or {}
        if inter.get("type") == "button_reply":
            interactive_id = (inter.get("button_reply") or {}).get("id") or ""
            text_body = (inter.get("button_reply") or {}).get("title") or ""
        elif inter.get("type") == "list_reply":
            interactive_id = (inter.get("list_reply") or {}).get("id") or ""
            text_body = (inter.get("list_reply") or {}).get("title") or ""
    elif msg_type == "button":
        text_body = (msg.get("button") or {}).get("text") or ""

    # Step 1: Identify employee via employee_whatsapp_links
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SELECT * FROM employee_whatsapp_links WHERE phone_e164 = %s", (phone_e164,))
            link = cur.fetchone()

    if not link or link["status"] == "disconnected":
        # Unknown number — NEVER leak any data!
        await send_text_message(phone_e164, "Bu nömrə UYOL komandasında qeydiyyatlı deyil.")
        return

    employee = get_employee_by_id(int(link["employee_id"]))
    if not employee:
        await send_text_message(phone_e164, "Bu nömrə UYOL komandasında qeydiyyatlı deyil.")
        return

    # Attach employee_id to inbound audit log and update 24h inbound window timestamp
    with get_conn() as conn:
        with conn.cursor() as cur:
            if logged_id:
                cur.execute("UPDATE whatsapp_messages SET employee_id = %s WHERE id = %s", (employee["id"], logged_id))
            cur.execute(
                """
                UPDATE employee_whatsapp_links
                SET last_inbound_at = NOW(), last_activity_at = NOW(), updated_at = NOW()
                WHERE id = %s
                """,
                (link["id"],),
            )

    # Step 2: Handle pending 6-digit OTP verification
    if link["status"] == "pending":
        parsed_otp = parse_command(text_body)
        if parsed_otp.get("intent") == "verify_otp":
            now_utc = datetime.now(timezone.utc)
            if link["verification_code"] == parsed_otp["code"] and link["code_expires_at"] and link["code_expires_at"] >= now_utc:
                with get_conn() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            UPDATE employee_whatsapp_links
                            SET status = 'verified', verified_at = NOW(), verification_code = NULL, updated_at = NOW()
                            WHERE id = %s
                            """,
                            (link["id"],),
                        )
                await send_text_message(
                    phone_e164,
                    f"✅ Təsdiqləndi! Xoş gəlmisiniz, {employee['fullName']}. İndi tapşırıqlarınızı WhatsApp-dan idarə edə bilərsiniz.",
                    employee_id=employee["id"],
                )
                await _send_main_menu(phone_e164, employee)
                return
            await send_text_message(
                phone_e164,
                "❌ Təsdiq kodu yanlışdır və ya müddəti (10 dəqiqə) bitib. Admin paneldən yeni kod yaradın.",
                employee_id=employee["id"],
            )
            return
        await send_text_message(
            phone_e164,
            "🔐 Nömrənizi təsdiqləmək üçün Admin paneldə göstərilən 6 rəqəmli kodu göndərin.",
            employee_id=employee["id"],
        )
        return

    # Step 3: Verified employee — route media / voice / interactive / state machine / commands
    session = get_bot_session(employee["id"])

    # 3A. Audio / Voice message -> optional STT transcription + confirmation
    if msg_type == "audio":
        audio_obj = msg.get("audio") or {}
        media_id = audio_obj.get("id")
        if media_id:
            if ws.get("stt_enabled", False):
                raw_bytes, mime, err = await download_wa_media(media_id)
                if raw_bytes and not err:
                    transcript = await transcribe_audio_bytes(raw_bytes, mime or "audio/ogg")
                    if transcript:
                        save_bot_session(
                            employee["id"],
                            phone_e164,
                            "voice_confirm",
                            {"transcript": transcript, "last_task_code": session.get("last_task_code")},
                        )
                        btns = [("voice:new_task", "Yeni tapşırıq")]
                        if session.get("last_task_code"):
                            btns.append(("voice:comment", f"{session['last_task_code']} şərh"))
                        btns.append(("wiz:cancel", "Ləğv et"))
                        await send_buttons_message(
                            phone_e164,
                            f"🎙️ *Səs mesajı mətnə çevrildi:*\n\"{transcript}\"\n\nBu mətni necə istifadə edək?",
                            btns,
                            employee_id=employee["id"],
                        )
                        return
            # Fallback: offer attaching voice file to last opened task
            await _handle_inbound_media_offer(phone_e164, employee, session, media_id, "ses_mesaji.ogg", "audio/ogg")
            return

    # 3B. Image / Document / Video media attachment offer
    if msg_type in ("image", "document", "video"):
        media_obj = msg.get(msg_type) or {}
        media_id = media_obj.get("id")
        caption = media_obj.get("caption") or ""
        fname = media_obj.get("filename") or f"{msg_type}_{wa_msg_id or 'file'}"
        mime = media_obj.get("mime_type") or ("image/jpeg" if msg_type == "image" else "application/octet-stream")
        target_code = extract_task_code(caption) or session.get("last_task_code")
        if media_id:
            await _handle_inbound_media_offer(phone_e164, employee, session, media_id, fname, mime, explicit_code=target_code)
            return

    # 3C. Interactive Button / List callbacks
    if interactive_id:
        handled = await _handle_interactive_callback(phone_e164, employee, session, interactive_id, ws)
        if handled:
            return

    # 3D. Active multi-step state machine (unless user typed "menyu" or "ləğv")
    norm_txt = normalize_az(text_body)
    if session["state"] != "idle":
        if norm_txt in ("menyu", "menu", "legv", "cancel"):
            clear_bot_session(employee["id"], phone_e164)
            await send_text_message(phone_e164, "Əməliyyat ləğv edildi.", employee_id=employee["id"])
            await _send_main_menu(phone_e164, employee)
            return
        handled_state = await _handle_active_state(phone_e164, employee, session, text_body, ws)
        if handled_state:
            return

    # 3E. Standard Azerbaijani commands
    await _handle_text_command(phone_e164, employee, session, text_body, ws, logged_id)


async def _handle_inbound_media_offer(
    phone_e164: str,
    employee: Dict[str, Any],
    session: Dict[str, Any],
    media_id: str,
    file_name: str,
    mime_type: str,
    explicit_code: Optional[str] = None,
) -> None:
    target_code = explicit_code or session.get("last_task_code")
    if not target_code:
        await send_text_message(
            phone_e164,
            "📎 Faylı əlavə etmək üçün əvvəlcə tapşırıq kodunu açın (məs: `T-0001`) və ya faylı göndərərkən açıqlamada tapşırıq kodunu yazın.",
            employee_id=employee["id"],
        )
        return
    task = _load_task_by_code(target_code)
    if not task or not can_employee_access_task(employee, task, task.get("assignee_ids") or [], task.get("watcher_ids") or []):
        await send_text_message(phone_e164, f"❌ {target_code} tapılmadı və ya icazəniz yoxdur.", employee_id=employee["id"])
        return

    save_bot_session(
        employee["id"],
        phone_e164,
        "confirm_attach",
        {"media_id": media_id, "file_name": file_name, "mime_type": mime_type, "task_id": task["id"], "task_code": task["code"]},
        last_task_id=task["id"],
        last_task_code=task["code"],
    )
    await send_buttons_message(
        phone_e164,
        f"📎 Bu fayl (*{file_name}*) *{task['code']}* ({task['title']}) tapşırığına əlavə olunsun?",
        [("attach:yes", "Bəli, əlavə et"), ("attach:no", "Xeyr")],
        task_id=task["id"],
        employee_id=employee["id"],
    )


async def _handle_interactive_callback(
    phone_e164: str,
    employee: Dict[str, Any],
    session: Dict[str, Any],
    cb_id: str,
    ws: Dict[str, Any],
) -> bool:
    if cb_id == "menu:main":
        clear_bot_session(employee["id"], phone_e164)
        await _send_main_menu(phone_e164, employee)
        return True
    if cb_id == "menu:my_tasks":
        await _send_my_tasks(phone_e164, employee, page=1)
        return True
    if cb_id == "menu:new_task":
        save_bot_session(employee["id"], phone_e164, "new_title", {})
        await send_text_message(phone_e164, "✏️ Yeni tapşırığın başlığını yazın:", employee_id=employee["id"])
        return True
    if cb_id == "menu:today":
        await _send_today_or_overdue(phone_e164, employee, "today")
        await _send_today_or_overdue(phone_e164, employee, "overdue")
        return True
    if cb_id == "menu:search":
        save_bot_session(employee["id"], phone_e164, "awaiting_search", {})
        await send_text_message(phone_e164, "🔍 Axtarış sözünü və ya tapşırıq kodunu yazın:", employee_id=employee["id"])
        return True
    if cb_id == "menu:help":
        await _send_help_text(phone_e164, employee)
        return True
    if cb_id == "menu:team":
        await _send_team_summary(phone_e164, employee)
        return True
    if cb_id == "menu:all_overdue":
        if employee.get("taskRole") not in ("admin", "manager"):
            await send_text_message(phone_e164, "⛔ Bu bölmə yalnız Menecer və Admin üçündür.", employee_id=employee["id"])
        else:
            await _send_today_or_overdue(phone_e164, employee, "all_overdue")
        return True

    if cb_id.startswith("page:my:"):
        pg = int(cb_id.split(":")[-1])
        await _send_my_tasks(phone_e164, employee, page=pg)
        return True

    # Task quick actions
    if cb_id.startswith("act:"):
        _, action, code = cb_id.split(":", 2)
        task = _load_task_by_code(code)
        if not task or not can_employee_access_task(employee, task, task.get("assignee_ids") or [], task.get("watcher_ids") or []):
            await send_text_message(phone_e164, f"❌ {code} tapılmadı və ya icazəniz yoxdur.", employee_id=employee["id"])
            return True
        if action == "view":
            await _send_task_card_with_actions(phone_e164, employee, task)
        elif action == "start":
            await _execute_status_change(employee, phone_e164, task, "in_progress", None)
        elif action == "done":
            await _execute_status_change(employee, phone_e164, task, "completed", None)
        elif action == "comment":
            await _execute_add_comment(employee, phone_e164, task, "")
        elif action == "attach":
            save_bot_session(employee["id"], phone_e164, "idle", {}, last_task_id=task["id"], last_task_code=task["code"])
            await send_text_message(
                phone_e164,
                f"📎 *{code}* tapşırığına əlavə etmək istədiyiniz şəkil, PDF, səs və ya sənədi indi göndərin.",
                task_id=task["id"],
                employee_id=employee["id"],
            )
        return True

    # Wizard callbacks
    if cb_id == "wiz:cancel":
        clear_bot_session(employee["id"], phone_e164)
        await send_text_message(phone_e164, "❌ Ləğv edildi.", employee_id=employee["id"])
        return True

    if cb_id == "wiz:skip_desc":
        ctx = dict(session.get("context") or {})
        ctx["description"] = ""
        await _wizard_ask_assignee(phone_e164, employee, ctx, ws)
        return True

    if cb_id.startswith("wiz:assign:"):
        ctx = dict(session.get("context") or {})
        emp_id = int(cb_id.split(":")[-1])
        ctx["assignee_ids"] = [emp_id]
        await _wizard_ask_priority(phone_e164, employee, ctx)
        return True

    if cb_id.startswith("wiz:prio:"):
        ctx = dict(session.get("context") or {})
        ctx["priority"] = cb_id.split(":")[-1]
        await _wizard_ask_deadline(phone_e164, employee, ctx)
        return True

    if cb_id.startswith("wiz:dl:"):
        ctx = dict(session.get("context") or {})
        choice = cb_id.split(":")[-1]
        if choice == "custom":
            save_bot_session(employee["id"], phone_e164, "new_deadline_custom", ctx)
            await send_text_message(phone_e164, "📅 Tarixi yazın (məs: `sabah 15:00`, `25.12.2026 14:00` və ya `yox`):", employee_id=employee["id"])
            return True
        dl_map = {"today": "bu gun 18:00", "tomorrow": "sabah 18:00", "week": "bu hefte 18:00"}
        dt = parse_az_deadline(dl_map.get(choice, ""))
        ctx["deadline_iso"] = dt.isoformat() if dt else None
        await _show_draft_confirmation(phone_e164, employee, ctx)
        return True

    if cb_id == "wiz:confirm_create":
        ctx = dict(session.get("context") or {})
        if ctx.get("title"):
            await _create_task_from_draft(employee, phone_e164, ctx)
        else:
            clear_bot_session(employee["id"], phone_e164)
        return True

    # Attachment confirmation
    if cb_id == "attach:yes":
        ctx = dict(session.get("context") or {})
        raw_bytes, dl_mime, err = await download_wa_media(ctx.get("media_id", ""))
        if err or not raw_bytes:
            await send_text_message(phone_e164, f"❌ Fayl endirilə bilmədi: {err}", employee_id=employee["id"])
            clear_bot_session(employee["id"], phone_e164)
            return True
        mime = dl_mime or ctx.get("mime_type") or "application/octet-stream"
        ok, vmsg = validate_attachment_bytes(ctx.get("file_name", "file"), mime, raw_bytes)
        if not ok:
            await send_text_message(phone_e164, f"❌ Fayl rədd edildi: {vmsg}", employee_id=employee["id"])
            clear_bot_session(employee["id"], phone_e164)
            return True
        saved_path = save_attachment_file(int(ctx["task_id"]), ctx.get("file_name", "file"), raw_bytes)
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO task_attachments (task_id, uploaded_by, file_name, stored_path, mime_type, size_bytes, source)
                    VALUES (%s, %s, %s, %s, %s, %s, 'whatsapp')
                    """,
                    (ctx["task_id"], employee["id"], ctx.get("file_name", "file"), saved_path, mime, len(raw_bytes)),
                )
                cur.execute(
                    """
                    INSERT INTO task_activity_log (task_id, actor_id, action, new_value, source)
                    VALUES (%s, %s, 'attachment_added', %s, 'whatsapp')
                    """,
                    (ctx["task_id"], employee["id"], ctx.get("file_name", "file")),
                )
        clear_bot_session(employee["id"], phone_e164)
        await send_text_message(
            phone_e164,
            f"✅ Fayl (*{ctx.get('file_name')}*) *{ctx.get('task_code')}* tapşırığına əlavə olundu.",
            task_id=ctx["task_id"],
            employee_id=employee["id"],
        )
        return True

    if cb_id == "attach:no":
        clear_bot_session(employee["id"], phone_e164)
        await send_text_message(phone_e164, "Fayl əlavə edilmədi.", employee_id=employee["id"])
        return True

    # Voice confirmation callbacks
    if cb_id == "voice:new_task":
        ctx = dict(session.get("context") or {})
        transcript = ctx.get("transcript") or ""
        draft = {"title": transcript[:140], "description": transcript, "priority": "medium", "assignee_ids": [employee["id"]]}
        await _show_draft_confirmation(phone_e164, employee, draft)
        return True

    if cb_id == "voice:comment":
        ctx = dict(session.get("context") or {})
        code = ctx.get("last_task_code")
        task = _load_task_by_code(code) if code else None
        if task:
            await _execute_add_comment(employee, phone_e164, task, ctx.get("transcript") or "")
        clear_bot_session(employee["id"], phone_e164)
        return True

    # Disambiguation callback when multiple employees match name
    if cb_id.startswith("disambig:"):
        _, mode, emp_id_str = cb_id.split(":", 2)
        emp_id = int(emp_id_str)
        ctx = dict(session.get("context") or {})
        if mode == "nlu":
            ctx["assignee_ids"] = [emp_id]
            await _show_draft_confirmation(phone_e164, employee, ctx)
            return True
        if mode == "assign" and ctx.get("task_code"):
            task = _load_task_by_code(ctx["task_code"])
            if task:
                await _assign_task_to_employee(employee, phone_e164, task, emp_id)
            clear_bot_session(employee["id"], phone_e164)
            return True

    return False


async def _wizard_ask_assignee(phone_e164: str, employee: Dict[str, Any], ctx: Dict[str, Any], ws: Dict[str, Any]) -> None:
    if not can_employee_assign(employee, ws):
        ctx["assignee_ids"] = [employee["id"]]
        await _wizard_ask_priority(phone_e164, employee, ctx)
        return
    team = get_team_directory()[:10]
    rows = [
        {"id": f"wiz:assign:{m['id']}", "title": m["fullName"][:24], "description": m["email"][:60]}
        for m in team
    ]
    save_bot_session(employee["id"], phone_e164, "new_assignee", ctx)
    await send_list_message(
        phone_e164,
        "👤 Tapşırıq kimə təyin edilsin?",
        "Əməkdaş seç",
        [{"title": "Komanda üzvləri", "rows": rows}],
        employee_id=employee["id"],
    )


async def _wizard_ask_priority(phone_e164: str, employee: Dict[str, Any], ctx: Dict[str, Any]) -> None:
    save_bot_session(employee["id"], phone_e164, "new_priority", ctx)
    await send_buttons_message(
        phone_e164,
        "⚡ Prioriteti seçin (və ya `aşağı` / `orta` / `yüksək` / `təcili` yazın):",
        [("wiz:prio:medium", "Orta"), ("wiz:prio:high", "Yüksək"), ("wiz:prio:urgent", "Təcili")],
        employee_id=employee["id"],
    )


async def _wizard_ask_deadline(phone_e164: str, employee: Dict[str, Any], ctx: Dict[str, Any]) -> None:
    save_bot_session(employee["id"], phone_e164, "new_deadline", ctx)
    await send_list_message(
        phone_e164,
        "📅 Son icra tarixini (deadline) seçin:",
        "Tarix seç",
        [{
            "title": "Sürətli seçimlər",
            "rows": [
                {"id": "wiz:dl:today", "title": "Bu gün (18:00)", "description": "Bu gün saat 18:00"},
                {"id": "wiz:dl:tomorrow", "title": "Sabah (18:00)", "description": "Sabah saat 18:00"},
                {"id": "wiz:dl:week", "title": "Bu həftə", "description": "Cümə günü 18:00"},
                {"id": "wiz:dl:custom", "title": "Xüsusi tarix", "description": "Özünüz tarix və saat yazın"},
            ],
        }],
        employee_id=employee["id"],
    )


async def _handle_active_state(
    phone_e164: str,
    employee: Dict[str, Any],
    session: Dict[str, Any],
    text_body: str,
    ws: Dict[str, Any],
) -> bool:
    st = session["state"]
    ctx = dict(session.get("context") or {})

    if st == "new_title":
        ctx["title"] = text_body.strip()[:255]
        save_bot_session(employee["id"], phone_e164, "new_description", ctx)
        await send_buttons_message(
            phone_e164,
            f"📝 Başlıq: *{ctx['title']}*\nTəsvir yazın və ya keçin:",
            [("wiz:skip_desc", "Keç"), ("wiz:cancel", "Ləğv et")],
            employee_id=employee["id"],
        )
        return True

    if st == "new_description":
        ctx["description"] = "" if normalize_az(text_body) in ("kec", "skip", "-") else text_body.strip()
        await _wizard_ask_assignee(phone_e164, employee, ctx, ws)
        return True

    if st == "new_priority":
        mapped = PRIORITY_ALIASES.get(normalize_az(text_body))
        if mapped:
            ctx["priority"] = mapped
            await _wizard_ask_deadline(phone_e164, employee, ctx)
            return True
        return False

    if st in ("new_deadline", "new_deadline_custom"):
        dt = parse_az_deadline(text_body)
        if not dt and normalize_az(text_body) not in ("yox", "kec", "skip", "-"):
            await send_text_message(
                phone_e164,
                "Tarix anlaşılmadı. Məsələn: `sabah 15:00`, `28.11.2026 14:00` və ya `yox` yazın.",
                employee_id=employee["id"],
            )
            return True
        ctx["deadline_iso"] = dt.isoformat() if dt else None
        await _show_draft_confirmation(phone_e164, employee, ctx)
        return True

    if st == "awaiting_comment":
        task = _load_task_by_code(ctx.get("task_code", ""))
        clear_bot_session(employee["id"], phone_e164)
        if task:
            await _execute_add_comment(employee, phone_e164, task, text_body)
        return True

    if st == "awaiting_block_reason":
        task = _load_task_by_code(ctx.get("task_code", ""))
        clear_bot_session(employee["id"], phone_e164)
        if task:
            await _execute_status_change(employee, phone_e164, task, ctx.get("target_status", "blocked"), text_body.strip())
        return True

    if st == "awaiting_search":
        clear_bot_session(employee["id"], phone_e164)
        await _run_bot_search(phone_e164, employee, text_body.strip())
        return True

    return False


async def _run_bot_search(phone_e164: str, employee: Dict[str, Any], query: str) -> None:
    if not query:
        save_bot_session(employee["id"], phone_e164, "awaiting_search", {})
        await send_text_message(phone_e164, "🔍 Nə axtaraq? Kod, başlıq və ya söz yazın:", employee_id=employee["id"])
        return

    like = f"%{query}%"
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if employee.get("taskRole") in ("admin", "manager"):
                cur.execute(
                    """
                    SELECT code, title, status, deadline FROM tasks
                    WHERE deleted_at IS NULL AND (code ILIKE %s OR title ILIKE %s OR description ILIKE %s)
                    ORDER BY updated_at DESC LIMIT 10
                    """,
                    (like, like, like),
                )
            else:
                cur.execute(
                    """
                    SELECT DISTINCT t.code, t.title, t.status, t.deadline
                    FROM tasks t
                    LEFT JOIN task_assignees ta ON ta.task_id = t.id
                    LEFT JOIN task_watchers tw ON tw.task_id = t.id
                    WHERE t.deleted_at IS NULL
                      AND (ta.employee_id = %s OR tw.employee_id = %s)
                      AND (t.code ILIKE %s OR t.title ILIKE %s OR t.description ILIKE %s)
                    ORDER BY t.deadline ASC NULLS LAST LIMIT 10
                    """,
                    (employee["id"], employee["id"], like, like, like),
                )
            rows = cur.fetchall()

    if not rows:
        await send_text_message(phone_e164, f"🔍 \"{query}\" üzrə tapşırıq tapılmadı.", employee_id=employee["id"])
        return
    lines = [f"🔍 *Axtarış nəticələri* (\"{query}\"):\n"]
    for r in rows:
        lines.append(f"• *{r['code']}* — {r['title']} ({STATUS_LABELS_AZ.get(r['status'], r['status'])})")
    await send_text_message(phone_e164, "\n".join(lines), employee_id=employee["id"])


async def _assign_task_to_employee(actor: Dict[str, Any], phone_e164: str, task: Dict[str, Any], target_emp_id: int) -> None:
    target_emp = get_employee_by_id(target_emp_id)
    if not target_emp:
        return
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO task_assignees (task_id, employee_id, assigned_by) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                (task["id"], target_emp_id, actor["id"]),
            )
            cur.execute(
                """
                INSERT INTO task_activity_log (task_id, actor_id, action, field_name, new_value, source)
                VALUES (%s, %s, 'reassigned', 'assignees', %s, 'whatsapp')
                """,
                (task["id"], actor["id"], target_emp["fullName"]),
            )
    await send_text_message(
        phone_e164,
        f"✅ *{task['code']}* tapşırığı *{target_emp['fullName']}* adına təyin edildi.",
        task_id=task["id"],
        employee_id=actor["id"],
    )
    if target_emp_id != actor["id"]:
        dl_str = format_baku_dt(task.get("deadline"))
        pr_label = PRIORITY_LABELS_AZ.get(task["priority"], task["priority"])
        await dispatch_task_notification(
            target_emp_id,
            "task_reassigned",
            f"Tapşırıq təyin olundu — {task['code']}",
            f"{actor['fullName']} *{task['code']}* ({task['title']}) tapşırığını sizə təyin etdi.",
            task_id=task["id"],
            wa_buttons=[(f"act:start:{task['code']}", "Qəbul et"), (f"act:view:{task['code']}", "Detallara bax")],
            template_name="uyol_task_assigned",
            template_params=[target_emp["fullName"], task["code"], task["title"], pr_label, dl_str],
        )


async def _handle_text_command(
    phone_e164: str,
    employee: Dict[str, Any],
    session: Dict[str, Any],
    text_body: str,
    ws: Dict[str, Any],
    logged_msg_id: Optional[int],
) -> None:
    parsed = parse_command(text_body)
    intent = parsed.get("intent")

    if intent == "menu":
        await _send_main_menu(phone_e164, employee)
        return
    if intent == "my_tasks":
        await _send_my_tasks(phone_e164, employee, page=parsed.get("page", 1))
        return
    if intent == "today":
        await _send_today_or_overdue(phone_e164, employee, "today")
        return
    if intent == "overdue":
        await _send_today_or_overdue(phone_e164, employee, "overdue")
        return
    if intent == "team_summary":
        await _send_team_summary(phone_e164, employee)
        return
    if intent == "all_overdue":
        if employee.get("taskRole") not in ("admin", "manager"):
            await send_text_message(phone_e164, "⛔ Bu komanda yalnız Menecer və Admin üçündür.", employee_id=employee["id"])
        else:
            await _send_today_or_overdue(phone_e164, employee, "all_overdue")
        return
    if intent == "search":
        await _run_bot_search(phone_e164, employee, parsed.get("query", ""))
        return
    if intent == "new_task":
        title = parsed.get("title")
        if title:
            ctx = {"title": title[:255]}
            save_bot_session(employee["id"], phone_e164, "new_description", ctx)
            await send_buttons_message(
                phone_e164,
                f"📝 Başlıq: *{ctx['title']}*\nTəsvir yazın və ya keçin:",
                [("wiz:skip_desc", "Keç"), ("wiz:cancel", "Ləğv et")],
                employee_id=employee["id"],
            )
        else:
            save_bot_session(employee["id"], phone_e164, "new_title", {})
            await send_text_message(phone_e164, "✏️ Yeni tapşırığın başlığını yazın:", employee_id=employee["id"])
        return

    # Task-scoped commands (strict RBAC check!)
    if intent in ("view_task", "change_status", "add_comment", "assign_task", "change_deadline", "change_priority", "invalid_status", "invalid_priority"):
        code = parsed["code"]
        task = _load_task_by_code(code)
        if not task or not can_employee_access_task(employee, task, task.get("assignee_ids") or [], task.get("watcher_ids") or []):
            await send_text_message(
                phone_e164,
                f"❌ *{code}* tapşırığı tapılmadı və ya bu tapşırığa giriş icazəniz yoxdur.",
                employee_id=employee["id"],
            )
            return

        if intent == "view_task":
            await _send_task_card_with_actions(phone_e164, employee, task)
            return
        if intent == "change_status":
            await _execute_status_change(employee, phone_e164, task, parsed["status"], parsed.get("reason"))
            return
        if intent == "invalid_status":
            await send_text_message(
                phone_e164,
                "❓ Etibarsız status. Mövcud statuslar: `yeni`, `gözləyir`, `icradadır`, `yoxlamadadır`, `tamam`, `blok: səbəb`, `ləğv: səbəb`.",
                employee_id=employee["id"],
            )
            return
        if intent == "add_comment":
            await _execute_add_comment(employee, phone_e164, task, parsed.get("body", ""))
            return
        if intent == "assign_task":
            if not can_employee_assign(employee, ws):
                await send_text_message(phone_e164, "⛔ Tapşırığı başqa əməkdaşa təyin etmək icazəniz yoxdur.", employee_id=employee["id"])
                return
            team = get_team_directory()
            matches = match_employees_by_name(parsed.get("targetName", ""), team)
            if not matches:
                await send_text_message(phone_e164, f"❓ \"{parsed.get('targetName')}\" adına uyğun əməkdaş tapılmadı.", employee_id=employee["id"])
                return
            if len(matches) == 1:
                await _assign_task_to_employee(employee, phone_e164, task, matches[0]["id"])
                return
            save_bot_session(employee["id"], phone_e164, "disambig_assign", {"task_code": code})
            await send_list_message(
                phone_e164,
                f"👥 \"{parsed.get('targetName')}\" üçün birdən çox əməkdaş tapıldı. Hansını nəzərdə tutursunuz?",
                "Seçin",
                [{"title": "Uyğun əməkdaşlar", "rows": [{"id": f"disambig:assign:{m['id']}", "title": m["fullName"][:24], "description": m["email"][:60]} for m in matches[:10]]}],
                employee_id=employee["id"],
            )
            return
        if intent == "change_deadline":
            dt = parse_az_deadline(parsed.get("deadlineRaw", ""))
            if not dt:
                await send_text_message(phone_e164, "❓ Tarix anlaşılmadı. Məsələn: `T-0001 deadline sabah 15:00`", employee_id=employee["id"])
                return
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("UPDATE tasks SET deadline = %s, reminded_24h_at = NULL, reminded_1h_at = NULL, overdue_notified_at = NULL, updated_at = NOW() WHERE id = %s", (dt, task["id"]))
                    cur.execute(
                        "INSERT INTO task_activity_log (task_id, actor_id, action, field_name, new_value, source) VALUES (%s, %s, 'deadline_changed', 'deadline', %s, 'whatsapp')",
                        (task["id"], employee["id"], format_baku_dt(dt)),
                    )
            await send_text_message(phone_e164, f"📅 *{code}* son tarixi yeniləndi: *{format_baku_dt(dt)}*", task_id=task["id"], employee_id=employee["id"])
            return
        if intent == "change_priority":
            if employee.get("taskRole") not in ("admin", "manager"):
                await send_text_message(phone_e164, "⛔ Prioriteti yalnız Menecer və Admin dəyişə bilər.", employee_id=employee["id"])
                return
            new_pr = parsed["priority"]
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("UPDATE tasks SET priority = %s, updated_at = NOW() WHERE id = %s", (new_pr, task["id"]))
                    cur.execute(
                        "INSERT INTO task_activity_log (task_id, actor_id, action, field_name, old_value, new_value, source) VALUES (%s, %s, 'priority_changed', 'priority', %s, %s, 'whatsapp')",
                        (task["id"], employee["id"], task["priority"], new_pr),
                    )
            await send_text_message(phone_e164, f"⚡ *{code}* prioriteti *{PRIORITY_LABELS_AZ[new_pr]}* olaraq yeniləndi.", task_id=task["id"], employee_id=employee["id"])
            return
        if intent == "invalid_priority":
            await send_text_message(phone_e164, "❓ Prioritet dəyərləri: `aşağı`, `orta`, `yüksək`, `təcili`.", employee_id=employee["id"])
            return

    # Optional LLM NLU for free text (ALWAYS shows confirmation card — NEVER writes directly!)
    if intent == "free_text" and ws.get("nlu_enabled", False) and len(text_body.strip()) >= 8:
        team = get_team_directory()
        nlu_result = await parse_natural_language_task(text_body, [m["fullName"] for m in team])
        if nlu_result:
            draft: Dict[str, Any] = {
                "title": nlu_result["title"],
                "description": nlu_result.get("description") or text_body.strip(),
                "priority": nlu_result["priority"],
                "deadline_iso": nlu_result.get("deadline_iso"),
                "category": nlu_result.get("category"),
                "assignee_ids": [employee["id"]],
            }
            if nlu_result.get("assignee_name") and can_employee_assign(employee, ws):
                matches = match_employees_by_name(nlu_result["assignee_name"], team)
                if len(matches) == 1:
                    draft["assignee_ids"] = [matches[0]["id"]]
                elif len(matches) > 1:
                    save_bot_session(employee["id"], phone_e164, "disambig_nlu", draft)
                    await send_list_message(
                        phone_e164,
                        f"👥 \"{nlu_result['assignee_name']}\" üçün birdən çox əməkdaş tapıldı. Tapşırığı kimə təyin edək?",
                        "Əməkdaş seç",
                        [{"title": "Uyğun əməkdaşlar", "rows": [{"id": f"disambig:nlu:{m['id']}", "title": m["fullName"][:24], "description": m["email"][:60]} for m in matches[:10]]}],
                        employee_id=employee["id"],
                    )
                    return
            await _show_draft_confirmation(phone_e164, employee, draft)
            return

    # Unrecognized command -> log for bot improvement & show menu
    if logged_msg_id:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("UPDATE whatsapp_messages SET is_unrecognized = TRUE WHERE id = %s", (logged_msg_id,))
    await send_text_message(
        phone_e164,
        "🤔 Komandanı başa düşmədim. Siyahı üçün `kömək` yazın və ya aşağıdakı menyudan seçin.",
        employee_id=employee["id"],
    )
    await _send_main_menu(phone_e164, employee)
