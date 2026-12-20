"""
UYOL Task Management & WhatsApp Bot — Database Schema & Core Helpers.
Additive-only migrations: NEVER alters or deletes existing UYOL tables (users, roles, employee_tasks, etc.).
All timestamps use Asia/Baku display conventions while persisted as TIMESTAMPTZ (UTC).
"""

import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from psycopg2.extras import RealDictCursor

from .db import get_conn

logger = logging.getLogger("uyol-tasks-schema")

BAKU_TZ = ZoneInfo(os.getenv("ANALYTICS_TIMEZONE", "Asia/Baku"))
TASK_ATTACHMENTS_DIR = Path(os.getenv("TASK_ATTACHMENTS_DIR", "/data/task_attachments"))

DEFAULT_STATUSES: List[Dict[str, Any]] = [
    {"key": "new", "label": "Yeni", "color": "#64748b", "order": 1, "isTerminal": False, "requiresReason": False},
    {"key": "waiting", "label": "Gözləyir", "color": "#f59e0b", "order": 2, "isTerminal": False, "requiresReason": False},
    {"key": "in_progress", "label": "İcradadır", "color": "#3b82f6", "order": 3, "isTerminal": False, "requiresReason": False},
    {"key": "in_review", "label": "Yoxlamadadır", "color": "#8b5cf6", "order": 4, "isTerminal": False, "requiresReason": False},
    {"key": "completed", "label": "Tamamlandı", "color": "#10b981", "order": 5, "isTerminal": True, "requiresReason": False},
    {"key": "blocked", "label": "Blok olub", "color": "#ef4444", "order": 6, "isTerminal": False, "requiresReason": True},
    {"key": "cancelled", "label": "Ləğv edildi", "color": "#94a3b8", "order": 7, "isTerminal": True, "requiresReason": True},
]

DEFAULT_CATEGORIES: List[str] = [
    "Tətbiq",
    "Landing",
    "Sürücü dəstəyi",
    "Marketinq",
    "Hüquqi",
    "Əməliyyat",
]

DEFAULT_WHATSAPP_TEMPLATES: List[Dict[str, Any]] = [
    {
        "name": "uyol_task_assigned",
        "category": "UTILITY",
        "language": "az",
        "body_text": "Salam {{1}}! Sizə yeni tapşırıq təyin olundu: *{{2}}* — {{3}}. Prioritet: {{4}}. Son tarix: {{5}}.",
        "variables": ["Əməkdaş adı", "Tapşırıq kodu", "Başlıq", "Prioritet", "Son tarix"],
        "buttons": [
            {"type": "QUICK_REPLY", "text": "Qəbul et"},
            {"type": "QUICK_REPLY", "text": "Detallara bax"},
        ],
        "status": "PENDING_META",
    },
    {
        "name": "uyol_deadline_reminder",
        "category": "UTILITY",
        "language": "az",
        "body_text": "Xatırlatma: *{{1}}* ({{2}}) tapşırığının son icra vaxtına {{3}} qalıb. Son tarix: {{4}}.",
        "variables": ["Tapşırıq kodu", "Başlıq", "Qalan vaxt", "Son tarix"],
        "buttons": [
            {"type": "QUICK_REPLY", "text": "İcraya götür"},
            {"type": "QUICK_REPLY", "text": "Tamamla"},
        ],
        "status": "PENDING_META",
    },
    {
        "name": "uyol_task_overdue",
        "category": "UTILITY",
        "language": "az",
        "body_text": "Diqqət! *{{1}}* ({{2}}) tapşırığının son tarixi ({{3}}) keçib. Məsul əməkdaş: {{4}}.",
        "variables": ["Tapşırıq kodu", "Başlıq", "Son tarix", "Məsul əməkdaş"],
        "buttons": [
            {"type": "QUICK_REPLY", "text": "Detallara bax"},
            {"type": "QUICK_REPLY", "text": "Tamamla"},
        ],
        "status": "PENDING_META",
    },
    {
        "name": "uyol_morning_digest",
        "category": "UTILITY",
        "language": "az",
        "body_text": "Sabahınız xeyir, {{1}}! Bu gün son tarixi olan {{2}} tapşırığınız, {{3}} gecikmiş və cəmi {{4}} açıq tapşırığınız var.",
        "variables": ["Əməkdaş adı", "Bu gün sayı", "Gecikmiş sayı", "Cəmi açıq"],
        "buttons": [
            {"type": "QUICK_REPLY", "text": "Bu gün"},
            {"type": "QUICK_REPLY", "text": "Tapşırıqlarım"},
        ],
        "status": "PENDING_META",
    },
    {
        "name": "uyol_task_mention",
        "category": "UTILITY",
        "language": "az",
        "body_text": "{{1}} sizi *{{2}}* ({{3}}) tapşırığında qeyd etdi: \"{{4}}\"",
        "variables": ["Müəllif", "Tapşırıq kodu", "Başlıq", "Şərh mətni"],
        "buttons": [
            {"type": "QUICK_REPLY", "text": "Detallara bax"},
        ],
        "status": "PENDING_META",
    },
    {
        "name": "uyol_task_status_changed",
        "category": "UTILITY",
        "language": "az",
        "body_text": "*{{1}}* ({{2}}) tapşırığının statusu {{3}} tərəfindən *{{4}}* olaraq dəyişdirildi.",
        "variables": ["Tapşırıq kodu", "Başlıq", "Dəyişən", "Yeni status"],
        "buttons": [
            {"type": "QUICK_REPLY", "text": "Detallara bax"},
        ],
        "status": "PENDING_META",
    },
]

DEFAULT_NOTIFICATION_EVENTS: Dict[str, bool] = {
    "task_assigned": True,
    "status_changed": True,
    "comment_mention": True,
    "deadline_24h": True,
    "deadline_1h": True,
    "deadline_overdue": True,
    "task_reassigned": True,
    "morning_digest": True,
}


def ensure_tasks_schema() -> None:
    """Idempotent additive schema bootstrap for Task Management & WhatsApp Bot."""
    try:
        TASK_ATTACHMENTS_DIR.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        logger.warning("Could not create attachments dir %s: %s", TASK_ATTACHMENTS_DIR, exc)

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE SEQUENCE IF NOT EXISTS task_code_seq START WITH 1 INCREMENT BY 1;

                CREATE TABLE IF NOT EXISTS tasks (
                    id BIGSERIAL PRIMARY KEY,
                    code VARCHAR(20) NOT NULL UNIQUE,
                    title VARCHAR(255) NOT NULL,
                    description TEXT DEFAULT '',
                    status VARCHAR(32) NOT NULL DEFAULT 'new',
                    status_reason TEXT,
                    priority VARCHAR(16) NOT NULL DEFAULT 'medium',
                    deadline TIMESTAMPTZ,
                    category VARCHAR(80),
                    created_by BIGINT NOT NULL,
                    related_entity_type VARCHAR(32),
                    related_entity_id VARCHAR(64),
                    estimated_minutes INTEGER,
                    actual_minutes INTEGER,
                    source VARCHAR(24) NOT NULL DEFAULT 'web',
                    completed_at TIMESTAMPTZ,
                    archived_at TIMESTAMPTZ,
                    deleted_at TIMESTAMPTZ,
                    reminded_24h_at TIMESTAMPTZ,
                    reminded_1h_at TIMESTAMPTZ,
                    overdue_notified_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE INDEX IF NOT EXISTS idx_tasks_status_deadline ON tasks (status, deadline);
                CREATE INDEX IF NOT EXISTS idx_tasks_deleted_archived ON tasks (deleted_at, archived_at);
                CREATE INDEX IF NOT EXISTS idx_tasks_created_by ON tasks (created_by);
                CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks (priority);
                CREATE INDEX IF NOT EXISTS idx_tasks_category ON tasks (category);

                CREATE TABLE IF NOT EXISTS task_assignees (
                    task_id BIGINT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                    employee_id BIGINT NOT NULL,
                    assigned_by BIGINT,
                    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    PRIMARY KEY (task_id, employee_id)
                );
                CREATE INDEX IF NOT EXISTS idx_task_assignees_employee ON task_assignees (employee_id);

                CREATE TABLE IF NOT EXISTS task_watchers (
                    task_id BIGINT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                    employee_id BIGINT NOT NULL,
                    added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    PRIMARY KEY (task_id, employee_id)
                );
                CREATE INDEX IF NOT EXISTS idx_task_watchers_employee ON task_watchers (employee_id);

                CREATE TABLE IF NOT EXISTS task_tags (
                    id BIGSERIAL PRIMARY KEY,
                    name VARCHAR(64) NOT NULL UNIQUE,
                    color VARCHAR(24) NOT NULL DEFAULT '#3b82f6',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS task_tag_links (
                    task_id BIGINT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                    tag_id BIGINT NOT NULL REFERENCES task_tags(id) ON DELETE CASCADE,
                    PRIMARY KEY (task_id, tag_id)
                );

                CREATE TABLE IF NOT EXISTS task_checklist_items (
                    id BIGSERIAL PRIMARY KEY,
                    task_id BIGINT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                    title VARCHAR(255) NOT NULL,
                    is_done BOOLEAN NOT NULL DEFAULT FALSE,
                    position INTEGER NOT NULL DEFAULT 0,
                    completed_by BIGINT,
                    completed_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE INDEX IF NOT EXISTS idx_task_checklist_task ON task_checklist_items (task_id, position);

                CREATE TABLE IF NOT EXISTS task_comments (
                    id BIGSERIAL PRIMARY KEY,
                    task_id BIGINT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                    author_id BIGINT NOT NULL,
                    body TEXT NOT NULL,
                    mentions JSONB NOT NULL DEFAULT '[]'::jsonb,
                    source VARCHAR(24) NOT NULL DEFAULT 'web',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE INDEX IF NOT EXISTS idx_task_comments_task ON task_comments (task_id, created_at);

                CREATE TABLE IF NOT EXISTS task_attachments (
                    id BIGSERIAL PRIMARY KEY,
                    task_id BIGINT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                    uploaded_by BIGINT NOT NULL,
                    file_name VARCHAR(255) NOT NULL,
                    stored_path VARCHAR(512) NOT NULL,
                    mime_type VARCHAR(120) NOT NULL,
                    size_bytes BIGINT NOT NULL DEFAULT 0,
                    source VARCHAR(24) NOT NULL DEFAULT 'web',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE INDEX IF NOT EXISTS idx_task_attachments_task ON task_attachments (task_id);

                CREATE TABLE IF NOT EXISTS task_activity_log (
                    id BIGSERIAL PRIMARY KEY,
                    task_id BIGINT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                    actor_id BIGINT,
                    action VARCHAR(64) NOT NULL,
                    field_name VARCHAR(64),
                    old_value TEXT,
                    new_value TEXT,
                    source VARCHAR(24) NOT NULL DEFAULT 'web',
                    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE INDEX IF NOT EXISTS idx_task_activity_task ON task_activity_log (task_id, created_at DESC);

                CREATE TABLE IF NOT EXISTS task_recurrence_rules (
                    id BIGSERIAL PRIMARY KEY,
                    task_id BIGINT NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
                    frequency VARCHAR(16) NOT NULL, -- daily | weekly | monthly
                    interval_val INTEGER NOT NULL DEFAULT 1,
                    next_run_at TIMESTAMPTZ,
                    is_active BOOLEAN NOT NULL DEFAULT TRUE,
                    last_generated_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS task_notifications (
                    id BIGSERIAL PRIMARY KEY,
                    employee_id BIGINT NOT NULL,
                    task_id BIGINT REFERENCES tasks(id) ON DELETE CASCADE,
                    event_type VARCHAR(48) NOT NULL,
                    title VARCHAR(255) NOT NULL,
                    body TEXT NOT NULL,
                    channel VARCHAR(24) NOT NULL DEFAULT 'in_app',
                    is_read BOOLEAN NOT NULL DEFAULT FALSE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE INDEX IF NOT EXISTS idx_task_notif_employee ON task_notifications (employee_id, is_read, created_at DESC);

                CREATE TABLE IF NOT EXISTS task_workspace_settings (
                    id INTEGER PRIMARY KEY DEFAULT 1,
                    statuses JSONB NOT NULL,
                    categories JSONB NOT NULL,
                    employee_can_assign BOOLEAN NOT NULL DEFAULT FALSE,
                    bot_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                    nlu_enabled BOOLEAN NOT NULL DEFAULT FALSE,
                    stt_enabled BOOLEAN NOT NULL DEFAULT FALSE,
                    morning_digest_time VARCHAR(5) NOT NULL DEFAULT '09:00',
                    skip_weekends_digest BOOLEAN NOT NULL DEFAULT TRUE,
                    reminder_24h_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                    reminder_1h_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                    default_quiet_start VARCHAR(5) NOT NULL DEFAULT '22:00',
                    default_quiet_end VARCHAR(5) NOT NULL DEFAULT '08:00',
                    whatsapp_events JSONB NOT NULL,
                    last_webhook_at TIMESTAMPTZ,
                    last_webhook_error TEXT,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS notification_settings (
                    employee_id BIGINT PRIMARY KEY,
                    in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                    whatsapp_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                    email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
                    quiet_hours_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                    quiet_start VARCHAR(5) NOT NULL DEFAULT '22:00',
                    quiet_end VARCHAR(5) NOT NULL DEFAULT '08:00',
                    morning_digest_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                    events JSONB NOT NULL DEFAULT '{}'::jsonb,
                    last_digest_date DATE,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS employee_whatsapp_links (
                    id BIGSERIAL PRIMARY KEY,
                    employee_id BIGINT NOT NULL UNIQUE,
                    phone_e164 VARCHAR(24) NOT NULL UNIQUE,
                    verification_code VARCHAR(12),
                    code_expires_at TIMESTAMPTZ,
                    verified_at TIMESTAMPTZ,
                    status VARCHAR(24) NOT NULL DEFAULT 'pending', -- pending | verified | disconnected
                    last_inbound_at TIMESTAMPTZ,
                    last_activity_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE INDEX IF NOT EXISTS idx_ewl_phone ON employee_whatsapp_links (phone_e164);

                CREATE TABLE IF NOT EXISTS whatsapp_messages (
                    id BIGSERIAL PRIMARY KEY,
                    direction VARCHAR(16) NOT NULL, -- inbound | outbound
                    wa_message_id VARCHAR(128) UNIQUE,
                    message_type VARCHAR(32) NOT NULL DEFAULT 'text',
                    status VARCHAR(24) NOT NULL DEFAULT 'received', -- received | queued | sent | delivered | read | failed
                    phone_masked VARCHAR(32),
                    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
                    task_id BIGINT REFERENCES tasks(id) ON DELETE SET NULL,
                    employee_id BIGINT,
                    error_message TEXT,
                    is_unrecognized BOOLEAN NOT NULL DEFAULT FALSE,
                    retries INTEGER NOT NULL DEFAULT 0,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE INDEX IF NOT EXISTS idx_wa_messages_created ON whatsapp_messages (created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_wa_messages_emp ON whatsapp_messages (employee_id, created_at DESC);

                CREATE TABLE IF NOT EXISTS whatsapp_templates (
                    id BIGSERIAL PRIMARY KEY,
                    name VARCHAR(120) NOT NULL UNIQUE,
                    category VARCHAR(32) NOT NULL DEFAULT 'UTILITY',
                    language VARCHAR(16) NOT NULL DEFAULT 'az',
                    body_text TEXT NOT NULL,
                    variables JSONB NOT NULL DEFAULT '[]'::jsonb,
                    buttons JSONB NOT NULL DEFAULT '[]'::jsonb,
                    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_META', -- PENDING_META | APPROVED | REJECTED
                    meta_template_id VARCHAR(128),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS bot_sessions (
                    employee_id BIGINT PRIMARY KEY,
                    phone_e164 VARCHAR(24) NOT NULL,
                    state VARCHAR(64) NOT NULL DEFAULT 'idle',
                    context JSONB NOT NULL DEFAULT '{}'::jsonb,
                    last_task_id BIGINT,
                    last_task_code VARCHAR(20),
                    expires_at TIMESTAMPTZ NOT NULL,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS support_agent_assignments (
                    employee_id BIGINT PRIMARY KEY,
                    assigned_by BIGINT NOT NULL,
                    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )

            # Seed workspace default settings row (id = 1) if missing
            cur.execute(
                """
                INSERT INTO task_workspace_settings (
                    id, statuses, categories, whatsapp_events
                ) VALUES (1, %s::jsonb, %s::jsonb, %s::jsonb)
                ON CONFLICT (id) DO NOTHING
                """,
                (
                    json.dumps(DEFAULT_STATUSES, ensure_ascii=False),
                    json.dumps(DEFAULT_CATEGORIES, ensure_ascii=False),
                    json.dumps(DEFAULT_NOTIFICATION_EVENTS, ensure_ascii=False),
                ),
            )

            # Seed default Meta WhatsApp templates catalog
            for tpl in DEFAULT_WHATSAPP_TEMPLATES:
                cur.execute(
                    """
                    INSERT INTO whatsapp_templates (
                        name, category, language, body_text, variables, buttons, status
                    ) VALUES (%s, %s, %s, %s, %s::jsonb, %s::jsonb, %s)
                    ON CONFLICT (name) DO NOTHING
                    """,
                    (
                        tpl["name"],
                        tpl["category"],
                        tpl["language"],
                        tpl["body_text"],
                        json.dumps(tpl["variables"], ensure_ascii=False),
                        json.dumps(tpl["buttons"], ensure_ascii=False),
                        tpl["status"],
                    ),
                )


def next_task_code(cur) -> str:
    """Atomically allocates the next human-readable task code (T-0001, T-0002, ...)."""
    cur.execute("SELECT nextval('task_code_seq') AS seq")
    row = cur.fetchone()
    seq_val = row["seq"] if isinstance(row, dict) else row[0]
    return f"T-{int(seq_val):04d}"


def resolve_task_role(roles: List[str]) -> str:
    """
    Maps existing UYOL roles to Task Management permission tiers:
      - SUPER_ADMIN -> 'admin'
      - ADMIN / OWNER -> 'manager'
      - EMPLOYEE -> 'employee'
    """
    rset = set(roles or [])
    if "SUPER_ADMIN" in rset:
        return "admin"
    if "ADMIN" in rset or "OWNER" in rset:
        return "manager"
    return "employee"


def get_workspace_settings(cur=None) -> Dict[str, Any]:
    def _load(c) -> Dict[str, Any]:
        c.execute("SELECT * FROM task_workspace_settings WHERE id = 1")
        row = c.fetchone()
        if not row:
            return {
                "statuses": DEFAULT_STATUSES,
                "categories": DEFAULT_CATEGORIES,
                "employee_can_assign": False,
                "bot_enabled": True,
                "nlu_enabled": False,
                "stt_enabled": False,
                "morning_digest_time": "09:00",
                "skip_weekends_digest": True,
                "reminder_24h_enabled": True,
                "reminder_1h_enabled": True,
                "default_quiet_start": "22:00",
                "default_quiet_end": "08:00",
                "whatsapp_events": DEFAULT_NOTIFICATION_EVENTS,
                "last_webhook_at": None,
                "last_webhook_error": None,
            }
        return dict(row)

    if cur is not None:
        return _load(cur)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as c:
            return _load(c)


def get_team_directory(cur=None) -> List[Dict[str, Any]]:
    """Reads team members directly from existing users + roles tables + WhatsApp link status."""
    sql = """
        SELECT
            u.id,
            u.uid::text AS uid,
            COALESCE(NULLIF(TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')), ''), u.email) AS full_name,
            u.first_name,
            u.last_name,
            u.email,
            u.phone_number,
            array_agg(DISTINCT r.name) AS roles,
            ewl.phone_e164 AS wa_phone,
            ewl.status AS wa_status,
            ewl.verified_at AS wa_verified_at,
            ewl.last_activity_at AS wa_last_activity_at,
            ewl.last_inbound_at AS wa_last_inbound_at
        FROM users u
        JOIN users_roles ur ON ur.user_id = u.id
        JOIN roles r ON r.id = ur.role_id
        LEFT JOIN employee_whatsapp_links ewl ON ewl.employee_id = u.id
        WHERE r.name IN ('SUPER_ADMIN', 'ADMIN', 'OWNER', 'EMPLOYEE')
          AND COALESCE(u.deleted, FALSE) = FALSE
          AND COALESCE(u.is_active, TRUE) = TRUE
        GROUP BY u.id, ewl.phone_e164, ewl.status, ewl.verified_at, ewl.last_activity_at, ewl.last_inbound_at
        ORDER BY u.id ASC
    """

    def _run(c):
        c.execute(sql)
        res = []
        for row in c.fetchall():
            roles = list(row["roles"] or [])
            res.append({
                "id": int(row["id"]),
                "uid": row["uid"],
                "fullName": row["full_name"],
                "firstName": row["first_name"] or "",
                "lastName": row["last_name"] or "",
                "email": row["email"],
                "phoneNumber": row["phone_number"] or "",
                "roles": roles,
                "taskRole": resolve_task_role(roles),
                "whatsapp": {
                    "phoneE164": row["wa_phone"],
                    "status": row["wa_status"] or "not_linked",
                    "verifiedAt": row["wa_verified_at"].isoformat() if row["wa_verified_at"] else None,
                    "lastActivityAt": row["wa_last_activity_at"].isoformat() if row["wa_last_activity_at"] else None,
                    "lastInboundAt": row["wa_last_inbound_at"].isoformat() if row["wa_last_inbound_at"] else None,
                },
            })
        return res

    if cur is not None:
        return _run(cur)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as c:
            return _run(c)


def get_employee_by_id(employee_id: int, cur=None) -> Optional[Dict[str, Any]]:
    team = get_team_directory(cur=cur)
    for m in team:
        if m["id"] == int(employee_id):
            return m
    return None


def format_baku_dt(dt: Optional[datetime]) -> str:
    if not dt:
        return "Təyin edilməyib"
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    local = dt.astimezone(BAKU_TZ)
    months = ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"]
    return f"{local.day:02d} {months[local.month - 1]} {local.year}, {local.strftime('%H:%M')}"


def is_in_quiet_hours(now_baku: datetime, quiet_start: str, quiet_end: str) -> bool:
    """Checks if local Asia/Baku HH:MM falls within quiet hours (handles midnight wrap like 22:00-08:00)."""
    try:
        sh, sm = [int(x) for x in quiet_start.split(":")]
        eh, em = [int(x) for x in quiet_end.split(":")]
    except Exception:
        return False
    now_m = now_baku.hour * 60 + now_baku.minute
    start_m = sh * 60 + sm
    end_m = eh * 60 + em
    if start_m <= end_m:
        return start_m <= now_m < end_m
    return now_m >= start_m or now_m < end_m
