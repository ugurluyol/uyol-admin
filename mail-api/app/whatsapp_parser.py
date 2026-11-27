"""
UYOL WhatsApp Bot — Azerbaijani Command Parser, Date/Time Parser,
Phone E.164 Normalizer/Masker, Optional LLM NLU Module & Voice STT Helper.

Design guarantees:
- Diacritic- and case-tolerant for Azerbaijani ("ə/e", "ı/i", "ö/o", "ü/u", "ğ/g", "ş/s", "ç/c").
- Pure functions for fast, deterministic unit testing.
- Optional LLM NLU ALWAYS returns a draft structure requiring explicit user confirmation;
  it NEVER executes writes directly.
"""

import json
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

import httpx

logger = logging.getLogger("uyol-wa-parser")

BAKU_TZ = ZoneInfo(os.getenv("ANALYTICS_TIMEZONE", "Asia/Baku"))

AZ_TRANSLATION = str.maketrans({
    "ə": "e", "Ə": "e",
    "ı": "i", "İ": "i", "I": "i",
    "ö": "o", "Ö": "o",
    "ü": "u", "Ü": "u",
    "ğ": "g", "Ğ": "g",
    "ş": "s", "Ş": "s",
    "ç": "c", "Ç": "c",
})

STATUS_ALIASES: Dict[str, str] = {
    "yeni": "new",
    "new": "new",
    "gozleyir": "waiting",
    "gozle": "waiting",
    "waiting": "waiting",
    "icradadir": "in_progress",
    "icrada": "in_progress",
    "icra": "in_progress",
    "basla": "in_progress",
    "in_progress": "in_progress",
    "yoxlamadadir": "in_review",
    "yoxlama": "in_review",
    "review": "in_review",
    "in_review": "in_review",
    "tamamlandi": "completed",
    "tamam": "completed",
    "bitdi": "completed",
    "done": "completed",
    "completed": "completed",
    "legv": "cancelled",
    "legv edildi": "cancelled",
    "cancel": "cancelled",
    "cancelled": "cancelled",
    "blok": "blocked",
    "blok olub": "blocked",
    "blocked": "blocked",
}

PRIORITY_ALIASES: Dict[str, str] = {
    "asagi": "low",
    "low": "low",
    "orta": "medium",
    "medium": "medium",
    "normal": "medium",
    "yuksek": "high",
    "high": "high",
    "tecili": "urgent",
    "urgent": "urgent",
    "kritik": "urgent",
}

STATUS_LABELS_AZ: Dict[str, str] = {
    "new": "Yeni",
    "waiting": "Gözləyir",
    "in_progress": "İcradadır",
    "in_review": "Yoxlamadadır",
    "completed": "Tamamlandı",
    "blocked": "Blok olub",
    "cancelled": "Ləğv edildi",
}

PRIORITY_LABELS_AZ: Dict[str, str] = {
    "low": "Aşağı",
    "medium": "Orta",
    "high": "Yüksək",
    "urgent": "Təcili",
}


def normalize_az(text: str) -> str:
    """Lowercases and folds Azerbaijani diacritics (ə->e, ı->i, ş->s, ç->c, ğ->g, ö->o, ü->u)."""
    if not text:
        return ""
    s = text.strip().translate(AZ_TRANSLATION).lower()
    s = re.sub(r"\s+", " ", s)
    return s


def normalize_phone_e164(raw: str) -> Optional[str]:
    """
    Normalizes Azerbaijan & international phone numbers to strict E.164 (+994XXXXXXXXX).
    Accepts: +994501234567, 994501234567, 0501234567, 50 123 45 67.
    """
    if not raw:
        return None
    digits = re.sub(r"\D", "", raw.strip())
    if not digits:
        return None
    if digits.startswith("00"):
        digits = digits[2:]
    if len(digits) == 10 and digits.startswith("0"):
        digits = "994" + digits[1:]
    elif len(digits) == 9 and digits[0] in ("5", "7", "9", "1", "6"):
        digits = "994" + digits
    if len(digits) < 10 or len(digits) > 15:
        return None
    return f"+{digits}"


def mask_phone(phone_e164: Optional[str]) -> str:
    """Masks phone number for safe logs: +994501234567 -> +994 ** *** ** 67."""
    if not phone_e164:
        return "***"
    clean = re.sub(r"[^\d+]", "", phone_e164)
    if len(clean) < 6:
        return "***"
    prefix = clean[:4] if clean.startswith("+") else f"+{clean[:3]}"
    suffix = clean[-2:]
    return f"{prefix} ** *** ** {suffix}"


def parse_az_deadline(raw: str, now_baku: Optional[datetime] = None) -> Optional[datetime]:
    """
    Parses Azerbaijani natural/formatted deadline expressions into timezone-aware UTC datetime.
    Supported examples:
      - 'bu gün', 'bugun', 'bu gun 18:00'
      - 'sabah', 'sabah 15:00'
      - 'birisigün', 'birisi gun 12:00'
      - 'bu həftə', 'bu hefte' (Friday 18:00)
      - 'gələn həftə', 'gelen hefte' (+7 days 18:00)
      - '25.12.2026', '25.12.2026 15:30', '2026-12-25 14:00', '25/12 10:00'
    """
    if not raw:
        return None
    now = now_baku or datetime.now(BAKU_TZ)
    if now.tzinfo is None:
        now = now.replace(tzinfo=BAKU_TZ)
    else:
        now = now.astimezone(BAKU_TZ)

    norm = normalize_az(raw)
    if norm in ("yox", "kec", "kecmek", "skip", "-"):
        return None

    # Extract optional HH:MM time
    time_match = re.search(r"\b(\d{1,2}):(\d{2})\b", norm)
    hour, minute = 18, 0
    if time_match:
        h, m = int(time_match.group(1)), int(time_match.group(2))
        if 0 <= h <= 23 and 0 <= m <= 59:
            hour, minute = h, m

    target_date = None
    if re.search(r"\b(bu gun|bugun|today)\b", norm):
        target_date = now.date()
    elif re.search(r"\b(sabah|sabaha|tomorrow)\b", norm):
        target_date = (now + timedelta(days=1)).date()
    elif re.search(r"\b(birisi gun|birisigun)\b", norm):
        target_date = (now + timedelta(days=2)).date()
    elif re.search(r"\b(bu hefte|hefte sonu|this week)\b", norm):
        days_until_fri = (4 - now.weekday()) % 7
        if days_until_fri == 0 and now.hour >= hour:
            days_until_fri = 7
        target_date = (now + timedelta(days=days_until_fri)).date()
    elif re.search(r"\b(gelen hefte|next week)\b", norm):
        target_date = (now + timedelta(days=7)).date()
    else:
        # YYYY-MM-DD
        m_iso = re.search(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", norm)
        # DD.MM.YYYY or DD/MM/YYYY
        m_dmy = re.search(r"\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b", norm)
        if m_iso:
            y, mo, d = int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))
            try:
                target_date = datetime(y, mo, d).date()
            except ValueError:
                return None
        elif m_dmy:
            d, mo = int(m_dmy.group(1)), int(m_dmy.group(2))
            y_raw = m_dmy.group(3)
            if y_raw:
                y = int(y_raw) + (2000 if len(y_raw) == 2 else 0)
            else:
                y = now.year
            try:
                target_date = datetime(y, mo, d).date()
            except ValueError:
                return None
        elif time_match:
            target_date = now.date()

    if not target_date:
        return None

    dt_local = datetime(
        target_date.year, target_date.month, target_date.day, hour, minute, tzinfo=BAKU_TZ
    )
    return dt_local.astimezone(timezone.utc)


def extract_task_code(text: str) -> Optional[str]:
    """Extracts normalized task code like T-0142 from text (accepts t-142, T142, T-0142)."""
    m = re.search(r"\b[tT]-?(\d{1,6})\b", text or "")
    if not m:
        return None
    num = int(m.group(1))
    return f"T-{num:04d}"


def parse_command(text: str) -> Dict[str, Any]:
    """
    Parses an incoming WhatsApp text message into a structured command dictionary.
    Handles Azerbaijani diacritics, typos, case insensitivity, and interactive payloads.
    """
    raw = (text or "").strip()
    norm = normalize_az(raw)

    if not raw:
        return {"intent": "unknown", "raw": raw}

    # 1. 6-digit OTP verification code
    if re.fullmatch(r"\d{6}", norm):
        return {"intent": "verify_otp", "code": norm}

    # 2. Menu / Help / Greeting
    if norm in ("menyu", "menu", "komek", "help", "salam", "start", "?", "0", "esas menyu"):
        return {"intent": "menu"}

    # 3. My tasks (with optional page number)
    m_my = re.fullmatch(r"(?:menim\s+)?tapsiriqlarim(?:\s+(\d+))?", norm)
    if m_my or norm in ("1", "tapsiriqlar", "my tasks", "siyahi"):
        page = int(m_my.group(1)) if (m_my and m_my.group(1)) else 1
        return {"intent": "my_tasks", "page": max(1, page)}

    # 4. Today / Overdue
    if norm in ("bu gun", "bugun", "today", "bu gunun tapsiriqlari"):
        return {"intent": "today"}
    if norm in ("gecikmis", "gecikmislerim", "vaxti kecmis", "overdue"):
        return {"intent": "overdue"}

    # 5. Manager/Admin team summary & all overdue
    if norm in ("komanda", "team", "komanda xulasesi", "emekdaslar"):
        return {"intent": "team_summary"}
    if norm in ("gecikmisler", "butun gecikmisler", "all overdue"):
        return {"intent": "all_overdue"}

    # 6. Search command
    m_search = re.match(r"^(?:axtaris|axtar|search)\s*:?\s*(.*)$", norm)
    if m_search:
        q_raw = re.sub(r"^(?:axtarış|axtaris|axtar|search)\s*:?\s*", "", raw, flags=re.I).strip()
        return {"intent": "search", "query": q_raw}

    # 7. Create new task: "yeni: Başlıq" or just "yeni" / "yeni tapsiriq"
    m_new = re.match(r"^(?:yeni(?:\s+tapsiriq)?|new)\s*:\s*(.+)$", raw, flags=re.I | re.S)
    if m_new:
        return {"intent": "new_task", "title": m_new.group(1).strip()}
    if norm in ("yeni", "yeni tapsiriq", "yarat", "new", "2"):
        return {"intent": "new_task", "title": None}

    # 8. Task-specific commands starting with T-XXXX
    m_task_prefix = re.match(r"^[tT]-?(\d{1,6})(?:\s+(.*))?$", raw, flags=re.S)
    if m_task_prefix:
        code = f"T-{int(m_task_prefix.group(1)):04d}"
        rest_raw = (m_task_prefix.group(2) or "").strip()
        rest_norm = normalize_az(rest_raw)

        if not rest_raw:
            return {"intent": "view_task", "code": code}

        # T-0142 tamam / bitdi / done
        if rest_norm in ("tamam", "tamamla", "tamamlandi", "bitdi", "done"):
            return {"intent": "change_status", "code": code, "status": "completed", "reason": None}

        # T-0142 icraya gotur / basla
        if rest_norm in ("icra", "icrada", "icradadir", "icraya gotur", "basla", "qebul et"):
            return {"intent": "change_status", "code": code, "status": "in_progress", "reason": None}

        # T-0142 blok: səbəb
        m_block = re.match(r"^(?:blok|blocked)\s*:?\s*(.*)$", rest_raw, flags=re.I | re.S)
        if m_block and rest_norm.startswith(("blok", "blocked")):
            reason = m_block.group(1).strip()
            return {"intent": "change_status", "code": code, "status": "blocked", "reason": reason}

        # T-0142 ləğv: səbəb
        if rest_norm.startswith(("legv", "cancel")):
            reason = re.sub(r"^(?:ləğv(?:\s+edildi)?|legv(?:\s+edildi)?|cancel(?:led)?)\s*:?\s*", "", rest_raw, flags=re.I).strip()
            return {"intent": "change_status", "code": code, "status": "cancelled", "reason": reason}

        # T-0142 status <status> [: reason]
        m_status = re.match(r"^status\s*:?\s*(.+)$", rest_norm)
        if m_status:
            st_part = m_status.group(1).strip()
            reason = None
            if ":" in st_part:
                st_key_raw, _ = st_part.split(":", 1)
                reason = rest_raw.split(":", 1)[1].strip()
            else:
                st_key_raw = st_part
            mapped = STATUS_ALIASES.get(st_key_raw.strip())
            if mapped:
                return {"intent": "change_status", "code": code, "status": mapped, "reason": reason}
            return {"intent": "invalid_status", "code": code, "rawStatus": st_key_raw}

        # T-0142 şərh: mətn
        if rest_norm.startswith(("serh", "comment", "qeyd")):
            comment_body = re.sub(r"^(?:şərh|serh|comment|qeyd)\s*:?\s*", "", rest_raw, flags=re.I).strip()
            return {"intent": "add_comment", "code": code, "body": comment_body}

        # T-0142 təyin et @ad
        if rest_norm.startswith(("teyin", "assign")):
            target = re.sub(r"^(?:təyin(?:\s+et)?|teyin(?:\s+et)?|assign)\s*:?\s*", "", rest_raw, flags=re.I).strip()
            target = target.lstrip("@").strip()
            return {"intent": "assign_task", "code": code, "targetName": target}

        # T-0142 deadline sabah 15:00
        if rest_norm.startswith(("deadline", "son tarix", "muddet", "tarix")):
            dl_raw = re.sub(r"^(?:deadline|son\s+tarix|müddət|muddet|tarix)\s*:?\s*", "", rest_raw, flags=re.I).strip()
            return {"intent": "change_deadline", "code": code, "deadlineRaw": dl_raw}

        # T-0142 prioritet yüksək
        if rest_norm.startswith(("prioritet", "priority")):
            pr_raw = re.sub(r"^(?:prioritet|priority)\s*:?\s*", "", rest_norm).strip()
            mapped_pr = PRIORITY_ALIASES.get(pr_raw)
            if mapped_pr:
                return {"intent": "change_priority", "code": code, "priority": mapped_pr}
            return {"intent": "invalid_priority", "code": code, "rawPriority": pr_raw}

        return {"intent": "unknown", "raw": raw, "code": code}

    # 9. Quick shortcut numbers for menu
    if norm == "3":
        return {"intent": "today"}
    if norm == "4":
        return {"intent": "search", "query": ""}
    if norm == "5":
        return {"intent": "menu"}

    return {"intent": "free_text", "raw": raw}


def match_employees_by_name(query: str, team: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Fuzzy diacritic-insensitive matching of employee names/emails for '@ad' assignment."""
    q = normalize_az(query.lstrip("@"))
    if not q:
        return []
    exact = []
    partial = []
    for member in team:
        full_n = normalize_az(member.get("fullName", ""))
        first_n = normalize_az(member.get("firstName", ""))
        email_prefix = normalize_az((member.get("email") or "").split("@")[0])
        if q in (full_n, first_n, email_prefix):
            exact.append(member)
        elif q in full_n or q in email_prefix:
            partial.append(member)
    return exact if exact else partial


# ---------------------------------------------------------------------------
# Optional LLM Natural Language Understanding (NLU) Module
# ---------------------------------------------------------------------------

NLU_SYSTEM_PROMPT = """Sən UYOL komandasının tapşırıq idarəetmə köməkçisisən.
İstifadəçinin Azərbaycan dilində yazdığı sərbəst mesajdan tapşırıq məlumatlarını çıxarıb YALNIZ aşağıdakı JSON formatında cavab ver.
Heç bir əlavə izahat yazma. Əgər mesaj tapşırıq yaratmaq niyyətində deyilsə, "is_task": false qaytar.

JSON sxemi:
{
  "is_task": boolean,
  "title": string (maksimum 120 simvol, qısa və aydın başlıq),
  "description": string (əlavə detallar və ya boş string),
  "assignee_name": string | null (mətndə adı çəkilən əməkdaş),
  "priority": "low" | "medium" | "high" | "urgent",
  "deadline_iso": string | null (ISO 8601 Asia/Baku, məs: "2026-11-28T18:00:00+04:00"),
  "category": "Tətbiq" | "Landing" | "Sürücü dəstəyi" | "Marketinq" | "Hüquqi" | "Əməliyyat" | null,
  "confidence": number (0.0 - 1.0)
}
"""

NLU_JSON_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "required": ["is_task", "title", "priority", "confidence"],
    "properties": {
        "is_task": {"type": "boolean"},
        "title": {"type": "string", "maxLength": 160},
        "description": {"type": "string"},
        "assignee_name": {"type": ["string", "null"]},
        "priority": {"type": "string", "enum": ["low", "medium", "high", "urgent"]},
        "deadline_iso": {"type": ["string", "null"]},
        "category": {"type": ["string", "null"]},
        "confidence": {"type": "number", "minimum": 0.0, "maximum": 1.0},
    },
}


async def parse_natural_language_task(
    text: str,
    team_names: List[str],
    now_baku: Optional[datetime] = None,
) -> Optional[Dict[str, Any]]:
    """
    Calls configured LLM (Gemini or OpenAI) to extract a structured task preview.
    IMPORTANT: Caller MUST ALWAYS display a confirmation card before creating any task.
    Returns None on error, disabled config, or low confidence (<0.55) so bot falls back to menu.
    """
    now = (now_baku or datetime.now(BAKU_TZ)).astimezone(BAKU_TZ)
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    user_prompt = (
        f"Hazırkı tarix/saat (Asia/Baku): {now.isoformat()}\n"
        f"Komanda üzvləri: {', '.join(team_names)}\n"
        f"Mesaj: {text}"
    )

    raw_json_text: Optional[str] = None
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            if gemini_key:
                model = os.getenv("WA_NLU_GEMINI_MODEL", "gemini-2.5-flash")
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                    params={"key": gemini_key},
                    json={
                        "system_instruction": {"parts": [{"text": NLU_SYSTEM_PROMPT}]},
                        "contents": [{"parts": [{"text": user_prompt}]}],
                        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    raw_json_text = (
                        data.get("candidates", [{}])[0]
                        .get("content", {})
                        .get("parts", [{}])[0]
                        .get("text")
                    )
            elif openai_key:
                model = os.getenv("WA_NLU_OPENAI_MODEL", "gpt-4o-mini")
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    json={
                        "model": model,
                        "temperature": 0.1,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": NLU_SYSTEM_PROMPT},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                if resp.status_code == 200:
                    raw_json_text = resp.json()["choices"][0]["message"]["content"]
    except Exception as exc:
        logger.warning("NLU call failed (falling back to menu): %s", exc)
        return None

    if not raw_json_text:
        return None

    try:
        parsed = json.loads(raw_json_text)
        if not parsed.get("is_task") or float(parsed.get("confidence", 0)) < 0.55:
            return None
        title = str(parsed.get("title") or "").strip()[:160]
        if len(title) < 3:
            return None
        priority = parsed.get("priority") if parsed.get("priority") in PRIORITY_LABELS_AZ else "medium"
        return {
            "title": title,
            "description": str(parsed.get("description") or "").strip()[:2000],
            "assignee_name": parsed.get("assignee_name"),
            "priority": priority,
            "deadline_iso": parsed.get("deadline_iso"),
            "category": parsed.get("category"),
            "confidence": float(parsed.get("confidence", 0.7)),
        }
    except Exception as exc:
        logger.warning("NLU JSON parse error: %s", exc)
        return None


async def transcribe_audio_bytes(audio_bytes: bytes, mime_type: str = "audio/ogg") -> Optional[str]:
    """
    Optional Speech-to-Text for WhatsApp voice notes (OpenAI Whisper or Gemini Audio).
    Always returns plain text so the bot asks the user to confirm before creating a task or comment.
    """
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    ext = "ogg" if "ogg" in mime_type else ("mp3" if "mpeg" in mime_type else "m4a")
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            if openai_key:
                resp = await client.post(
                    "https://api.openai.com/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    data={"model": "whisper-1", "language": "az"},
                    files={"file": (f"voice.{ext}", audio_bytes, mime_type)},
                )
                if resp.status_code == 200:
                    return (resp.json().get("text") or "").strip() or None
            elif gemini_key:
                import base64

                b64 = base64.b64encode(audio_bytes).decode("ascii")
                model = os.getenv("WA_NLU_GEMINI_MODEL", "gemini-2.5-flash")
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                    params={"key": gemini_key},
                    json={
                        "contents": [
                            {
                                "parts": [
                                    {"text": "Bu səs mesajını dəqiq şəkildə Azərbaycan dilində mətnə çevir. Yalnız transkripsiyanı yaz."},
                                    {"inline_data": {"mime_type": mime_type, "data": b64}},
                                ]
                            }
                        ]
                    },
                )
                if resp.status_code == 200:
                    return (
                        resp.json()
                        .get("candidates", [{}])[0]
                        .get("content", {})
                        .get("parts", [{}])[0]
                        .get("text", "")
                        .strip()
                        or None
                    )
    except Exception as exc:
        logger.warning("Audio transcription failed: %s", exc)
    return None
