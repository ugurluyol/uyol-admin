"""
Official Meta WhatsApp Business Cloud API Client.
- Uses ONLY official Meta Graph API (never unofficial Baileys / whatsapp-web.js).
- Secrets read exclusively from environment variables; never logged.
- Phone numbers masked in all logs (+994 ** *** ** 45).
- Verifies X-Hub-Signature-256 on every webhook POST.
- Enforces 24-hour customer service window (interactive/free-form when open; Meta Template when closed).
- Exponential backoff retries + delivery status tracking in whatsapp_messages.
- Media download with MIME/magic-byte & size validation.
"""

import asyncio
import hashlib
import hmac
import json
import logging
import os
import threading
import time
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
from psycopg2.extras import RealDictCursor

from .db import get_conn
from .tasks_schema import TASK_ATTACHMENTS_DIR
from .whatsapp_parser import mask_phone

logger = logging.getLogger("uyol-wa-client")

WA_API_VERSION = os.getenv("WA_API_VERSION", "v21.0")
MAX_ATTACHMENT_BYTES = int(os.getenv("TASK_ATTACHMENT_MAX_BYTES", str(15 * 1024 * 1024)))  # 15 MB

ALLOWED_MIME_TYPES: Dict[str, Tuple[str, ...]] = {
    "image/jpeg": (".jpg", ".jpeg"),
    "image/png": (".png",),
    "image/webp": (".webp",),
    "image/gif": (".gif",),
    "application/pdf": (".pdf",),
    "audio/ogg": (".ogg", ".oga"),
    "audio/mpeg": (".mp3",),
    "audio/mp4": (".m4a",),
    "audio/amr": (".amr",),
    "video/mp4": (".mp4",),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": (".docx",),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": (".xlsx",),
    "text/plain": (".txt",),
    "text/csv": (".csv",),
}

# Magic byte signatures for core binary types to prevent spoofed executables
DANGEROUS_PREFIXES = (
    b"MZ",          # Windows PE/EXE
    b"\x7fELF",     # Linux ELF
    b"#!",          # Shell script
    b"<?php",       # PHP
    b"<script",     # Inline script
)


def get_wa_config() -> Dict[str, Any]:
    access_token = os.getenv("WA_ACCESS_TOKEN", "").strip()
    app_secret = os.getenv("WA_APP_SECRET", "").strip()
    verify_token = os.getenv("WA_VERIFY_TOKEN", "").strip()
    phone_number_id = os.getenv("WA_PHONE_NUMBER_ID", "").strip()
    waba_id = os.getenv("WA_WABA_ID", "").strip()
    configured = bool(access_token and phone_number_id)
    return {
        "access_token": access_token,
        "app_secret": app_secret,
        "verify_token": verify_token,
        "phone_number_id": phone_number_id,
        "waba_id": waba_id,
        "api_version": WA_API_VERSION,
        "configured": configured,
        "webhook_secret_configured": bool(app_secret and verify_token),
    }


def verify_webhook_signature(raw_body: bytes, signature_header: Optional[str], app_secret: Optional[str] = None) -> bool:
    """
    Verifies Meta's X-Hub-Signature-256 header using HMAC-SHA256 in constant time.
    """
    secret = app_secret if app_secret is not None else os.getenv("WA_APP_SECRET", "").strip()
    if not secret or not signature_header:
        return False
    if not signature_header.startswith("sha256="):
        return False
    expected = "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header.strip())


def validate_attachment_bytes(file_name: str, mime_type: str, content: bytes) -> Tuple[bool, str]:
    """Validates attachment size, MIME type, and basic magic-byte safety."""
    if not content:
        return False, "Fayl boşdur"
    if len(content) > MAX_ATTACHMENT_BYTES:
        return False, f"Fayl ölçüsü maksimum {MAX_ATTACHMENT_BYTES // (1024 * 1024)} MB ola bilər"

    base_mime = (mime_type or "").split(";")[0].strip().lower()
    if base_mime not in ALLOWED_MIME_TYPES:
        return False, f"İcazə verilməyən fayl növü: {base_mime or 'naməlum'}"

    head = content[:32].lstrip()
    for bad in DANGEROUS_PREFIXES:
        if head.startswith(bad) or head.lower().startswith(bad.lower()):
            return False, "Təhlükəsizlik yoxlamasından keçmədi: icra olunan fayl bloklandı"

    if base_mime == "application/pdf" and not content[:5].startswith(b"%PDF-"):
        return False, "Etibarsız PDF faylı"
    if base_mime == "image/png" and not content[:8].startswith(b"\x89PNG\r\n\x1a\n"):
        return False, "Etibarsız PNG şəkli"
    if base_mime == "image/jpeg" and not content[:2].startswith(b"\xff\xd8"):
        return False, "Etibarsız JPEG şəkli"

    return True, "OK"


def save_attachment_file(task_id: int, file_name: str, content: bytes) -> str:
    """Saves validated file to persistent /data/task_attachments/<task_id>/<uuid>_<safe_name>."""
    safe_base = "".join(c if (c.isalnum() or c in "._-") else "_" for c in (file_name or "file"))[:120]
    target_dir = TASK_ATTACHMENTS_DIR / str(task_id)
    target_dir.mkdir(parents=True, exist_ok=True)
    unique_name = f"{uuid.uuid4().hex[:12]}_{safe_base}"
    full_path = target_dir / unique_name
    full_path.write_bytes(content)
    return str(full_path)


class PhoneRateLimiter:
    """Per-phone sliding window spam protection."""

    def __init__(self, max_messages: int = 25, window_seconds: int = 60):
        self.max_messages = max_messages
        self.window = window_seconds
        self._hits: Dict[str, List[float]] = defaultdict(list)
        self._lock = threading.Lock()

    def allow(self, phone_key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window
        with self._lock:
            arr = [t for t in self._hits[phone_key] if t > cutoff]
            if len(arr) >= self.max_messages:
                self._hits[phone_key] = arr
                return False
            arr.append(now)
            self._hits[phone_key] = arr
            if len(self._hits) > 2000:
                self._hits.clear()
            return True


wa_inbound_limiter = PhoneRateLimiter(max_messages=25, window_seconds=60)


def is_24h_window_open(last_inbound_at: Optional[datetime], now_utc: Optional[datetime] = None) -> bool:
    """
    Meta WhatsApp Business rule:
    Free-form / interactive messages are ONLY allowed within 24 hours of the user's last inbound message.
    Outside this window, approved Template messages MUST be used.
    """
    if not last_inbound_at:
        return False
    now = now_utc or datetime.now(timezone.utc)
    if last_inbound_at.tzinfo is None:
        last_inbound_at = last_inbound_at.replace(tzinfo=timezone.utc)
    return (now - last_inbound_at) < timedelta(hours=24)


def get_template_status(template_name: str) -> str:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT status FROM whatsapp_templates WHERE name = %s", (template_name,))
            row = cur.fetchone()
            return row[0] if row else "PENDING_META"


def record_wa_message(
    direction: str,
    message_type: str,
    status: str,
    phone_e164: Optional[str],
    payload: Dict[str, Any],
    wa_message_id: Optional[str] = None,
    task_id: Optional[int] = None,
    employee_id: Optional[int] = None,
    error_message: Optional[str] = None,
    is_unrecognized: bool = False,
    retries: int = 0,
) -> Optional[int]:
    """Logs inbound/outbound WhatsApp message with masked phone & idempotent wa_message_id."""
    masked = mask_phone(phone_e164)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO whatsapp_messages (
                    direction, wa_message_id, message_type, status, phone_masked,
                    payload, task_id, employee_id, error_message, is_unrecognized, retries
                ) VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, %s)
                ON CONFLICT (wa_message_id) DO NOTHING
                RETURNING id
                """,
                (
                    direction,
                    wa_message_id,
                    message_type,
                    status,
                    masked,
                    json.dumps(payload, ensure_ascii=False),
                    task_id,
                    employee_id,
                    error_message,
                    is_unrecognized,
                    retries,
                ),
            )
            row = cur.fetchone()
            return int(row[0]) if row else None


def update_wa_message_status(wa_message_id: str, new_status: str, error_message: Optional[str] = None) -> None:
    if not wa_message_id:
        return
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE whatsapp_messages
                SET status = %s,
                    error_message = COALESCE(%s, error_message),
                    updated_at = NOW()
                WHERE wa_message_id = %s
                """,
                (new_status, error_message, wa_message_id),
            )


async def send_wa_payload(
    to_phone_e164: str,
    payload: Dict[str, Any],
    *,
    message_type: str = "text",
    task_id: Optional[int] = None,
    employee_id: Optional[int] = None,
    max_retries: int = 3,
) -> Dict[str, Any]:
    """
    Sends a payload to Meta WhatsApp Business Cloud API with exponential backoff retry.
    Records delivery attempt & outcome in whatsapp_messages.
    """
    cfg = get_wa_config()
    wa_to = to_phone_e164.lstrip("+")
    full_body = {"messaging_product": "whatsapp", "recipient_type": "individual", "to": wa_to, **payload}

    if not cfg["configured"]:
        err = "Meta WhatsApp API açarları (WA_ACCESS_TOKEN / WA_PHONE_NUMBER_ID) konfiqurasiya edilməyib"
        record_wa_message(
            direction="outbound",
            message_type=message_type,
            status="failed",
            phone_e164=to_phone_e164,
            payload=payload,
            task_id=task_id,
            employee_id=employee_id,
            error_message=err,
        )
        return {"ok": False, "error": err, "waMessageId": None}

    url = f"https://graph.facebook.com/{cfg['api_version']}/{cfg['phone_number_id']}/messages"
    headers = {
        "Authorization": f"Bearer {cfg['access_token']}",
        "Content-Type": "application/json",
    }

    last_error = ""
    retries_used = 0
    for attempt in range(max_retries):
        retries_used = attempt
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, headers=headers, json=full_body)
            if 200 <= resp.status_code < 300:
                data = resp.json()
                wa_id = (data.get("messages") or [{}])[0].get("id")
                record_wa_message(
                    direction="outbound",
                    message_type=message_type,
                    status="sent",
                    phone_e164=to_phone_e164,
                    payload=payload,
                    wa_message_id=wa_id,
                    task_id=task_id,
                    employee_id=employee_id,
                    retries=retries_used,
                )
                return {"ok": True, "waMessageId": wa_id, "error": None}

            last_error = f"HTTP {resp.status_code}: {resp.text[:300]}"
            # Do not retry 4xx permanent errors (except 429 rate limit)
            if 400 <= resp.status_code < 500 and resp.status_code != 429:
                break
        except Exception as exc:
            last_error = str(exc)[:300]

        await asyncio.sleep(min(9, 3 ** attempt))

    logger.warning("WA send failed to %s after %d attempts: %s", mask_phone(to_phone_e164), retries_used + 1, last_error)
    record_wa_message(
        direction="outbound",
        message_type=message_type,
        status="failed",
        phone_e164=to_phone_e164,
        payload=payload,
        task_id=task_id,
        employee_id=employee_id,
        error_message=last_error,
        retries=retries_used,
    )
    return {"ok": False, "error": last_error, "waMessageId": None}


async def send_text_message(
    to_phone_e164: str,
    text: str,
    *,
    task_id: Optional[int] = None,
    employee_id: Optional[int] = None,
) -> Dict[str, Any]:
    return await send_wa_payload(
        to_phone_e164,
        {"type": "text", "text": {"preview_url": False, "body": text[:4096]}},
        message_type="text",
        task_id=task_id,
        employee_id=employee_id,
    )


async def send_buttons_message(
    to_phone_e164: str,
    body_text: str,
    buttons: List[Tuple[str, str]],
    *,
    header: Optional[str] = None,
    footer: Optional[str] = None,
    task_id: Optional[int] = None,
    employee_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Sends Meta interactive reply-buttons message (max 3 buttons per Meta spec)."""
    interactive: Dict[str, Any] = {
        "type": "button",
        "body": {"text": body_text[:1024]},
        "action": {
            "buttons": [
                {"type": "reply", "reply": {"id": bid[:256], "title": btitle[:20]}}
                for bid, btitle in buttons[:3]
            ]
        },
    }
    if header:
        interactive["header"] = {"type": "text", "text": header[:60]}
    if footer:
        interactive["footer"] = {"text": footer[:60]}
    return await send_wa_payload(
        to_phone_e164,
        {"type": "interactive", "interactive": interactive},
        message_type="interactive_button",
        task_id=task_id,
        employee_id=employee_id,
    )


async def send_list_message(
    to_phone_e164: str,
    body_text: str,
    button_label: str,
    sections: List[Dict[str, Any]],
    *,
    header: Optional[str] = None,
    footer: Optional[str] = None,
    task_id: Optional[int] = None,
    employee_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Sends Meta interactive list message (up to 10 rows total)."""
    interactive: Dict[str, Any] = {
        "type": "list",
        "body": {"text": body_text[:1024]},
        "action": {"button": button_label[:20], "sections": sections},
    }
    if header:
        interactive["header"] = {"type": "text", "text": header[:60]}
    if footer:
        interactive["footer"] = {"text": footer[:60]}
    return await send_wa_payload(
        to_phone_e164,
        {"type": "interactive", "interactive": interactive},
        message_type="interactive_list",
        task_id=task_id,
        employee_id=employee_id,
    )


async def send_template_message(
    to_phone_e164: str,
    template_name: str,
    body_params: List[str],
    *,
    language: str = "az",
    task_id: Optional[int] = None,
    employee_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Sends an approved Meta WhatsApp Template message (required outside 24h window)."""
    components = []
    if body_params:
        components.append({
            "type": "body",
            "parameters": [{"type": "text", "text": str(p)[:1000]} for p in body_params],
        })
    payload = {
        "type": "template",
        "template": {
            "name": template_name,
            "language": {"code": language},
            "components": components,
        },
    }
    return await send_wa_payload(
        to_phone_e164,
        payload,
        message_type="template",
        task_id=task_id,
        employee_id=employee_id,
    )


async def send_smart_notification(
    employee_id: int,
    phone_e164: str,
    last_inbound_at: Optional[datetime],
    *,
    freeform_text: str,
    freeform_buttons: Optional[List[Tuple[str, str]]] = None,
    template_name: str,
    template_params: List[str],
    task_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Automatically enforces Meta's 24-hour customer service window:
    - Window OPEN (<24h since last inbound): sends rich interactive/free-form message.
    - Window CLOSED (>=24h): sends Meta Template ONLY if approved; otherwise logs pending_template.
    """
    if is_24h_window_open(last_inbound_at):
        if freeform_buttons:
            return await send_buttons_message(
                phone_e164,
                freeform_text,
                freeform_buttons,
                task_id=task_id,
                employee_id=employee_id,
            )
        return await send_text_message(
            phone_e164,
            freeform_text,
            task_id=task_id,
            employee_id=employee_id,
        )

    tpl_status = get_template_status(template_name)
    if tpl_status != "APPROVED":
        msg = f"24 saat pəncərəsi bağlıdır və '{template_name}' şablonu hələ Meta tərəfindən təsdiqlənməyib ({tpl_status})"
        record_wa_message(
            direction="outbound",
            message_type="template",
            status="failed",
            phone_e164=phone_e164,
            payload={"template": template_name, "params": template_params},
            task_id=task_id,
            employee_id=employee_id,
            error_message=msg,
        )
        return {"ok": False, "error": msg, "waMessageId": None}

    return await send_template_message(
        phone_e164,
        template_name,
        template_params,
        task_id=task_id,
        employee_id=employee_id,
    )


async def download_wa_media(media_id: str) -> Tuple[Optional[bytes], Optional[str], Optional[str]]:
    """Downloads a media object from Meta Graph API by media_id. Returns (bytes, mime_type, error)."""
    cfg = get_wa_config()
    if not cfg["configured"]:
        return None, None, "WhatsApp API açarları konfiqurasiya edilməyib"
    headers = {"Authorization": f"Bearer {cfg['access_token']}"}
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            meta_resp = await client.get(
                f"https://graph.facebook.com/{cfg['api_version']}/{media_id}",
                headers=headers,
            )
            if meta_resp.status_code != 200:
                return None, None, f"Medya məlumatı alınmadı (HTTP {meta_resp.status_code})"
            meta = meta_resp.json()
            dl_url = meta.get("url")
            mime = meta.get("mime_type", "application/octet-stream")
            file_size = int(meta.get("file_size") or 0)
            if file_size > MAX_ATTACHMENT_BYTES:
                return None, mime, f"Fayl ölçüsü maksimum {MAX_ATTACHMENT_BYTES // (1024 * 1024)} MB ola bilər"
            file_resp = await client.get(dl_url, headers=headers)
            if file_resp.status_code != 200:
                return None, mime, f"Fayl endirilmədi (HTTP {file_resp.status_code})"
            return file_resp.content, mime, None
    except Exception as exc:
        logger.warning("Failed downloading WA media %s: %s", media_id, exc)
        return None, None, str(exc)
