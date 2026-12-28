"""
UYOL Task Management & WhatsApp Bot — FastAPI Router.
All /tasks-api/* endpoints enforce JWT authentication & strict RBAC (Admin / Manager / Employee).
Meta Webhook (/webhooks/whatsapp) enforces verify_token on GET and HMAC-SHA256 X-Hub-Signature-256 on POST,
returns 200 immediately, and processes inbound messages asynchronously via BackgroundTasks.
"""

import asyncio
import csv
import io
import json
import logging
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse, StreamingResponse
from pydantic import BaseModel, Field
from psycopg2.extras import RealDictCursor

from .db import get_conn
from .tasks_schema import (
    BAKU_TZ,
    DEFAULT_NOTIFICATION_EVENTS,
    format_baku_dt,
    get_employee_by_id,
    get_team_directory,
    get_workspace_settings,
    next_task_code,
    resolve_task_role,
)
from .tasks_scheduler import dispatch_task_notification, get_employee_notification_settings
from .whatsapp_bot import can_employee_access_task, can_employee_assign, process_whatsapp_webhook
from .whatsapp_client import (
    get_wa_config,
    save_attachment_file,
    send_text_message,
    validate_attachment_bytes,
    verify_webhook_signature,
)
from .whatsapp_parser import (
    PRIORITY_LABELS_AZ,
    STATUS_LABELS_AZ,
    match_employees_by_name,
    normalize_phone_e164,
)

logger = logging.getLogger("uyol-tasks-router")

ERP_BASE_URL = os.getenv("ERP_BASE_URL", "https://logistics.uyol.app").rstrip("/")
ERP_CATALOG_URL = os.getenv("ERP_CATALOG_URL", f"{ERP_BASE_URL}/svc/admin/api/v1/platform/services").strip()
ERP_SERVICE_ID_RE = re.compile(r"^[a-z0-9_-]{2,40}$")
FALLBACK_ERP_SERVICES = (
    "admin", "logistics", "tasks", "finance", "hr",
    "crm", "legal", "analytics", "email", "road", "webpage", "maru", "studio", "update",
)


def build_erp_upstream_url(service: str, subpath: str, base_url: Optional[str] = None) -> str:
    svc = (service or "").strip().lower()
    if not ERP_SERVICE_ID_RE.match(svc):
        raise HTTPException(status_code=400, detail=f"Yanlış ERP servis ID-si: {service}")
    clean_sub = (subpath or "").lstrip("/")
    if ".." in clean_sub or "://" in clean_sub or clean_sub.startswith("\\"):
        raise HTTPException(status_code=400, detail="Yanlış ERP sorğu yolu")
    root = (base_url or ERP_BASE_URL).rstrip("/")
    return f"{root}/svc/{svc}/{clean_sub}" if clean_sub else f"{root}/svc/{svc}"


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------


class RecurrenceInput(BaseModel):
    frequency: str = Field(..., pattern="^(daily|weekly|monthly)$")
    intervalVal: int = Field(default=1, ge=1, le=12)
    isActive: bool = True


class TaskCreateInput(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    description: str = Field(default="", max_length=10000)
    status: str = Field(default="new", max_length=32)
    statusReason: Optional[str] = Field(default=None, max_length=1000)
    priority: str = Field(default="medium", pattern="^(low|medium|high|urgent)$")
    deadline: Optional[str] = None
    category: Optional[str] = Field(default=None, max_length=80)
    assigneeIds: List[int] = Field(default_factory=list)
    watcherIds: List[int] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    checklist: List[str] = Field(default_factory=list)
    relatedEntityType: Optional[str] = Field(default=None, max_length=32)
    relatedEntityId: Optional[str] = Field(default=None, max_length=64)
    estimatedMinutes: Optional[int] = Field(default=None, ge=0, le=100000)
    actualMinutes: Optional[int] = Field(default=None, ge=0, le=100000)
    recurrence: Optional[RecurrenceInput] = None


class TaskUpdateInput(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=10000)
    status: Optional[str] = Field(default=None, max_length=32)
    statusReason: Optional[str] = Field(default=None, max_length=1000)
    priority: Optional[str] = Field(default=None, pattern="^(low|medium|high|urgent)$")
    deadline: Optional[str] = None
    clearDeadline: bool = False
    category: Optional[str] = Field(default=None, max_length=80)
    assigneeIds: Optional[List[int]] = None
    watcherIds: Optional[List[int]] = None
    tags: Optional[List[str]] = None
    relatedEntityType: Optional[str] = Field(default=None, max_length=32)
    relatedEntityId: Optional[str] = Field(default=None, max_length=64)
    estimatedMinutes: Optional[int] = Field(default=None, ge=0, le=100000)
    actualMinutes: Optional[int] = Field(default=None, ge=0, le=100000)
    recurrence: Optional[RecurrenceInput] = None
    clearRecurrence: bool = False


class StatusMoveInput(BaseModel):
    status: str = Field(..., max_length=32)
    statusReason: Optional[str] = Field(default=None, max_length=1000)


class BulkActionInput(BaseModel):
    taskIds: List[int] = Field(..., min_length=1)
    action: str = Field(..., pattern="^(assign|status|archive|restore|delete)$")
    assigneeIds: Optional[List[int]] = None
    status: Optional[str] = None
    statusReason: Optional[str] = None


class CommentInput(BaseModel):
    body: str = Field(..., min_length=1, max_length=4000)


class ChecklistCreateInput(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)


class ChecklistToggleInput(BaseModel):
    isDone: Optional[bool] = None
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)


class NotificationSettingsInput(BaseModel):
    inAppEnabled: bool = True
    whatsappEnabled: bool = True
    emailEnabled: bool = False
    quietHoursEnabled: bool = True
    quietStart: str = Field(default="22:00", pattern=r"^\d{2}:\d{2}$")
    quietEnd: str = Field(default="08:00", pattern=r"^\d{2}:\d{2}$")
    morningDigestEnabled: bool = True
    events: Dict[str, bool] = Field(default_factory=dict)


class WorkspaceSettingsUpdateInput(BaseModel):
    statuses: Optional[List[Dict[str, Any]]] = None
    categories: Optional[List[str]] = None
    employeeCanAssign: Optional[bool] = None
    botEnabled: Optional[bool] = None
    nluEnabled: Optional[bool] = None
    sttEnabled: Optional[bool] = None
    morningDigestTime: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    skipWeekendsDigest: Optional[bool] = None
    reminder24hEnabled: Optional[bool] = None
    reminder1hEnabled: Optional[bool] = None
    defaultQuietStart: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    defaultQuietEnd: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    whatsappEvents: Optional[Dict[str, bool]] = None


class WhatsAppLinkInitiateInput(BaseModel):
    phone: str = Field(..., min_length=7, max_length=32)
    employeeId: Optional[int] = None  # Admin can initiate for another employee; defaults to self


class WhatsAppTestMessageInput(BaseModel):
    phone: str = Field(..., min_length=7, max_length=32)
    message: str = Field(default="UYOL Tapşırıq Botu test mesajı ✅", max_length=500)


class WhatsAppTemplateUpdateInput(BaseModel):
    status: Optional[str] = Field(default=None, pattern="^(PENDING_META|APPROVED|REJECTED)$")
    metaTemplateId: Optional[str] = Field(default=None, max_length=128)


# ---------------------------------------------------------------------------
# Internal Hydration & Auth Helpers
# ---------------------------------------------------------------------------


def _resolve_actor(profile: Dict[str, Any]) -> Dict[str, Any]:
    """Resolves authenticated user profile from /users/me into local users.id + taskRole."""
    email = (profile.get("email") or "").strip().lower()
    uid = profile.get("uid")
    roles = list(profile.get("roles") or [])
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            row = None
            if profile.get("id"):
                cur.execute("SELECT id, email, first_name, last_name FROM users WHERE id = %s", (int(profile["id"]),))
                row = cur.fetchone()
            if not row and uid:
                cur.execute("SELECT id, email, first_name, last_name FROM users WHERE uid::text = %s", (str(uid),))
                row = cur.fetchone()
            if not row and email:
                cur.execute("SELECT id, email, first_name, last_name FROM users WHERE LOWER(email) = %s", (email,))
                row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=403, detail="İstifadəçi verilənlər bazasında tapılmadı")
            full_name = f"{row['first_name'] or ''} {row['last_name'] or ''}".strip() or row["email"]
            return {
                "id": int(row["id"]),
                "email": row["email"],
                "fullName": full_name,
                "roles": roles,
                "taskRole": resolve_task_role(roles),
            }


def _parse_iso_deadline(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    s = raw.strip()
    if not s:
        return None
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=BAKU_TZ)
        return dt.astimezone(timezone.utc)
    except ValueError:
        raise HTTPException(status_code=400, detail="Tarix formatı yanlışdır (ISO 8601 gözlənilir)")


def _hydrate_tasks(cur, task_rows: List[Dict[str, Any]], team_map: Dict[int, Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not task_rows:
        return []
    ids = [int(r["id"]) for r in task_rows]

    cur.execute("SELECT task_id, employee_id FROM task_assignees WHERE task_id = ANY(%s)", (ids,))
    assignees_by_t: Dict[int, List[int]] = {}
    for r in cur.fetchall():
        assignees_by_t.setdefault(int(r["task_id"]), []).append(int(r["employee_id"]))

    cur.execute("SELECT task_id, employee_id FROM task_watchers WHERE task_id = ANY(%s)", (ids,))
    watchers_by_t: Dict[int, List[int]] = {}
    for r in cur.fetchall():
        watchers_by_t.setdefault(int(r["task_id"]), []).append(int(r["employee_id"]))

    cur.execute(
        """
        SELECT l.task_id, tg.name, tg.color
        FROM task_tag_links l JOIN task_tags tg ON tg.id = l.tag_id
        WHERE l.task_id = ANY(%s)
        """,
        (ids,),
    )
    tags_by_t: Dict[int, List[Dict[str, str]]] = {}
    for r in cur.fetchall():
        tags_by_t.setdefault(int(r["task_id"]), []).append({"name": r["name"], "color": r["color"]})

    cur.execute(
        """
        SELECT task_id,
               COUNT(*) AS total_cnt,
               COUNT(*) FILTER (WHERE is_done) AS done_cnt
        FROM task_checklist_items WHERE task_id = ANY(%s)
        GROUP BY task_id
        """,
        (ids,),
    )
    chk_by_t = {int(r["task_id"]): {"total": int(r["total_cnt"]), "done": int(r["done_cnt"])} for r in cur.fetchall()}

    cur.execute("SELECT task_id, COUNT(*) AS cnt FROM task_comments WHERE task_id = ANY(%s) GROUP BY task_id", (ids,))
    cmt_by_t = {int(r["task_id"]): int(r["cnt"]) for r in cur.fetchall()}

    cur.execute("SELECT task_id, COUNT(*) AS cnt FROM task_attachments WHERE task_id = ANY(%s) GROUP BY task_id", (ids,))
    att_by_t = {int(r["task_id"]): int(r["cnt"]) for r in cur.fetchall()}

    cur.execute("SELECT * FROM task_recurrence_rules WHERE task_id = ANY(%s)", (ids,))
    rec_by_t = {int(r["task_id"]): dict(r) for r in cur.fetchall()}

    now_utc = datetime.now(timezone.utc)
    result = []
    for r in task_rows:
        tid = int(r["id"])
        a_ids = assignees_by_t.get(tid, [])
        w_ids = watchers_by_t.get(tid, [])
        dl = r.get("deadline")
        is_overdue = bool(dl and dl < now_utc and r["status"] not in ("completed", "cancelled"))
        rec = rec_by_t.get(tid)
        creator = team_map.get(int(r["created_by"]))
        result.append({
            "id": tid,
            "code": r["code"],
            "title": r["title"],
            "description": r["description"] or "",
            "status": r["status"],
            "statusReason": r.get("status_reason"),
            "priority": r["priority"],
            "deadline": dl.isoformat() if dl else None,
            "isOverdue": is_overdue,
            "category": r.get("category"),
            "createdBy": int(r["created_by"]),
            "creatorName": creator["fullName"] if creator else f"#{r['created_by']}",
            "assigneeIds": a_ids,
            "assignees": [
                {"id": i, "fullName": team_map[i]["fullName"], "email": team_map[i]["email"]}
                for i in a_ids if i in team_map
            ],
            "watcherIds": w_ids,
            "watchers": [
                {"id": i, "fullName": team_map[i]["fullName"], "email": team_map[i]["email"]}
                for i in w_ids if i in team_map
            ],
            "tags": tags_by_t.get(tid, []),
            "checklistSummary": chk_by_t.get(tid, {"total": 0, "done": 0}),
            "commentsCount": cmt_by_t.get(tid, 0),
            "attachmentsCount": att_by_t.get(tid, 0),
            "relatedEntityType": r.get("related_entity_type"),
            "relatedEntityId": r.get("related_entity_id"),
            "estimatedMinutes": r.get("estimated_minutes"),
            "actualMinutes": r.get("actual_minutes"),
            "source": r.get("source") or "web",
            "recurrence": {
                "frequency": rec["frequency"],
                "intervalVal": rec["interval_val"],
                "isActive": rec["is_active"],
                "nextRunAt": rec["next_run_at"].isoformat() if rec.get("next_run_at") else None,
            } if rec else None,
            "completedAt": r["completed_at"].isoformat() if r.get("completed_at") else None,
            "archivedAt": r["archived_at"].isoformat() if r.get("archived_at") else None,
            "createdAt": r["created_at"].isoformat() if r.get("created_at") else None,
            "updatedAt": r["updated_at"].isoformat() if r.get("updated_at") else None,
        })
    return result


def _upsert_tags(cur, task_id: int, tag_names: List[str]) -> None:
    cur.execute("DELETE FROM task_tag_links WHERE task_id = %s", (task_id,))
    palette = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4"]
    seen = set()
    for idx, raw_name in enumerate(tag_names):
        name = raw_name.strip()[:60]
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        cur.execute(
            """
            INSERT INTO task_tags (name, color) VALUES (%s, %s)
            ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
            RETURNING id
            """,
            (name, palette[idx % len(palette)]),
        )
        tag_id = cur.fetchone()["id"]
        cur.execute("INSERT INTO task_tag_links (task_id, tag_id) VALUES (%s, %s) ON CONFLICT DO NOTHING", (task_id, tag_id))


def _load_task_for_actor(cur, code_or_id: str, actor: Dict[str, Any]) -> Dict[str, Any]:
    if code_or_id.isdigit():
        cur.execute("SELECT * FROM tasks WHERE id = %s AND deleted_at IS NULL", (int(code_or_id),))
    else:
        cur.execute("SELECT * FROM tasks WHERE UPPER(code) = UPPER(%s) AND deleted_at IS NULL", (code_or_id,))
    row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Tapşırıq tapılmadı")
    cur.execute("SELECT employee_id FROM task_assignees WHERE task_id = %s", (row["id"],))
    a_ids = [int(x["employee_id"]) for x in cur.fetchall()]
    cur.execute("SELECT employee_id FROM task_watchers WHERE task_id = %s", (row["id"],))
    w_ids = [int(x["employee_id"]) for x in cur.fetchall()]
    if not can_employee_access_task(actor, row, a_ids, w_ids):
        raise HTTPException(status_code=403, detail="Bu tapşırığa giriş icazəniz yoxdur")
    d = dict(row)
    d["assignee_ids"] = a_ids
    d["watcher_ids"] = w_ids
    return d


# ---------------------------------------------------------------------------
# Router Factory
# ---------------------------------------------------------------------------


def create_tasks_router(get_current_admin_dep) -> APIRouter:
    router = APIRouter(tags=["Task Management & WhatsApp Bot"])

    # -----------------------------------------------------------------------
    # 1. Meta WhatsApp Business Cloud API Webhook (Public — Signature Verified)
    # -----------------------------------------------------------------------

    @router.get("/webhooks/whatsapp")
    async def verify_whatsapp_webhook(
        hub_mode: Optional[str] = Query(default=None, alias="hub.mode"),
        hub_verify_token: Optional[str] = Query(default=None, alias="hub.verify_token"),
        hub_challenge: Optional[str] = Query(default=None, alias="hub.challenge"),
    ):
        cfg = get_wa_config()
        if hub_mode == "subscribe" and cfg["verify_token"] and hub_verify_token == cfg["verify_token"]:
            return PlainTextResponse(content=hub_challenge or "", status_code=200)
        raise HTTPException(status_code=403, detail="Webhook doğrulaması uğursuz oldu")

    @router.post("/webhooks/whatsapp")
    async def receive_whatsapp_webhook(
        request: Request,
        background_tasks: BackgroundTasks,
        x_hub_signature_256: Optional[str] = Header(default=None, alias="X-Hub-Signature-256"),
    ):
        raw_body = await request.body()
        if not verify_webhook_signature(raw_body, x_hub_signature_256):
            logger.warning("Rejected WhatsApp webhook with invalid X-Hub-Signature-256")
            raise HTTPException(status_code=403, detail="Yanlış webhook imzası")

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except Exception:
            raise HTTPException(status_code=400, detail="Yanlış JSON payload")

        # Return 200 immediately as required by Meta; process asynchronously
        background_tasks.add_task(process_whatsapp_webhook, payload)
        return {"status": "accepted"}

    # -----------------------------------------------------------------------
    # 2. Team Directory & Current Actor Info
    # -----------------------------------------------------------------------

    @router.get("/tasks-api/me")
    async def get_tasks_me(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        ws = get_workspace_settings()
        emp = get_employee_by_id(actor["id"])
        return {
            "actor": actor,
            "whatsapp": emp["whatsapp"] if emp else {"status": "not_linked"},
            "canAssignOthers": can_employee_assign(actor, ws),
            "canHardDelete": actor["taskRole"] == "admin",
            "canManageTeam": actor["taskRole"] in ("admin", "manager"),
            "canConfigureBot": actor["taskRole"] in ("admin", "manager"),
        }

    @router.get("/tasks-api/team")
    async def list_team(profile=Depends(get_current_admin_dep)):
        _resolve_actor(profile)
        return {"items": get_team_directory()}

    @router.get("/tasks-api/tags")
    async def list_tags(profile=Depends(get_current_admin_dep)):
        _resolve_actor(profile)
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute("SELECT id, name, color FROM task_tags ORDER BY name ASC")
                return {"items": [dict(r) for r in cur.fetchall()]}

    # -----------------------------------------------------------------------
    # 3. Tasks CRUD, Filtering, Kanban Move, Bulk Actions
    # -----------------------------------------------------------------------

    @router.get("/tasks-api/tasks")
    async def list_tasks(
        q: Optional[str] = Query(default=None),
        status: Optional[str] = Query(default=None),
        priority: Optional[str] = Query(default=None),
        assigneeId: Optional[int] = Query(default=None),
        category: Optional[str] = Query(default=None),
        tag: Optional[str] = Query(default=None),
        deadlineFrom: Optional[str] = Query(default=None),
        deadlineTo: Optional[str] = Query(default=None),
        overdueOnly: bool = Query(default=False),
        mine: bool = Query(default=False),
        createdByMe: bool = Query(default=False),
        watching: bool = Query(default=False),
        includeArchived: bool = Query(default=False),
        sortBy: str = Query(default="created_at", pattern="^(created_at|deadline|priority|status|updated_at|code)$"),
        sortDir: str = Query(default="desc", pattern="^(asc|desc)$"),
        profile=Depends(get_current_admin_dep),
    ):
        actor = _resolve_actor(profile)
        conds = ["t.deleted_at IS NULL"]
        params: List[Any] = []

        if not includeArchived:
            conds.append("t.archived_at IS NULL")

        # Strict RBAC: employee only sees assigned or watched tasks
        if actor["taskRole"] == "employee":
            conds.append(
                "(EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.employee_id = %s)"
                " OR EXISTS (SELECT 1 FROM task_watchers tw WHERE tw.task_id = t.id AND tw.employee_id = %s))"
            )
            params.extend([actor["id"], actor["id"]])

        if mine:
            conds.append("EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.employee_id = %s)")
            params.append(actor["id"])
        if createdByMe:
            conds.append("t.created_by = %s")
            params.append(actor["id"])
        if watching:
            conds.append("EXISTS (SELECT 1 FROM task_watchers tw WHERE tw.task_id = t.id AND tw.employee_id = %s)")
            params.append(actor["id"])
        if status:
            st_list = [s.strip() for s in status.split(",") if s.strip()]
            conds.append("t.status = ANY(%s)")
            params.append(st_list)
        if priority:
            pr_list = [p.strip() for p in priority.split(",") if p.strip()]
            conds.append("t.priority = ANY(%s)")
            params.append(pr_list)
        if assigneeId:
            conds.append("EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.employee_id = %s)")
            params.append(assigneeId)
        if category:
            conds.append("t.category = %s")
            params.append(category)
        if tag:
            conds.append(
                "EXISTS (SELECT 1 FROM task_tag_links l JOIN task_tags tg ON tg.id = l.tag_id WHERE l.task_id = t.id AND LOWER(tg.name) = LOWER(%s))"
            )
            params.append(tag.strip())
        if deadlineFrom:
            conds.append("t.deadline >= %s")
            params.append(_parse_iso_deadline(deadlineFrom))
        if deadlineTo:
            conds.append("t.deadline <= %s")
            params.append(_parse_iso_deadline(deadlineTo))
        if overdueOnly:
            conds.append("t.deadline < NOW() AND t.status NOT IN ('completed', 'cancelled')")
        if q and q.strip():
            like = f"%{q.strip()}%"
            conds.append("(t.code ILIKE %s OR t.title ILIKE %s OR t.description ILIKE %s)")
            params.extend([like, like, like])

        order_map = {
            "created_at": "t.created_at",
            "updated_at": "t.updated_at",
            "deadline": "t.deadline",
            "status": "t.status",
            "code": "t.id",
            "priority": "CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END",
        }
        order_expr = order_map[sortBy]
        direction = "ASC" if sortDir == "asc" else "DESC"
        nulls_clause = " NULLS LAST" if sortBy == "deadline" else ""

        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    f"""
                    SELECT t.*
                    FROM tasks t
                    WHERE {' AND '.join(conds)}
                    ORDER BY {order_expr} {direction}{nulls_clause}, t.id DESC
                    LIMIT 300
                    """,
                    tuple(params),
                )
                rows = [dict(r) for r in cur.fetchall()]
                team_map = {m["id"]: m for m in get_team_directory(cur=cur)}
                items = _hydrate_tasks(cur, rows, team_map)
                return {"items": items, "total": len(items)}

    @router.post("/tasks-api/tasks", status_code=201)
    async def create_task(body: TaskCreateInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        ws = get_workspace_settings()
        if body.status in ("blocked", "cancelled") and not (body.statusReason or "").strip():
            raise HTTPException(status_code=400, detail="Blok və ya Ləğv statusu üçün səbəb yazılmalıdır")

        assignee_ids = list(dict.fromkeys(body.assigneeIds))
        if not can_employee_assign(actor, ws):
            # Employee without delegation permission can only assign to self
            assignee_ids = [actor["id"]]
        elif not assignee_ids:
            assignee_ids = [actor["id"]]

        deadline_dt = _parse_iso_deadline(body.deadline)
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                code = next_task_code(cur)
                cur.execute(
                    """
                    INSERT INTO tasks (
                        code, title, description, status, status_reason, priority, deadline, category,
                        created_by, related_entity_type, related_entity_id,
                        estimated_minutes, actual_minutes, source, completed_at
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, %s, 'web', CASE WHEN %s = 'completed' THEN NOW() ELSE NULL END
                    ) RETURNING *
                    """,
                    (
                        code, body.title.strip(), body.description, body.status, body.statusReason,
                        body.priority, deadline_dt, body.category,
                        actor["id"], body.relatedEntityType, body.relatedEntityId,
                        body.estimatedMinutes, body.actualMinutes, body.status,
                    ),
                )
                row = dict(cur.fetchone())
                tid = int(row["id"])

                for aid in assignee_ids:
                    cur.execute(
                        "INSERT INTO task_assignees (task_id, employee_id, assigned_by) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                        (tid, aid, actor["id"]),
                    )
                for wid in dict.fromkeys(body.watcherIds):
                    cur.execute(
                        "INSERT INTO task_watchers (task_id, employee_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                        (tid, wid),
                    )
                if body.tags:
                    _upsert_tags(cur, tid, body.tags)
                for idx, item_title in enumerate(body.checklist):
                    if item_title.strip():
                        cur.execute(
                            "INSERT INTO task_checklist_items (task_id, title, position) VALUES (%s, %s, %s)",
                            (tid, item_title.strip()[:255], idx),
                        )
                if body.recurrence:
                    base_dt = deadline_dt or datetime.now(timezone.utc)
                    delta = (
                        timedelta(days=body.recurrence.intervalVal) if body.recurrence.frequency == "daily"
                        else timedelta(weeks=body.recurrence.intervalVal) if body.recurrence.frequency == "weekly"
                        else timedelta(days=30 * body.recurrence.intervalVal)
                    )
                    cur.execute(
                        """
                        INSERT INTO task_recurrence_rules (task_id, frequency, interval_val, next_run_at, is_active)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (tid, body.recurrence.frequency, body.recurrence.intervalVal, base_dt + delta, body.recurrence.isActive),
                    )
                cur.execute(
                    "INSERT INTO task_activity_log (task_id, actor_id, action, new_value, source) VALUES (%s, %s, 'created', %s, 'web')",
                    (tid, actor["id"], row["title"]),
                )
                team_map = {m["id"]: m for m in get_team_directory(cur=cur)}
                hydrated = _hydrate_tasks(cur, [row], team_map)[0]

        # Notify assignees (async)
        dl_str = format_baku_dt(deadline_dt)
        pr_label = PRIORITY_LABELS_AZ.get(body.priority, body.priority)
        for aid in assignee_ids:
            if aid != actor["id"] and aid in team_map:
                await dispatch_task_notification(
                    aid,
                    "task_assigned",
                    f"Yeni tapşırıq — {hydrated['code']}",
                    f"{actor['fullName']} sizə *{hydrated['code']}* ({hydrated['title']}) tapşırığını təyin etdi.\nPrioritet: {pr_label}\nSon tarix: {dl_str}",
                    task_id=hydrated["id"],
                    wa_buttons=[(f"act:start:{hydrated['code']}", "Qəbul et"), (f"act:view:{hydrated['code']}", "Detallara bax")],
                    template_name="uyol_task_assigned",
                    template_params=[team_map[aid]["fullName"], hydrated["code"], hydrated["title"], pr_label, dl_str],
                )
        return hydrated

    @router.get("/tasks-api/tasks/{code_or_id}")
    async def get_task_detail(code_or_id: str, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                task_row = _load_task_for_actor(cur, code_or_id, actor)
                tid = int(task_row["id"])
                team_map = {m["id"]: m for m in get_team_directory(cur=cur)}
                hydrated = _hydrate_tasks(cur, [task_row], team_map)[0]

                cur.execute("SELECT * FROM task_checklist_items WHERE task_id = %s ORDER BY position ASC, id ASC", (tid,))
                checklist = [
                    {
                        "id": int(x["id"]),
                        "title": x["title"],
                        "isDone": bool(x["is_done"]),
                        "position": int(x["position"]),
                        "completedAt": x["completed_at"].isoformat() if x.get("completed_at") else None,
                    }
                    for x in cur.fetchall()
                ]

                cur.execute("SELECT * FROM task_comments WHERE task_id = %s ORDER BY created_at ASC", (tid,))
                comments = [
                    {
                        "id": int(x["id"]),
                        "authorId": int(x["author_id"]),
                        "authorName": team_map.get(int(x["author_id"]), {}).get("fullName", f"#{x['author_id']}"),
                        "body": x["body"],
                        "mentions": x["mentions"] or [],
                        "source": x["source"],
                        "createdAt": x["created_at"].isoformat(),
                    }
                    for x in cur.fetchall()
                ]

                cur.execute("SELECT * FROM task_attachments WHERE task_id = %s ORDER BY created_at DESC", (tid,))
                attachments = [
                    {
                        "id": int(x["id"]),
                        "fileName": x["file_name"],
                        "mimeType": x["mime_type"],
                        "sizeBytes": int(x["size_bytes"]),
                        "source": x["source"],
                        "uploadedBy": int(x["uploaded_by"]),
                        "uploaderName": team_map.get(int(x["uploaded_by"]), {}).get("fullName", f"#{x['uploaded_by']}"),
                        "downloadUrl": f"/tasks-api/attachments/{x['id']}",
                        "createdAt": x["created_at"].isoformat(),
                    }
                    for x in cur.fetchall()
                ]

                cur.execute("SELECT * FROM task_activity_log WHERE task_id = %s ORDER BY created_at DESC LIMIT 80", (tid,))
                activity = [
                    {
                        "id": int(x["id"]),
                        "actorId": int(x["actor_id"]) if x.get("actor_id") else None,
                        "actorName": team_map.get(int(x["actor_id"]), {}).get("fullName", "Sistem") if x.get("actor_id") else "Sistem",
                        "action": x["action"],
                        "fieldName": x.get("field_name"),
                        "oldValue": x.get("old_value"),
                        "newValue": x.get("new_value"),
                        "source": x.get("source") or "web",
                        "createdAt": x["created_at"].isoformat(),
                    }
                    for x in cur.fetchall()
                ]

                return {
                    **hydrated,
                    "checklist": checklist,
                    "comments": comments,
                    "attachments": attachments,
                    "activity": activity,
                }

    @router.patch("/tasks-api/tasks/{code_or_id}")
    async def update_task(code_or_id: str, body: TaskUpdateInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        ws = get_workspace_settings()
        new_assignees_notify: List[int] = []
        status_changed_to: Optional[str] = None

        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                task = _load_task_for_actor(cur, code_or_id, actor)
                tid = int(task["id"])

                if body.status in ("blocked", "cancelled") and not (body.statusReason or task.get("status_reason") or "").strip():
                    raise HTTPException(status_code=400, detail="Blok və ya Ləğv statusu üçün səbəb məcburidir")

                updates: List[str] = []
                vals: List[Any] = []
                logs: List[tuple] = []

                if body.title is not None and body.title.strip() != task["title"]:
                    updates.append("title = %s")
                    vals.append(body.title.strip())
                    logs.append(("updated", "title", task["title"], body.title.strip()))
                if body.description is not None and body.description != (task["description"] or ""):
                    updates.append("description = %s")
                    vals.append(body.description)
                    logs.append(("updated", "description", None, "Təsvir yeniləndi"))
                if body.status is not None and body.status != task["status"]:
                    updates.append("status = %s")
                    vals.append(body.status)
                    updates.append("completed_at = NOW()" if body.status == "completed" else "completed_at = NULL")
                    logs.append(("status_changed", "status", task["status"], body.status))
                    status_changed_to = body.status
                if body.statusReason is not None:
                    updates.append("status_reason = %s")
                    vals.append(body.statusReason.strip() or None)
                if body.priority is not None and body.priority != task["priority"]:
                    if actor["taskRole"] == "employee":
                        raise HTTPException(status_code=403, detail="Prioriteti yalnız Menecer və Admin dəyişə bilər")
                    updates.append("priority = %s")
                    vals.append(body.priority)
                    logs.append(("priority_changed", "priority", task["priority"], body.priority))
                if body.clearDeadline:
                    updates.extend(["deadline = NULL", "reminded_24h_at = NULL", "reminded_1h_at = NULL", "overdue_notified_at = NULL"])
                    logs.append(("deadline_changed", "deadline", format_baku_dt(task.get("deadline")), "Silindi"))
                elif body.deadline is not None:
                    dl = _parse_iso_deadline(body.deadline)
                    updates.extend(["deadline = %s", "reminded_24h_at = NULL", "reminded_1h_at = NULL", "overdue_notified_at = NULL"])
                    vals.append(dl)
                    logs.append(("deadline_changed", "deadline", format_baku_dt(task.get("deadline")), format_baku_dt(dl)))
                if body.category is not None:
                    updates.append("category = %s")
                    vals.append(body.category or None)
                if body.relatedEntityType is not None:
                    updates.append("related_entity_type = %s")
                    vals.append(body.relatedEntityType or None)
                if body.relatedEntityId is not None:
                    updates.append("related_entity_id = %s")
                    vals.append(body.relatedEntityId or None)
                if body.estimatedMinutes is not None:
                    updates.append("estimated_minutes = %s")
                    vals.append(body.estimatedMinutes)
                if body.actualMinutes is not None:
                    updates.append("actual_minutes = %s")
                    vals.append(body.actualMinutes)

                if updates:
                    updates.append("updated_at = NOW()")
                    cur.execute(f"UPDATE tasks SET {', '.join(updates)} WHERE id = %s", tuple(vals) + (tid,))

                if body.assigneeIds is not None:
                    if not can_employee_assign(actor, ws) and set(body.assigneeIds) != set(task["assignee_ids"]):
                        raise HTTPException(status_code=403, detail="Başqa əməkdaşa təyin etmə icazəniz yoxdur")
                    old_set = set(task["assignee_ids"])
                    new_set = set(body.assigneeIds)
                    cur.execute("DELETE FROM task_assignees WHERE task_id = %s", (tid,))
                    for aid in dict.fromkeys(body.assigneeIds):
                        cur.execute("INSERT INTO task_assignees (task_id, employee_id, assigned_by) VALUES (%s, %s, %s)", (tid, aid, actor["id"]))
                    added = new_set - old_set
                    if added:
                        new_assignees_notify = list(added)
                        logs.append(("reassigned", "assignees", str(list(old_set)), str(list(new_set))))

                if body.watcherIds is not None:
                    cur.execute("DELETE FROM task_watchers WHERE task_id = %s", (tid,))
                    for wid in dict.fromkeys(body.watcherIds):
                        cur.execute("INSERT INTO task_watchers (task_id, employee_id) VALUES (%s, %s)", (tid, wid))

                if body.tags is not None:
                    _upsert_tags(cur, tid, body.tags)

                if body.clearRecurrence:
                    cur.execute("DELETE FROM task_recurrence_rules WHERE task_id = %s", (tid,))
                elif body.recurrence is not None:
                    cur.execute("SELECT deadline FROM tasks WHERE id = %s", (tid,))
                    dl_row = cur.fetchone()
                    base_dt = (dl_row["deadline"] if dl_row and dl_row["deadline"] else datetime.now(timezone.utc))
                    delta = (
                        timedelta(days=body.recurrence.intervalVal) if body.recurrence.frequency == "daily"
                        else timedelta(weeks=body.recurrence.intervalVal) if body.recurrence.frequency == "weekly"
                        else timedelta(days=30 * body.recurrence.intervalVal)
                    )
                    cur.execute(
                        """
                        INSERT INTO task_recurrence_rules (task_id, frequency, interval_val, next_run_at, is_active)
                        VALUES (%s, %s, %s, %s, %s)
                        ON CONFLICT (task_id) DO UPDATE SET
                            frequency = EXCLUDED.frequency,
                            interval_val = EXCLUDED.interval_val,
                            next_run_at = EXCLUDED.next_run_at,
                            is_active = EXCLUDED.is_active
                        """,
                        (tid, body.recurrence.frequency, body.recurrence.intervalVal, base_dt + delta, body.recurrence.isActive),
                    )

                for act, fld, ov, nv in logs:
                    cur.execute(
                        "INSERT INTO task_activity_log (task_id, actor_id, action, field_name, old_value, new_value, source) VALUES (%s, %s, %s, %s, %s, %s, 'web')",
                        (tid, actor["id"], act, fld, ov, nv),
                    )

                cur.execute("SELECT * FROM tasks WHERE id = %s", (tid,))
                updated_row = dict(cur.fetchone())
                team_map = {m["id"]: m for m in get_team_directory(cur=cur)}
                hydrated = _hydrate_tasks(cur, [updated_row], team_map)[0]

        # Post-commit notifications
        if status_changed_to:
            st_lbl = STATUS_LABELS_AZ.get(status_changed_to, status_changed_to)
            recipients = set(hydrated["assigneeIds"]) | set(hydrated["watcherIds"]) | {hydrated["createdBy"]}
            recipients.discard(actor["id"])
            for rid in recipients:
                await dispatch_task_notification(
                    rid,
                    "status_changed",
                    f"Status dəyişdi — {hydrated['code']}",
                    f"{actor['fullName']} *{hydrated['code']}* ({hydrated['title']}) tapşırığını *{st_lbl}* statusuna keçirdi.",
                    task_id=hydrated["id"],
                    wa_buttons=[(f"act:view:{hydrated['code']}", "Detallara bax")],
                    template_name="uyol_task_status_changed",
                    template_params=[hydrated["code"], hydrated["title"], actor["fullName"], st_lbl],
                )
        for aid in new_assignees_notify:
            if aid != actor["id"] and aid in team_map:
                dl_str = format_baku_dt(_parse_iso_deadline(hydrated["deadline"])) if hydrated["deadline"] else "Təyin edilməyib"
                pr_lbl = PRIORITY_LABELS_AZ.get(hydrated["priority"], hydrated["priority"])
                await dispatch_task_notification(
                    aid,
                    "task_reassigned",
                    f"Tapşırıq təyin olundu — {hydrated['code']}",
                    f"{actor['fullName']} *{hydrated['code']}* ({hydrated['title']}) tapşırığını sizə təyin etdi.",
                    task_id=hydrated["id"],
                    wa_buttons=[(f"act:start:{hydrated['code']}", "Qəbul et"), (f"act:view:{hydrated['code']}", "Detallara bax")],
                    template_name="uyol_task_assigned",
                    template_params=[team_map[aid]["fullName"], hydrated["code"], hydrated["title"], pr_lbl, dl_str],
                )

        return hydrated

    @router.patch("/tasks-api/tasks/{code_or_id}/status")
    async def move_task_status(code_or_id: str, body: StatusMoveInput, profile=Depends(get_current_admin_dep)):
        return await update_task(
            code_or_id,
            TaskUpdateInput(status=body.status, statusReason=body.statusReason),
            profile=profile,
        )

    @router.delete("/tasks-api/tasks/{code_or_id}")
    async def delete_or_archive_task(
        code_or_id: str,
        hard: bool = Query(default=False),
        profile=Depends(get_current_admin_dep),
    ):
        actor = _resolve_actor(profile)
        if actor["taskRole"] == "employee":
            raise HTTPException(status_code=403, detail="Tapşırığı silmək və ya arxivləmək icazəniz yoxdur")
        if hard and actor["taskRole"] != "admin":
            raise HTTPException(status_code=403, detail="Tam silmə yalnız Admin (SUPER_ADMIN) tərəfindən edilə bilər")

        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                task = _load_task_for_actor(cur, code_or_id, actor)
                tid = int(task["id"])
                if hard:
                    cur.execute("DELETE FROM tasks WHERE id = %s", (tid,))
                    return {"ok": True, "mode": "hard_deleted"}
                cur.execute("UPDATE tasks SET archived_at = NOW(), updated_at = NOW() WHERE id = %s", (tid,))
                cur.execute(
                    "INSERT INTO task_activity_log (task_id, actor_id, action, new_value, source) VALUES (%s, %s, 'archived', 'Arxivləndi', 'web')",
                    (tid, actor["id"]),
                )
                return {"ok": True, "mode": "archived"}

    @router.post("/tasks-api/tasks/bulk")
    async def bulk_task_action(body: BulkActionInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] == "employee":
            raise HTTPException(status_code=403, detail="Toplu əməliyyat yalnız Menecer və Admin üçündür")
        if body.action == "delete" and actor["taskRole"] != "admin":
            raise HTTPException(status_code=403, detail="Tam silmə yalnız Admin üçündür")

        with get_conn() as conn:
            with conn.cursor() as cur:
                if body.action == "status":
                    if not body.status:
                        raise HTTPException(status_code=400, detail="Status seçilməyib")
                    if body.status in ("blocked", "cancelled") and not (body.statusReason or "").strip():
                        raise HTTPException(status_code=400, detail="Blok/Ləğv üçün səbəb yazılmalıdır")
                    cur.execute(
                        """
                        UPDATE tasks
                        SET status = %s,
                            status_reason = COALESCE(%s, status_reason),
                            completed_at = CASE WHEN %s = 'completed' THEN NOW() ELSE NULL END,
                            updated_at = NOW()
                        WHERE id = ANY(%s) AND deleted_at IS NULL
                        """,
                        (body.status, body.statusReason, body.status, body.taskIds),
                    )
                elif body.action == "assign":
                    if not body.assigneeIds:
                        raise HTTPException(status_code=400, detail="Əməkdaş seçilməyib")
                    for tid in body.taskIds:
                        for aid in body.assigneeIds:
                            cur.execute(
                                "INSERT INTO task_assignees (task_id, employee_id, assigned_by) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                                (tid, aid, actor["id"]),
                            )
                elif body.action == "archive":
                    cur.execute("UPDATE tasks SET archived_at = NOW(), updated_at = NOW() WHERE id = ANY(%s)", (body.taskIds,))
                elif body.action == "restore":
                    cur.execute("UPDATE tasks SET archived_at = NULL, updated_at = NOW() WHERE id = ANY(%s)", (body.taskIds,))
                elif body.action == "delete":
                    cur.execute("DELETE FROM tasks WHERE id = ANY(%s)", (body.taskIds,))
        return {"ok": True, "affected": len(body.taskIds)}

    # -----------------------------------------------------------------------
    # 4. Checklist, Comments & Attachments
    # -----------------------------------------------------------------------

    @router.post("/tasks-api/tasks/{code_or_id}/checklist", status_code=201)
    async def add_checklist_item(code_or_id: str, body: ChecklistCreateInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                task = _load_task_for_actor(cur, code_or_id, actor)
                cur.execute("SELECT COALESCE(MAX(position), -1) + 1 AS pos FROM task_checklist_items WHERE task_id = %s", (task["id"],))
                pos = int(cur.fetchone()["pos"])
                cur.execute(
                    "INSERT INTO task_checklist_items (task_id, title, position) VALUES (%s, %s, %s) RETURNING *",
                    (task["id"], body.title.strip(), pos),
                )
                row = dict(cur.fetchone())
                return {"id": int(row["id"]), "title": row["title"], "isDone": False, "position": pos}

    @router.patch("/tasks-api/tasks/{code_or_id}/checklist/{item_id}")
    async def update_checklist_item(code_or_id: str, item_id: int, body: ChecklistToggleInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                task = _load_task_for_actor(cur, code_or_id, actor)
                if body.isDone is not None:
                    cur.execute(
                        """
                        UPDATE task_checklist_items
                        SET is_done = %s,
                            completed_by = CASE WHEN %s THEN %s ELSE NULL END,
                            completed_at = CASE WHEN %s THEN NOW() ELSE NULL END
                        WHERE id = %s AND task_id = %s
                        RETURNING *
                        """,
                        (body.isDone, body.isDone, actor["id"], body.isDone, item_id, task["id"]),
                    )
                elif body.title is not None:
                    cur.execute(
                        "UPDATE task_checklist_items SET title = %s WHERE id = %s AND task_id = %s RETURNING *",
                        (body.title.strip(), item_id, task["id"]),
                    )
                else:
                    raise HTTPException(status_code=400, detail="Dəyişiklik göndərilməyib")
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=404, detail="Alt tapşırıq tapılmadı")
                return {"id": int(row["id"]), "title": row["title"], "isDone": bool(row["is_done"])}

    @router.delete("/tasks-api/tasks/{code_or_id}/checklist/{item_id}")
    async def delete_checklist_item(code_or_id: str, item_id: int, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                task = _load_task_for_actor(cur, code_or_id, actor)
                cur.execute("DELETE FROM task_checklist_items WHERE id = %s AND task_id = %s", (item_id, task["id"]))
                return {"ok": True}

    @router.post("/tasks-api/tasks/{code_or_id}/comments", status_code=201)
    async def add_comment(code_or_id: str, body: CommentInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        clean = body.body.strip()
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                task = _load_task_for_actor(cur, code_or_id, actor)
                team = get_team_directory(cur=cur)
                mentioned_ids: List[int] = []
                for tok in [w[1:] for w in clean.split() if w.startswith("@") and len(w) > 1]:
                    for m in match_employees_by_name(tok, team):
                        if m["id"] not in mentioned_ids:
                            mentioned_ids.append(m["id"])

                cur.execute(
                    """
                    INSERT INTO task_comments (task_id, author_id, body, mentions, source)
                    VALUES (%s, %s, %s, %s::jsonb, 'web') RETURNING *
                    """,
                    (task["id"], actor["id"], clean, json.dumps(mentioned_ids)),
                )
                row = dict(cur.fetchone())
                cur.execute(
                    "INSERT INTO task_activity_log (task_id, actor_id, action, new_value, source) VALUES (%s, %s, 'comment_added', %s, 'web')",
                    (task["id"], actor["id"], clean[:200]),
                )

        recipients = set(mentioned_ids) | set(task["assignee_ids"]) | set(task["watcher_ids"])
        recipients.discard(actor["id"])
        for rid in recipients:
            await dispatch_task_notification(
                rid,
                "comment_mention",
                f"Yeni şərh — {task['code']}",
                f"{actor['fullName']} *{task['code']}* ({task['title']}) tapşırığında yazdı: \"{clean[:160]}\"",
                task_id=task["id"],
                wa_buttons=[(f"act:view:{task['code']}", "Detallara bax")],
                template_name="uyol_task_mention",
                template_params=[actor["fullName"], task["code"], task["title"], clean[:120]],
            )

        return {
            "id": int(row["id"]),
            "authorId": actor["id"],
            "authorName": actor["fullName"],
            "body": row["body"],
            "mentions": mentioned_ids,
            "source": "web",
            "createdAt": row["created_at"].isoformat(),
        }

    @router.post("/tasks-api/tasks/{code_or_id}/attachments", status_code=201)
    async def upload_attachment(
        code_or_id: str,
        file: UploadFile = File(...),
        profile=Depends(get_current_admin_dep),
    ):
        actor = _resolve_actor(profile)
        content = await file.read()
        mime = file.content_type or "application/octet-stream"
        ok, msg = validate_attachment_bytes(file.filename or "file", mime, content)
        if not ok:
            raise HTTPException(status_code=400, detail=msg)

        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                task = _load_task_for_actor(cur, code_or_id, actor)
                saved_path = save_attachment_file(int(task["id"]), file.filename or "file", content)
                cur.execute(
                    """
                    INSERT INTO task_attachments (task_id, uploaded_by, file_name, stored_path, mime_type, size_bytes, source)
                    VALUES (%s, %s, %s, %s, %s, %s, 'web') RETURNING *
                    """,
                    (task["id"], actor["id"], file.filename or "file", saved_path, mime, len(content)),
                )
                row = dict(cur.fetchone())
                cur.execute(
                    "INSERT INTO task_activity_log (task_id, actor_id, action, new_value, source) VALUES (%s, %s, 'attachment_added', %s, 'web')",
                    (task["id"], actor["id"], row["file_name"]),
                )
                return {
                    "id": int(row["id"]),
                    "fileName": row["file_name"],
                    "mimeType": row["mime_type"],
                    "sizeBytes": int(row["size_bytes"]),
                    "source": "web",
                    "uploadedBy": actor["id"],
                    "uploaderName": actor["fullName"],
                    "downloadUrl": f"/tasks-api/attachments/{row['id']}",
                    "createdAt": row["created_at"].isoformat(),
                }

    @router.get("/tasks-api/attachments/{attachment_id}")
    async def download_attachment(attachment_id: int, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute("SELECT * FROM task_attachments WHERE id = %s", (attachment_id,))
                att = cur.fetchone()
                if not att:
                    raise HTTPException(status_code=404, detail="Fayl tapılmadı")
                _load_task_for_actor(cur, str(att["task_id"]), actor)
        p = Path(att["stored_path"])
        if not p.exists():
            raise HTTPException(status_code=404, detail="Fayl diskdə tapılmadı")
        return FileResponse(path=str(p), filename=att["file_name"], media_type=att["mime_type"])

    # -----------------------------------------------------------------------
    # 5. Reports & CSV Export
    # -----------------------------------------------------------------------

    @router.get("/tasks-api/reports")
    async def get_task_reports(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        scope_sql = ""
        scope_params: tuple = ()
        if actor["taskRole"] == "employee":
            scope_sql = " AND (EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.employee_id = %s) OR EXISTS (SELECT 1 FROM task_watchers tw WHERE tw.task_id = t.id AND tw.employee_id = %s))"
            scope_params = (actor["id"], actor["id"])

        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                # KPIs
                cur.execute(
                    f"""
                    SELECT
                        COUNT(*) FILTER (WHERE t.status NOT IN ('completed', 'cancelled')) AS open_tasks,
                        COUNT(*) FILTER (WHERE t.status NOT IN ('completed', 'cancelled') AND t.deadline < NOW()) AS overdue_tasks,
                        COUNT(*) FILTER (WHERE t.status = 'completed' AND t.completed_at >= NOW() - INTERVAL '7 days') AS completed_this_week,
                        COALESCE(AVG(EXTRACT(EPOCH FROM (t.completed_at - t.created_at)) / 3600.0)
                            FILTER (WHERE t.status = 'completed' AND t.completed_at IS NOT NULL), 0) AS avg_completion_hours,
                        COUNT(*) FILTER (WHERE t.status = 'completed' AND t.deadline IS NOT NULL) AS completed_with_dl,
                        COUNT(*) FILTER (WHERE t.status = 'completed' AND t.deadline IS NOT NULL AND t.completed_at <= t.deadline) AS completed_on_time
                    FROM tasks t
                    WHERE t.deleted_at IS NULL AND t.archived_at IS NULL {scope_sql}
                    """,
                    scope_params,
                )
                k = cur.fetchone() or {}
                c_dl = int(k.get("completed_with_dl") or 0)
                c_ot = int(k.get("completed_on_time") or 0)
                on_time_pct = round((c_ot / c_dl) * 100, 1) if c_dl > 0 else 0.0

                # Workload by employee
                team_map = {m["id"]: m for m in get_team_directory(cur=cur)}
                cur.execute(
                    f"""
                    SELECT ta.employee_id,
                           COUNT(*) FILTER (WHERE t.status NOT IN ('completed', 'cancelled')) AS open_count,
                           COUNT(*) FILTER (WHERE t.status NOT IN ('completed', 'cancelled') AND t.deadline < NOW()) AS overdue_count,
                           COUNT(*) FILTER (WHERE t.status = 'completed') AS completed_count
                    FROM task_assignees ta
                    JOIN tasks t ON t.id = ta.task_id
                    WHERE t.deleted_at IS NULL AND t.archived_at IS NULL {scope_sql}
                    GROUP BY ta.employee_id
                    ORDER BY open_count DESC
                    """,
                    scope_params,
                )
                workload = [
                    {
                        "employeeId": int(r["employee_id"]),
                        "name": team_map.get(int(r["employee_id"]), {}).get("fullName", f"#{r['employee_id']}"),
                        "open": int(r["open_count"]),
                        "overdue": int(r["overdue_count"]),
                        "completed": int(r["completed_count"]),
                    }
                    for r in cur.fetchall()
                ]

                # Monthly created vs completed (last 6 months)
                cur.execute(
                    f"""
                    WITH months AS (
                        SELECT generate_series(
                            date_trunc('month', (NOW() AT TIME ZONE 'Asia/Baku') - INTERVAL '5 months'),
                            date_trunc('month', NOW() AT TIME ZONE 'Asia/Baku'),
                            INTERVAL '1 month'
                        )::date AS m
                    )
                    SELECT to_char(m.m, 'YYYY-MM') AS month_key,
                           (SELECT COUNT(*) FROM tasks t WHERE t.deleted_at IS NULL {scope_sql}
                            AND date_trunc('month', t.created_at AT TIME ZONE 'Asia/Baku')::date = m.m) AS created,
                           (SELECT COUNT(*) FROM tasks t WHERE t.deleted_at IS NULL {scope_sql}
                            AND t.completed_at IS NOT NULL
                            AND date_trunc('month', t.completed_at AT TIME ZONE 'Asia/Baku')::date = m.m) AS completed
                    FROM months m
                    ORDER BY m.m ASC
                    """,
                    scope_params + scope_params,
                )
                az_months = ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"]
                monthly = []
                for r in cur.fetchall():
                    yr, mo = r["month_key"].split("-")
                    monthly.append({
                        "month": r["month_key"],
                        "label": f"{az_months[int(mo) - 1]} {yr}",
                        "created": int(r["created"]),
                        "completed": int(r["completed"]),
                    })

                # Status distribution
                cur.execute(
                    f"""
                    SELECT t.status, COUNT(*) AS cnt
                    FROM tasks t WHERE t.deleted_at IS NULL AND t.archived_at IS NULL {scope_sql}
                    GROUP BY t.status
                    """,
                    scope_params,
                )
                by_status = [
                    {"key": r["status"], "label": STATUS_LABELS_AZ.get(r["status"], r["status"]), "value": int(r["cnt"])}
                    for r in cur.fetchall()
                ]

                # Priority distribution
                cur.execute(
                    f"""
                    SELECT t.priority, COUNT(*) AS cnt
                    FROM tasks t WHERE t.deleted_at IS NULL AND t.archived_at IS NULL {scope_sql}
                    GROUP BY t.priority
                    """,
                    scope_params,
                )
                by_priority = [
                    {"key": r["priority"], "label": PRIORITY_LABELS_AZ.get(r["priority"], r["priority"]), "value": int(r["cnt"])}
                    for r in cur.fetchall()
                ]

                # Category breakdown
                cur.execute(
                    f"""
                    SELECT COALESCE(NULLIF(t.category, ''), 'Kateqoriyasız') AS cat, COUNT(*) AS cnt
                    FROM tasks t WHERE t.deleted_at IS NULL AND t.archived_at IS NULL {scope_sql}
                    GROUP BY 1 ORDER BY cnt DESC
                    """,
                    scope_params,
                )
                by_category = [{"label": r["cat"], "value": int(r["cnt"])} for r in cur.fetchall()]

                return {
                    "kpis": {
                        "openTasks": int(k.get("open_tasks") or 0),
                        "overdueTasks": int(k.get("overdue_tasks") or 0),
                        "completedThisWeek": int(k.get("completed_this_week") or 0),
                        "avgCompletionHours": round(float(k.get("avg_completion_hours") or 0), 1),
                        "onTimeRatePct": on_time_pct,
                    },
                    "workload": workload,
                    "monthly": monthly,
                    "byStatus": by_status,
                    "byPriority": by_priority,
                    "byCategory": by_category,
                }

    @router.get("/tasks-api/reports/export.csv")
    async def export_tasks_csv(profile=Depends(get_current_admin_dep)):
        data = await list_tasks(includeArchived=True, profile=profile)
        buf = io.StringIO()
        buf.write("\ufeff")  # UTF-8 BOM for Excel Azerbaijani characters
        writer = csv.writer(buf)
        writer.writerow(["Kod", "Başlıq", "Status", "Prioritet", "Kateqoriya", "Məsul Əməkdaşlar", "Son Tarix", "Mənbə", "Yaradılma Tarixi"])
        for t in data["items"]:
            writer.writerow([
                t["code"],
                t["title"],
                STATUS_LABELS_AZ.get(t["status"], t["status"]),
                PRIORITY_LABELS_AZ.get(t["priority"], t["priority"]),
                t["category"] or "",
                ", ".join(a["fullName"] for a in t["assignees"]),
                t["deadline"] or "",
                "WhatsApp" if t["source"] == "whatsapp" else "Admin Panel",
                t["createdAt"] or "",
            ])
        return StreamingResponse(
            iter([buf.getvalue()]),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="uyol_tapsiriqlar.csv"'},
        )

    # -----------------------------------------------------------------------
    # 6. In-App Notifications & Employee Notification Settings
    # -----------------------------------------------------------------------

    @router.get("/tasks-api/notifications")
    async def get_my_notifications(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT n.*, t.code AS task_code
                    FROM task_notifications n
                    LEFT JOIN tasks t ON t.id = n.task_id
                    WHERE n.employee_id = %s
                    ORDER BY n.created_at DESC LIMIT 40
                    """,
                    (actor["id"],),
                )
                items = [
                    {
                        "id": int(r["id"]),
                        "taskId": r["task_id"],
                        "taskCode": r.get("task_code"),
                        "eventType": r["event_type"],
                        "title": r["title"],
                        "body": r["body"],
                        "isRead": bool(r["is_read"]),
                        "createdAt": r["created_at"].isoformat(),
                    }
                    for r in cur.fetchall()
                ]
                unread = sum(1 for x in items if not x["isRead"])
                return {"items": items, "unreadCount": unread}

    @router.post("/tasks-api/notifications/read-all")
    async def mark_all_notifications_read(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("UPDATE task_notifications SET is_read = TRUE WHERE employee_id = %s AND is_read = FALSE", (actor["id"],))
        return {"ok": True}

    @router.get("/tasks-api/notification-settings")
    async def get_my_notif_settings(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        s = get_employee_notification_settings(actor["id"])
        return {
            "inAppEnabled": bool(s["in_app_enabled"]),
            "whatsappEnabled": bool(s["whatsapp_enabled"]),
            "emailEnabled": bool(s["email_enabled"]),
            "quietHoursEnabled": bool(s["quiet_hours_enabled"]),
            "quietStart": s["quiet_start"],
            "quietEnd": s["quiet_end"],
            "morningDigestEnabled": bool(s["morning_digest_enabled"]),
            "events": s["events"],
        }

    @router.put("/tasks-api/notification-settings")
    async def update_my_notif_settings(body: NotificationSettingsInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        merged_events = {**DEFAULT_NOTIFICATION_EVENTS, **body.events}
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO notification_settings (
                        employee_id, in_app_enabled, whatsapp_enabled, email_enabled,
                        quiet_hours_enabled, quiet_start, quiet_end, morning_digest_enabled, events, updated_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, NOW())
                    ON CONFLICT (employee_id) DO UPDATE SET
                        in_app_enabled = EXCLUDED.in_app_enabled,
                        whatsapp_enabled = EXCLUDED.whatsapp_enabled,
                        email_enabled = EXCLUDED.email_enabled,
                        quiet_hours_enabled = EXCLUDED.quiet_hours_enabled,
                        quiet_start = EXCLUDED.quiet_start,
                        quiet_end = EXCLUDED.quiet_end,
                        morning_digest_enabled = EXCLUDED.morning_digest_enabled,
                        events = EXCLUDED.events,
                        updated_at = NOW()
                    """,
                    (
                        actor["id"], body.inAppEnabled, body.whatsappEnabled, body.emailEnabled,
                        body.quietHoursEnabled, body.quietStart, body.quietEnd, body.morningDigestEnabled,
                        json.dumps(merged_events),
                    ),
                )
        return {"ok": True}

    # -----------------------------------------------------------------------
    # 7. Workspace Settings & WhatsApp Bot Management
    # -----------------------------------------------------------------------

    @router.get("/tasks-api/settings")
    async def get_settings(profile=Depends(get_current_admin_dep)):
        _resolve_actor(profile)
        ws = get_workspace_settings()
        return {
            "statuses": ws["statuses"],
            "categories": ws["categories"],
            "employeeCanAssign": bool(ws["employee_can_assign"]),
            "botEnabled": bool(ws["bot_enabled"]),
            "nluEnabled": bool(ws["nlu_enabled"]),
            "sttEnabled": bool(ws["stt_enabled"]),
            "morningDigestTime": ws["morning_digest_time"],
            "skipWeekendsDigest": bool(ws["skip_weekends_digest"]),
            "reminder24hEnabled": bool(ws["reminder_24h_enabled"]),
            "reminder1hEnabled": bool(ws["reminder_1h_enabled"]),
            "defaultQuietStart": ws["default_quiet_start"],
            "defaultQuietEnd": ws["default_quiet_end"],
            "whatsappEvents": ws["whatsapp_events"],
        }

    @router.put("/tasks-api/settings")
    async def update_settings(body: WorkspaceSettingsUpdateInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] not in ("admin", "manager"):
            raise HTTPException(status_code=403, detail="Ayarları yalnız Admin və Menecer dəyişə bilər")

        ws = get_workspace_settings()
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE task_workspace_settings SET
                        statuses = %s::jsonb,
                        categories = %s::jsonb,
                        employee_can_assign = %s,
                        bot_enabled = %s,
                        nlu_enabled = %s,
                        stt_enabled = %s,
                        morning_digest_time = %s,
                        skip_weekends_digest = %s,
                        reminder_24h_enabled = %s,
                        reminder_1h_enabled = %s,
                        default_quiet_start = %s,
                        default_quiet_end = %s,
                        whatsapp_events = %s::jsonb,
                        updated_at = NOW()
                    WHERE id = 1
                    """,
                    (
                        json.dumps(body.statuses if body.statuses is not None else ws["statuses"], ensure_ascii=False),
                        json.dumps(body.categories if body.categories is not None else ws["categories"], ensure_ascii=False),
                        body.employeeCanAssign if body.employeeCanAssign is not None else ws["employee_can_assign"],
                        body.botEnabled if body.botEnabled is not None else ws["bot_enabled"],
                        body.nluEnabled if body.nluEnabled is not None else ws["nlu_enabled"],
                        body.sttEnabled if body.sttEnabled is not None else ws["stt_enabled"],
                        body.morningDigestTime or ws["morning_digest_time"],
                        body.skipWeekendsDigest if body.skipWeekendsDigest is not None else ws["skip_weekends_digest"],
                        body.reminder24hEnabled if body.reminder24hEnabled is not None else ws["reminder_24h_enabled"],
                        body.reminder1hEnabled if body.reminder1hEnabled is not None else ws["reminder_1h_enabled"],
                        body.defaultQuietStart or ws["default_quiet_start"],
                        body.defaultQuietEnd or ws["default_quiet_end"],
                        json.dumps(body.whatsappEvents if body.whatsappEvents is not None else ws["whatsapp_events"]),
                    ),
                )
        return {"ok": True}

    @router.get("/tasks-api/whatsapp/status")
    async def get_whatsapp_status(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] not in ("admin", "manager"):
            raise HTTPException(status_code=403, detail="Bot statusu yalnız Admin və Menecer üçün əlçatandır")
        cfg = get_wa_config()
        ws = get_workspace_settings()
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT
                        COUNT(*) FILTER (WHERE status = 'verified') AS verified_links,
                        COUNT(*) FILTER (WHERE status = 'pending') AS pending_links
                    FROM employee_whatsapp_links
                    """
                )
                lstats = cur.fetchone() or {}
                cur.execute(
                    """
                    SELECT
                        COUNT(*) FILTER (WHERE direction = 'outbound' AND status = 'failed') AS failed_24h,
                        COUNT(*) FILTER (WHERE is_unrecognized = TRUE) AS unrecognized_24h,
                        COUNT(*) AS total_24h
                    FROM whatsapp_messages
                    WHERE created_at >= NOW() - INTERVAL '24 hours'
                    """
                )
                mstats = cur.fetchone() or {}

        conn_status = "active" if (cfg["configured"] and ws.get("bot_enabled", True)) else ("disabled" if not ws.get("bot_enabled", True) else "not_configured")
        return {
            "connectionStatus": conn_status,
            "apiConfigured": cfg["configured"],
            "webhookSecretConfigured": cfg["webhook_secret_configured"],
            "webhookUrl": "https://admin.uyol.app/webhooks/whatsapp",
            "apiVersion": cfg["api_version"],
            "botEnabled": bool(ws.get("bot_enabled", True)),
            "lastWebhookAt": ws["last_webhook_at"].isoformat() if ws.get("last_webhook_at") else None,
            "lastWebhookError": ws.get("last_webhook_error"),
            "verifiedLinks": int(lstats.get("verified_links") or 0),
            "pendingLinks": int(lstats.get("pending_links") or 0),
            "messagesLast24h": int(mstats.get("total_24h") or 0),
            "failedLast24h": int(mstats.get("failed_24h") or 0),
            "unrecognizedLast24h": int(mstats.get("unrecognized_24h") or 0),
        }

    @router.post("/tasks-api/whatsapp/link/initiate")
    async def initiate_whatsapp_link(body: WhatsAppLinkInitiateInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        target_emp_id = actor["id"]
        if body.employeeId and body.employeeId != actor["id"]:
            if actor["taskRole"] not in ("admin", "manager"):
                raise HTTPException(status_code=403, detail="Başqa əməkdaş üçün nömrə əlavə etmə icazəniz yoxdur")
            target_emp_id = body.employeeId

        phone_e164 = normalize_phone_e164(body.phone)
        if not phone_e164:
            raise HTTPException(status_code=400, detail="Telefon nömrəsi düzgün E.164 formatında deyil (məs: +994501234567)")

        otp = f"{secrets.randbelow(900000) + 100000}"
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)

        with get_conn() as conn:
            with conn.cursor() as cur:
                # Check if phone is already bound to someone else
                cur.execute(
                    "SELECT employee_id FROM employee_whatsapp_links WHERE phone_e164 = %s AND employee_id <> %s AND status <> 'disconnected'",
                    (phone_e164, target_emp_id),
                )
                if cur.fetchone():
                    raise HTTPException(status_code=409, detail="Bu telefon nömrəsi başqa əməkdaşa bağlıdır")

                cur.execute(
                    """
                    INSERT INTO employee_whatsapp_links (
                        employee_id, phone_e164, verification_code, code_expires_at, status, verified_at, updated_at
                    ) VALUES (%s, %s, %s, %s, 'pending', NULL, NOW())
                    ON CONFLICT (employee_id) DO UPDATE SET
                        phone_e164 = EXCLUDED.phone_e164,
                        verification_code = EXCLUDED.verification_code,
                        code_expires_at = EXCLUDED.code_expires_at,
                        status = 'pending',
                        verified_at = NULL,
                        updated_at = NOW()
                    """,
                    (target_emp_id, phone_e164, otp, expires_at),
                )

        return {
            "employeeId": target_emp_id,
            "phoneE164": phone_e164,
            "verificationCode": otp,
            "expiresAt": expires_at.isoformat(),
            "expiresInMinutes": 10,
            "instruction": f"WhatsApp-da UYOL botuna 10 dəqiqə ərzində yalnız bu kodu göndərin: {otp}",
        }

    @router.delete("/tasks-api/whatsapp/links/{employee_id}")
    async def disconnect_whatsapp_link(employee_id: int, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if employee_id != actor["id"] and actor["taskRole"] not in ("admin", "manager"):
            raise HTTPException(status_code=403, detail="Başqa əməkdaşın WhatsApp əlaqəsini kəsmək icazəniz yoxdur")
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE employee_whatsapp_links SET status = 'disconnected', verification_code = NULL, updated_at = NOW() WHERE employee_id = %s",
                    (employee_id,),
                )
                cur.execute("DELETE FROM bot_sessions WHERE employee_id = %s", (employee_id,))
        return {"ok": True}

    @router.post("/tasks-api/whatsapp/test")
    async def send_whatsapp_test(body: WhatsAppTestMessageInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] not in ("admin", "manager"):
            raise HTTPException(status_code=403, detail="Test mesajı yalnız Admin və Menecer üçündür")
        phone_e164 = normalize_phone_e164(body.phone)
        if not phone_e164:
            raise HTTPException(status_code=400, detail="Telefon nömrəsi düzgün formatda deyil (+994...)")
        res = await send_text_message(phone_e164, body.message, employee_id=actor["id"])
        return res

    @router.get("/tasks-api/whatsapp/templates")
    async def list_whatsapp_templates(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] not in ("admin", "manager"):
            raise HTTPException(status_code=403, detail="Template siyahısı yalnız Admin və Menecer üçündür")
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute("SELECT * FROM whatsapp_templates ORDER BY id ASC")
                return {
                    "items": [
                        {
                            "id": int(r["id"]),
                            "name": r["name"],
                            "category": r["category"],
                            "language": r["language"],
                            "bodyText": r["body_text"],
                            "variables": r["variables"] or [],
                            "buttons": r["buttons"] or [],
                            "status": r["status"],
                            "metaTemplateId": r.get("meta_template_id"),
                            "updatedAt": r["updated_at"].isoformat() if r.get("updated_at") else None,
                        }
                        for r in cur.fetchall()
                    ]
                }

    @router.patch("/tasks-api/whatsapp/templates/{template_id}")
    async def update_whatsapp_template(template_id: int, body: WhatsAppTemplateUpdateInput, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] not in ("admin", "manager"):
            raise HTTPException(status_code=403, detail="Template statusunu yalnız Admin və Menecer yeniləyə bilər")
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE whatsapp_templates
                    SET status = COALESCE(%s, status),
                        meta_template_id = COALESCE(%s, meta_template_id),
                        updated_at = NOW()
                    WHERE id = %s
                    """,
                    (body.status, body.metaTemplateId, template_id),
                )
        return {"ok": True}

    @router.get("/tasks-api/whatsapp/logs")
    async def list_whatsapp_logs(
        filterType: str = Query(default="all", pattern="^(all|failed|unrecognized|inbound|outbound)$"),
        limit: int = Query(default=60, ge=1, le=200),
        profile=Depends(get_current_admin_dep),
    ):
        actor = _resolve_actor(profile)
        if actor["taskRole"] not in ("admin", "manager"):
            raise HTTPException(status_code=403, detail="Bot jurnalı yalnız Admin və Menecer üçündür")

        cond = "TRUE"
        if filterType == "failed":
            cond = "m.status = 'failed'"
        elif filterType == "unrecognized":
            cond = "m.is_unrecognized = TRUE"
        elif filterType == "inbound":
            cond = "m.direction = 'inbound'"
        elif filterType == "outbound":
            cond = "m.direction = 'outbound'"

        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                team_map = {m["id"]: m for m in get_team_directory(cur=cur)}
                cur.execute(
                    f"""
                    SELECT m.*, t.code AS task_code
                    FROM whatsapp_messages m
                    LEFT JOIN tasks t ON t.id = m.task_id
                    WHERE {cond}
                    ORDER BY m.created_at DESC
                    LIMIT %s
                    """,
                    (limit,),
                )
                items = []
                for r in cur.fetchall():
                    payload = r.get("payload") or {}
                    preview = ""
                    if isinstance(payload, dict):
                        if "text" in payload and isinstance(payload["text"], dict):
                            preview = payload["text"].get("body", "")
                        elif "interactive" in payload:
                            inter = payload["interactive"]
                            preview = (
                                (inter.get("body") or {}).get("text")
                                or (inter.get("button_reply") or {}).get("title")
                                or (inter.get("list_reply") or {}).get("title")
                                or "İnteraktiv mesaj"
                            )
                        elif "template" in payload:
                            tpl = payload["template"]
                            preview = f"Template: {tpl.get('name') if isinstance(tpl, dict) else tpl}"
                    items.append({
                        "id": int(r["id"]),
                        "direction": r["direction"],
                        "waMessageId": r.get("wa_message_id"),
                        "messageType": r["message_type"],
                        "status": r["status"],
                        "phoneMasked": r["phone_masked"],
                        "preview": preview[:220],
                        "taskCode": r.get("task_code"),
                        "employeeName": team_map.get(int(r["employee_id"]), {}).get("fullName") if r.get("employee_id") else None,
                        "errorMessage": r.get("error_message"),
                        "isUnrecognized": bool(r["is_unrecognized"]),
                        "retries": int(r.get("retries") or 0),
                        "createdAt": r["created_at"].isoformat(),
                    })
                return {"items": items}

    # -----------------------------------------------------------------------
    # 8. Live Support Agent Access Control (SuperAdmin assigns who serves)
    # -----------------------------------------------------------------------

    @router.get("/tasks-api/support-agents/me")
    async def get_my_support_access(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        is_super = actor["taskRole"] == "admin"
        is_assigned = False
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT 1 FROM support_agent_assignments WHERE employee_id = %s",
                    (actor["id"],),
                )
                is_assigned = cur.fetchone() is not None
        return {
            "employeeId": actor["id"],
            "isSuperAdmin": is_super,
            "isAssignedAgent": is_assigned and not is_super,
            "canViewSupport": is_super or is_assigned,
            "canServeSupport": is_assigned and not is_super,
        }

    @router.get("/tasks-api/support-agents")
    async def list_support_agents(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] != "admin":
            raise HTTPException(
                status_code=403,
                detail="Canlı Dəstək operatorlarının siyahısı yalnız Super Admin üçün əlçatandır",
            )
        team = get_team_directory()
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute("SELECT employee_id, assigned_by, assigned_at FROM support_agent_assignments")
                assigned_map = {int(r["employee_id"]): r for r in cur.fetchall()}

        items = []
        for m in team:
            # SuperAdmins monitor & view reports; non-superadmin team accounts can be assigned as agents
            if m["taskRole"] == "admin":
                continue
            a = assigned_map.get(m["id"])
            items.append({
                "id": m["id"],
                "uid": m["uid"],
                "fullName": m["fullName"],
                "email": m["email"],
                "roles": m["roles"],
                "taskRole": m["taskRole"],
                "isAssigned": a is not None,
                "assignedAt": a["assigned_at"].isoformat() if a and a.get("assigned_at") else None,
            })
        return {"items": items}

    @router.post("/tasks-api/support-agents/{employee_id}")
    async def assign_support_agent(employee_id: int, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] != "admin":
            raise HTTPException(
                status_code=403,
                detail="Canlı Dəstək operatoru təyin etmək yalnız Super Admin icazəsindədir",
            )
        target = get_employee_by_id(employee_id)
        if not target:
            raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı")
        if target["taskRole"] == "admin":
            raise HTTPException(
                status_code=400,
                detail="Super Admin hesabı operator kimi deyil, izləmə və hesabat rejimində işləyir",
            )
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO support_agent_assignments (employee_id, assigned_by, assigned_at)
                    VALUES (%s, %s, NOW())
                    ON CONFLICT (employee_id) DO UPDATE SET assigned_by = EXCLUDED.assigned_by, assigned_at = NOW()
                    """,
                    (employee_id, actor["id"]),
                )
        return {"ok": True, "employeeId": employee_id, "isAssigned": True}

    @router.delete("/tasks-api/support-agents/{employee_id}")
    async def remove_support_agent(employee_id: int, profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] != "admin":
            raise HTTPException(
                status_code=403,
                detail="Canlı Dəstək icazəsini ləğv etmək yalnız Super Admin icazəsindədir",
            )
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM support_agent_assignments WHERE employee_id = %s", (employee_id,))
        return {"ok": True, "employeeId": employee_id, "isAssigned": False}

    # -----------------------------------------------------------------------
    # 9. Cross-Server ERP Proxy (admin.uyol.app -> logistics.uyol.app, SuperAdmin only)
    # -----------------------------------------------------------------------

    @router.get("/tasks-api/erp-proxy/_health")
    async def erp_proxy_health(profile=Depends(get_current_admin_dep)):
        actor = _resolve_actor(profile)
        if actor["taskRole"] != "admin":
            raise HTTPException(status_code=403, detail="ERP idarəetməsi yalnız Super Admin üçün əlçatandır")

        services_order: List[str] = list(FALLBACK_ERP_SERVICES)
        try:
            async with httpx.AsyncClient(timeout=4.0, follow_redirects=True) as catalog_client:
                cat_resp = await catalog_client.get(ERP_CATALOG_URL)
                if 200 <= cat_resp.status_code < 300:
                    cat_json = cat_resp.json()
                    raw_svcs = cat_json.get("services") if isinstance(cat_json, dict) else None
                    if isinstance(raw_svcs, list) and raw_svcs:
                        discovered = []
                        for item in sorted(raw_svcs, key=lambda s: int(s.get("order", 999)) if isinstance(s, dict) else 999):
                            if isinstance(item, dict):
                                sid = str(item.get("id") or "").strip().lower()
                                if ERP_SERVICE_ID_RE.match(sid) and sid not in discovered:
                                    discovered.append(sid)
                        if discovered:
                            services_order = discovered
        except Exception as exc:
            logger.debug("ERP catalog discovery fallback in _health: %s", exc)

        async def _probe(client: httpx.AsyncClient, svc: str) -> Dict[str, Any]:
            url = build_erp_upstream_url(svc, "health")
            try:
                resp = await client.get(url)
                ok = 200 <= resp.status_code < 300
                data = resp.json() if ok and "application/json" in (resp.headers.get("content-type") or "") else {}
                return {
                    "service": svc,
                    "ok": ok,
                    "statusCode": resp.status_code,
                    "version": data.get("version") if isinstance(data, dict) else None,
                    "detail": data if isinstance(data, dict) else None,
                }
            except Exception as exc:
                return {
                    "service": svc,
                    "ok": False,
                    "statusCode": 0,
                    "error": str(exc)[:180],
                }

        async with httpx.AsyncClient(timeout=4.0, follow_redirects=True) as client:
            results = await asyncio.gather(*[_probe(client, s) for s in services_order])

        online_count = sum(1 for r in results if r["ok"])
        return {
            "erpBaseUrl": ERP_BASE_URL,
            "onlineCount": online_count,
            "totalCount": len(results),
            "services": results,
        }

    @router.api_route(
        "/tasks-api/erp-proxy/{service}/{subpath:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    )
    async def erp_proxy_forward(
        service: str,
        subpath: str,
        request: Request,
        profile=Depends(get_current_admin_dep),
    ):
        actor = _resolve_actor(profile)
        if actor["taskRole"] != "admin":
            raise HTTPException(status_code=403, detail="ERP idarəetməsi yalnız Super Admin üçün əlçatandır")

        upstream_url = build_erp_upstream_url(service, subpath)
        fwd_headers: Dict[str, str] = {"Accept": request.headers.get("accept", "application/json")}
        erp_auth = request.headers.get("x-erp-authorization")
        if erp_auth:
            fwd_headers["Authorization"] = erp_auth
        ct = request.headers.get("content-type")
        if ct and request.method in ("POST", "PUT", "PATCH"):
            fwd_headers["Content-Type"] = ct

        body = await request.body() if request.method in ("POST", "PUT", "PATCH") else None
        params = list(request.query_params.multi_items())

        try:
            async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
                upstream_resp = await client.request(
                    method=request.method,
                    url=upstream_url,
                    params=params,
                    headers=fwd_headers,
                    content=body,
                )
        except httpx.TimeoutException as exc:
            raise HTTPException(
                status_code=504,
                detail=f"ERP serverinə ({ERP_BASE_URL}) qoşulma zamanı vaxt aşımı oldu.",
            ) from exc
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"ERP serverinə ({ERP_BASE_URL}) qoşulmaq mümkün olmadı: {str(exc)[:180]}",
            ) from exc

        resp_headers: Dict[str, str] = {}
        disp = upstream_resp.headers.get("content-disposition")
        if disp:
            resp_headers["Content-Disposition"] = disp

        return Response(
            content=upstream_resp.content,
            status_code=upstream_resp.status_code,
            media_type=upstream_resp.headers.get("content-type", "application/json"),
            headers=resp_headers,
        )

    return router
