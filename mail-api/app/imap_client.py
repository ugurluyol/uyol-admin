import base64
import email
import email.policy
import html as html_lib
import imaplib
import re
import smtplib
import ssl
import time
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import formatdate, getaddresses, make_msgid, parsedate_to_datetime
from typing import Any, Dict, List, Optional, Tuple

from .config import (
    IMAP_HOST,
    IMAP_PORT,
    IMAP_SSL_VERIFY,
    MAIL_DOMAIN,
    SMTP_HOST,
    SMTP_PORT,
    SMTP_SSL_VERIFY,
)

FOLDER_LINE_RE = re.compile(r'^\((?P<flags>[^)]*)\)\s+"(?P<delim>[^"]*)"\s+(?P<name>.+)$')
FLAGS_RE = re.compile(rb"FLAGS\s+\(([^)]*)\)")
UID_RE = re.compile(rb"UID\s+(\d+)")
SIZE_RE = re.compile(rb"RFC822\.SIZE\s+(\d+)")
TAG_STRIP_RE = re.compile(r"<(script|style)[^>]*>.*?</\1>|<[^>]+>", re.IGNORECASE | re.DOTALL)
WHITESPACE_RE = re.compile(r"\s+")


def _make_ssl_context(verify: bool) -> ssl.SSLContext:
    if verify:
        return ssl.create_default_context()
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    return ctx


def _quote_folder(folder: str) -> str:
    clean = folder.strip()
    if clean.startswith('"') and clean.endswith('"'):
        return clean
    escaped = clean.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def _unquote_folder(raw: str) -> str:
    s = raw.strip()
    if s.startswith('"') and s.endswith('"'):
        s = s[1:-1].replace('\\"', '"').replace("\\\\", "\\")
    return s


def _classify_folder(name: str, flags_str: str) -> Tuple[str, str, int]:
    """Return (folder_type, display_name_az, sort_order)."""
    fl = flags_str.lower()
    nl = name.lower()
    if nl == "inbox":
        return ("inbox", "Gələnlər", 0)
    if "\\sent" in fl or nl in ("sent", "sent items", "sent messages", "inbox.sent"):
        return ("sent", "Göndərilənlər", 1)
    if "\\drafts" in fl or nl in ("drafts", "draft", "inbox.drafts"):
        return ("drafts", "Qaralamalar", 2)
    if "\\archive" in fl or nl in ("archive", "inbox.archive"):
        return ("archive", "Arxiv", 3)
    if "\\junk" in fl or nl in ("junk", "spam", "inbox.junk", "inbox.spam"):
        return ("spam", "Spam", 4)
    if "\\trash" in fl or nl in ("trash", "deleted", "deleted items", "inbox.trash"):
        return ("trash", "Zibil qutusu", 5)
    return ("custom", name, 10)


def _decode_str(val: Any) -> str:
    if val is None:
        return ""
    return str(val).strip()


def _parse_addr_list(header_val: Any) -> List[Dict[str, str]]:
    raw = _decode_str(header_val)
    if not raw:
        return []
    result = []
    for name, addr in getaddresses([raw]):
        addr = addr.strip()
        name = name.strip()
        if addr or name:
            result.append({"name": name or addr.split("@")[0], "email": addr})
    return result


def _parse_date_iso(date_val: Any) -> str:
    raw = _decode_str(date_val)
    if not raw:
        return datetime.now(timezone.utc).isoformat()
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        return datetime.now(timezone.utc).isoformat()


def _html_to_snippet(text: str, max_len: int = 160) -> str:
    if not text:
        return ""
    stripped = TAG_STRIP_RE.sub(" ", text)
    unescaped = html_lib.unescape(stripped)
    collapsed = WHITESPACE_RE.sub(" ", unescaped).strip()
    if len(collapsed) > max_len:
        return collapsed[: max_len - 1].rstrip() + "…"
    return collapsed


def _extract_snippet_from_bytes(raw_part: bytes) -> str:
    if not raw_part:
        return ""
    try:
        text = raw_part.decode("utf-8", errors="replace")
    except Exception:
        return ""
    # Skip MIME boundary/header noise if present
    if text.lstrip().startswith("--"):
        lines = text.splitlines()
        cleaned = [
            ln
            for ln in lines
            if not ln.startswith("--") and not ln.lower().startswith(("content-", "mime-"))
        ]
        text = "\n".join(cleaned).strip()

    # Decode base64-encoded part preview (common for UTF-8 / Azerbaijani emails)
    compact = re.sub(r"\s+", "", text)
    if len(compact) >= 24 and re.fullmatch(r"[A-Za-z0-9+/=]+", compact[:120]):
        try:
            sample = compact[: (len(compact) // 4) * 4]
            decoded = base64.b64decode(sample, validate=False).decode("utf-8", errors="ignore")
            if decoded and sum(ch.isprintable() or ch.isspace() for ch in decoded) / max(len(decoded), 1) > 0.85:
                text = decoded
        except Exception:
            pass
    elif "=20" in text or "=C" in text or "=D" in text or "=\r\n" in text or "=\n" in text:
        try:
            import quopri
            decoded = quopri.decodestring(text.encode("utf-8", errors="ignore")).decode("utf-8", errors="ignore")
            if decoded:
                text = decoded
        except Exception:
            pass

    return _html_to_snippet(text, 160)


class MailClient:
    def __init__(self, email_addr: str, password: str):
        self.email_addr = email_addr
        self.password = password
        self.imap: Optional[imaplib.IMAP4_SSL] = None

    def __enter__(self) -> "MailClient":
        ctx = _make_ssl_context(IMAP_SSL_VERIFY)
        self.imap = imaplib.IMAP4_SSL(IMAP_HOST, IMAP_PORT, ssl_context=ctx, timeout=20)
        self.imap.login(self.email_addr, self.password)
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if self.imap:
            try:
                self.imap.logout()
            except Exception:
                pass
            self.imap = None

    def _select(self, folder: str, readonly: bool = True) -> int:
        assert self.imap is not None
        status, data = self.imap.select(_quote_folder(folder), readonly=readonly)
        if status != "OK":
            raise ValueError(f"Qovluq açılmadı: {folder}")
        try:
            return int(data[0].decode("utf-8"))
        except Exception:
            return 0

    def ensure_standard_folders(self) -> List[Dict[str, Any]]:
        assert self.imap is not None
        folders = self._raw_list_folders()
        existing_types = {f["type"] for f in folders}
        defaults = [
            ("sent", "Sent"),
            ("drafts", "Drafts"),
            ("spam", "Junk"),
            ("trash", "Trash"),
            ("archive", "Archive"),
        ]
        created_any = False
        for ftype, fname in defaults:
            if ftype not in existing_types:
                try:
                    self.imap.create(_quote_folder(fname))
                    self.imap.subscribe(_quote_folder(fname))
                    created_any = True
                except Exception:
                    pass
        if created_any:
            folders = self._raw_list_folders()
        return folders

    def _raw_list_folders(self) -> List[Dict[str, Any]]:
        assert self.imap is not None
        status, data = self.imap.list()
        if status != "OK" or not data:
            return []
        folders: List[Dict[str, Any]] = []
        seen_names = set()
        for item in data:
            if not isinstance(item, bytes):
                continue
            line = item.decode("utf-8", errors="replace")
            m = FOLDER_LINE_RE.match(line)
            if not m:
                continue
            flags_str = m.group("flags")
            if "\\noselect" in flags_str.lower():
                continue
            name = _unquote_folder(m.group("name"))
            if name in seen_names:
                continue
            seen_names.add(name)
            ftype, display, order = _classify_folder(name, flags_str)
            folders.append(
                {
                    "name": name,
                    "displayName": display,
                    "type": ftype,
                    "order": order,
                    "total": 0,
                    "unread": 0,
                }
            )
        folders.sort(key=lambda x: (x["order"], x["name"].lower()))
        return folders

    def list_folders(self) -> List[Dict[str, Any]]:
        assert self.imap is not None
        folders = self.ensure_standard_folders()
        for f in folders:
            try:
                st, sdata = self.imap.status(_quote_folder(f["name"]), "(MESSAGES UNSEEN)")
                if st == "OK" and sdata and sdata[0]:
                    raw = sdata[0].decode("utf-8", errors="replace")
                    m_tot = re.search(r"MESSAGES\s+(\d+)", raw)
                    m_unr = re.search(r"UNSEEN\s+(\d+)", raw)
                    f["total"] = int(m_tot.group(1)) if m_tot else 0
                    f["unread"] = int(m_unr.group(1)) if m_unr else 0
            except Exception:
                pass
        return folders

    def find_folder_by_type(self, target_type: str) -> Optional[str]:
        folders = self.ensure_standard_folders()
        for f in folders:
            if f["type"] == target_type:
                return f["name"]
        return None

    def list_messages(
        self,
        folder: str = "INBOX",
        page: int = 1,
        page_size: int = 25,
        search: str = "",
        filter_mode: str = "all",
    ) -> Dict[str, Any]:
        assert self.imap is not None
        self._select(folder, readonly=True)

        criteria_parts: List[str] = []
        if filter_mode == "unread":
            criteria_parts.append("UNSEEN")
        elif filter_mode == "starred":
            criteria_parts.append("FLAGGED")

        search_clean = (search or "").strip()
        uids: List[str] = []
        client_side_filter = False

        if search_clean:
            # Try IMAP server-side UTF-8 search first; fall back to ASCII/client-side if needed
            safe_q = search_clean.replace('"', "").replace("\\", "")
            try:
                is_ascii = all(ord(ch) < 128 for ch in safe_q)
                if is_ascii:
                    search_expr = f'(OR (OR SUBJECT "{safe_q}" FROM "{safe_q}") (OR TO "{safe_q}" TEXT "{safe_q}"))'
                    full_crit = " ".join(criteria_parts + [search_expr])
                    st, sdata = self.imap.uid("search", None, full_crit)
                else:
                    # UTF-8 search in Dovecot
                    st, sdata = self.imap.uid("search", "CHARSET", "UTF-8", "TEXT", safe_q.encode("utf-8"))
                if st == "OK" and sdata and sdata[0]:
                    uids = sdata[0].decode("utf-8").split()
                elif st != "OK":
                    client_side_filter = True
            except Exception:
                client_side_filter = True
        else:
            crit = " ".join(criteria_parts) if criteria_parts else "ALL"
            st, sdata = self.imap.uid("search", None, crit)
            if st == "OK" and sdata and sdata[0]:
                uids = sdata[0].decode("utf-8").split()

        if client_side_filter:
            crit = " ".join(criteria_parts) if criteria_parts else "ALL"
            st, sdata = self.imap.uid("search", None, crit)
            if st == "OK" and sdata and sdata[0]:
                uids = sdata[0].decode("utf-8").split()

        # Newest first (highest UIDs first)
        uids = sorted(uids, key=lambda u: int(u), reverse=True)

        if client_side_filter and search_clean:
            # Limit client-side scan to most recent 200 messages for speed
            scan_uids = uids[:200]
            scanned = self._fetch_message_summaries(scan_uids)
            q_low = search_clean.lower()
            filtered = [
                m
                for m in scanned
                if q_low in (m["subject"] or "").lower()
                or q_low in (m["from"]["email"] or "").lower()
                or q_low in (m["from"]["name"] or "").lower()
                or q_low in (m["snippet"] or "").lower()
            ]
            total = len(filtered)
            start = max(0, (page - 1) * page_size)
            items = filtered[start : start + page_size]
            return {
                "folder": folder,
                "page": page,
                "pageSize": page_size,
                "total": total,
                "totalPages": max(1, (total + page_size - 1) // page_size),
                "messages": items,
            }

        total = len(uids)
        start = max(0, (page - 1) * page_size)
        page_uids = uids[start : start + page_size]
        items = self._fetch_message_summaries(page_uids)

        return {
            "folder": folder,
            "page": page,
            "pageSize": page_size,
            "total": total,
            "totalPages": max(1, (total + page_size - 1) // page_size),
            "messages": items,
        }

    def _fetch_message_summaries(self, uids: List[str]) -> List[Dict[str, Any]]:
        assert self.imap is not None
        if not uids:
            return []
        uid_set = ",".join(uids)
        fetch_spec = (
            "(UID FLAGS RFC822.SIZE "
            "BODY.PEEK[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID CONTENT-TYPE)] "
            "BODY.PEEK[1]<0.700>)"
        )
        st, raw_data = self.imap.uid("fetch", uid_set, fetch_spec)
        if st != "OK" or not raw_data:
            return []

        by_uid: Dict[str, Dict[str, Any]] = {}
        current_uid: Optional[str] = None

        for item in raw_data:
            if not isinstance(item, tuple) or len(item) < 2:
                continue
            meta_bytes, body_bytes = item[0], item[1]
            uid_m = UID_RE.search(meta_bytes)
            if uid_m:
                current_uid = uid_m.group(1).decode("ascii")
            if not current_uid:
                continue

            entry = by_uid.setdefault(
                current_uid,
                {
                    "uid": current_uid,
                    "flags": [],
                    "size": 0,
                    "header_bytes": b"",
                    "snippet_bytes": b"",
                },
            )
            fl_m = FLAGS_RE.search(meta_bytes)
            if fl_m:
                entry["flags"] = fl_m.group(1).decode("utf-8", errors="replace").split()
            sz_m = SIZE_RE.search(meta_bytes)
            if sz_m:
                entry["size"] = int(sz_m.group(1))

            if b"HEADER.FIELDS" in meta_bytes.upper():
                entry["header_bytes"] = body_bytes
            elif b"BODY[1]" in meta_bytes.upper():
                entry["snippet_bytes"] = body_bytes

        summaries: List[Dict[str, Any]] = []
        for u in uids:
            entry = by_uid.get(u)
            if not entry:
                continue
            msg = email.message_from_bytes(entry["header_bytes"], policy=email.policy.default)
            from_list = _parse_addr_list(msg.get("From"))
            to_list = _parse_addr_list(msg.get("To"))
            cc_list = _parse_addr_list(msg.get("Cc"))
            from_obj = from_list[0] if from_list else {"name": "Naməlum", "email": ""}
            subject = _decode_str(msg.get("Subject")) or "(Mövzusuz)"
            ctype = _decode_str(msg.get("Content-Type")).lower()
            has_attachments = "multipart/mixed" in ctype or "multipart/related" in ctype
            flags_lower = {fl.lower() for fl in entry["flags"]}

            summaries.append(
                {
                    "uid": u,
                    "subject": subject,
                    "from": from_obj,
                    "to": to_list,
                    "cc": cc_list,
                    "date": _parse_date_iso(msg.get("Date")),
                    "snippet": _extract_snippet_from_bytes(entry["snippet_bytes"]),
                    "seen": "\\seen" in flags_lower,
                    "flagged": "\\flagged" in flags_lower,
                    "answered": "\\answered" in flags_lower,
                    "draft": "\\draft" in flags_lower,
                    "hasAttachments": has_attachments,
                    "size": entry["size"],
                    "messageId": _decode_str(msg.get("Message-ID")),
                }
            )
        return summaries

    def get_message_detail(self, folder: str, uid: str, mark_seen: bool = True) -> Dict[str, Any]:
        assert self.imap is not None
        self._select(folder, readonly=not mark_seen)
        st, raw_data = self.imap.uid("fetch", uid, "(FLAGS RFC822.SIZE BODY.PEEK[])")
        if st != "OK" or not raw_data:
            raise KeyError("Məktub tapılmadı")

        raw_msg: Optional[bytes] = None
        flags: List[str] = []
        size = 0
        for item in raw_data:
            if isinstance(item, tuple) and len(item) >= 2:
                meta_bytes, body_bytes = item[0], item[1]
                fl_m = FLAGS_RE.search(meta_bytes)
                if fl_m:
                    flags = fl_m.group(1).decode("utf-8", errors="replace").split()
                sz_m = SIZE_RE.search(meta_bytes)
                if sz_m:
                    size = int(sz_m.group(1))
                if body_bytes:
                    raw_msg = body_bytes
                    break

        if not raw_msg:
            raise KeyError("Məktub məzmunu tapılmadı")

        flags_lower = {fl.lower() for fl in flags}
        if mark_seen and "\\seen" not in flags_lower:
            try:
                self.imap.uid("store", uid, "+FLAGS", "(\\Seen)")
                flags_lower.add("\\seen")
            except Exception:
                pass

        msg = email.message_from_bytes(raw_msg, policy=email.policy.default)
        html_parts: List[str] = []
        text_parts: List[str] = []
        attachments: List[Dict[str, Any]] = []
        inline_cids: Dict[str, str] = {}

        if msg.is_multipart():
            for part in msg.walk():
                if part.is_multipart():
                    continue
                ctype = (part.get_content_type() or "application/octet-stream").lower()
                disp = (part.get_content_disposition() or "").lower()
                filename = part.get_filename()
                cid = (part.get("Content-ID") or "").strip().strip("<>")

                is_attachment = disp == "attachment" or (filename is not None and disp != "inline" and ctype not in ("text/plain", "text/html"))
                if is_attachment or (disp == "inline" and filename and not ctype.startswith("text/")):
                    payload = part.get_payload(decode=True) or b""
                    if cid and ctype.startswith("image/") and len(payload) <= 2 * 1024 * 1024:
                        b64 = base64.b64encode(payload).decode("ascii")
                        inline_cids[cid] = f"data:{ctype};base64,{b64}"
                    attachments.append(
                        {
                            "index": len(attachments),
                            "filename": filename or f"attachment-{len(attachments) + 1}",
                            "contentType": ctype,
                            "size": len(payload),
                            "isInline": disp == "inline" and bool(cid),
                            "cid": cid or None,
                        }
                    )
                elif cid and ctype.startswith("image/"):
                    payload = part.get_payload(decode=True) or b""
                    if len(payload) <= 2 * 1024 * 1024:
                        b64 = base64.b64encode(payload).decode("ascii")
                        inline_cids[cid] = f"data:{ctype};base64,{b64}"
                elif ctype == "text/html":
                    try:
                        html_parts.append(part.get_content())
                    except Exception:
                        payload = part.get_payload(decode=True) or b""
                        html_parts.append(payload.decode(part.get_content_charset() or "utf-8", errors="replace"))
                elif ctype == "text/plain":
                    try:
                        text_parts.append(part.get_content())
                    except Exception:
                        payload = part.get_payload(decode=True) or b""
                        text_parts.append(payload.decode(part.get_content_charset() or "utf-8", errors="replace"))
        else:
            ctype = (msg.get_content_type() or "text/plain").lower()
            try:
                content = msg.get_content()
            except Exception:
                payload = msg.get_payload(decode=True) or b""
                content = payload.decode(msg.get_content_charset() or "utf-8", errors="replace")
            if ctype == "text/html":
                html_parts.append(str(content))
            else:
                text_parts.append(str(content))

        body_html = "\n".join(html_parts)
        for cid, data_url in inline_cids.items():
            body_html = body_html.replace(f"cid:{cid}", data_url)
        body_text = "\n".join(text_parts)

        from_list = _parse_addr_list(msg.get("From"))
        return {
            "uid": uid,
            "folder": folder,
            "subject": _decode_str(msg.get("Subject")) or "(Mövzusuz)",
            "from": from_list[0] if from_list else {"name": "Naməlum", "email": ""},
            "to": _parse_addr_list(msg.get("To")),
            "cc": _parse_addr_list(msg.get("Cc")),
            "replyTo": _parse_addr_list(msg.get("Reply-To")),
            "date": _parse_date_iso(msg.get("Date")),
            "messageId": _decode_str(msg.get("Message-ID")),
            "references": _decode_str(msg.get("References")),
            "inReplyTo": _decode_str(msg.get("In-Reply-To")),
            "seen": "\\seen" in flags_lower,
            "flagged": "\\flagged" in flags_lower,
            "answered": "\\answered" in flags_lower,
            "draft": "\\draft" in flags_lower,
            "size": size,
            "bodyHtml": body_html,
            "bodyText": body_text,
            "attachments": [a for a in attachments if not a["isInline"]],
        }

    def get_attachment(self, folder: str, uid: str, index: int) -> Tuple[bytes, str, str]:
        assert self.imap is not None
        self._select(folder, readonly=True)
        st, raw_data = self.imap.uid("fetch", uid, "(BODY.PEEK[])")
        if st != "OK" or not raw_data:
            raise KeyError("Məktub tapılmadı")
        raw_msg = None
        for item in raw_data:
            if isinstance(item, tuple) and len(item) >= 2 and item[1]:
                raw_msg = item[1]
                break
        if not raw_msg:
            raise KeyError("Məktub tapılmadı")

        msg = email.message_from_bytes(raw_msg, policy=email.policy.default)
        idx = 0
        for part in msg.walk():
            if part.is_multipart():
                continue
            ctype = (part.get_content_type() or "application/octet-stream").lower()
            disp = (part.get_content_disposition() or "").lower()
            filename = part.get_filename()
            is_attachment = disp == "attachment" or (filename is not None and disp != "inline" and ctype not in ("text/plain", "text/html"))
            if is_attachment or (disp == "inline" and filename and not ctype.startswith("text/")):
                if idx == index:
                    payload = part.get_payload(decode=True) or b""
                    return (payload, filename or f"attachment-{index + 1}", ctype)
                idx += 1
        raise KeyError("Əlavə fayl tapılmadı")

    def update_flags(
        self, folder: str, uids: List[str], seen: Optional[bool] = None, flagged: Optional[bool] = None
    ) -> None:
        assert self.imap is not None
        if not uids:
            return
        self._select(folder, readonly=False)
        uid_set = ",".join(uids)
        if seen is True:
            self.imap.uid("store", uid_set, "+FLAGS", "(\\Seen)")
        elif seen is False:
            self.imap.uid("store", uid_set, "-FLAGS", "(\\Seen)")
        if flagged is True:
            self.imap.uid("store", uid_set, "+FLAGS", "(\\Flagged)")
        elif flagged is False:
            self.imap.uid("store", uid_set, "-FLAGS", "(\\Flagged)")

    def move_messages(self, source_folder: str, target_folder: str, uids: List[str]) -> None:
        assert self.imap is not None
        if not uids or source_folder == target_folder:
            return
        self._select(source_folder, readonly=False)
        uid_set = ",".join(uids)
        st, _ = self.imap.uid("copy", uid_set, _quote_folder(target_folder))
        if st != "OK":
            raise ValueError(f"Məktublar {target_folder} qovluğuna köçürülə bilmədi")
        self.imap.uid("store", uid_set, "+FLAGS", "(\\Deleted)")
        self.imap.expunge()

    def delete_messages(self, folder: str, uids: List[str], permanent: bool = False) -> None:
        assert self.imap is not None
        if not uids:
            return
        trash_folder = self.find_folder_by_type("trash") or "Trash"
        if permanent or folder.lower() == trash_folder.lower():
            self._select(folder, readonly=False)
            uid_set = ",".join(uids)
            self.imap.uid("store", uid_set, "+FLAGS", "(\\Deleted)")
            self.imap.expunge()
        else:
            self.move_messages(folder, trash_folder, uids)

    def empty_trash(self) -> int:
        assert self.imap is not None
        trash_folder = self.find_folder_by_type("trash") or "Trash"
        self._select(trash_folder, readonly=False)
        st, sdata = self.imap.uid("search", None, "ALL")
        if st != "OK" or not sdata or not sdata[0]:
            return 0
        uids = sdata[0].decode("utf-8").split()
        if not uids:
            return 0
        self.imap.uid("store", ",".join(uids), "+FLAGS", "(\\Deleted)")
        self.imap.expunge()
        return len(uids)

    def build_mime_message(
        self,
        from_name: str,
        to_list: List[str],
        cc_list: List[str],
        bcc_list: List[str],
        subject: str,
        body_html: str,
        body_text: str,
        in_reply_to: Optional[str] = None,
        references: Optional[str] = None,
        attachments: Optional[List[Tuple[str, str, bytes]]] = None,
    ) -> EmailMessage:
        msg = EmailMessage()
        sender_display = f"{from_name} <{self.email_addr}>" if from_name else self.email_addr
        msg["From"] = sender_display
        if to_list:
            msg["To"] = ", ".join(to_list)
        if cc_list:
            msg["Cc"] = ", ".join(cc_list)
        msg["Subject"] = subject
        msg["Date"] = formatdate(localtime=True)
        msg["Message-ID"] = make_msgid(domain=MAIL_DOMAIN)
        if in_reply_to:
            msg["In-Reply-To"] = in_reply_to
        if references:
            msg["References"] = references

        plain = body_text.strip() if body_text else _html_to_snippet(body_html, 10000)
        msg.set_content(plain or " ")
        if body_html and body_html.strip():
            msg.add_alternative(body_html, subtype="html")

        for filename, content_type, data in attachments or []:
            maintype, _, subtype = content_type.partition("/")
            if not maintype or not subtype:
                maintype, subtype = "application", "octet-stream"
            msg.add_attachment(data, maintype=maintype, subtype=subtype, filename=filename)
        return msg

    def send_message(
        self,
        from_name: str,
        to_list: List[str],
        cc_list: List[str],
        bcc_list: List[str],
        subject: str,
        body_html: str,
        body_text: str,
        in_reply_to: Optional[str] = None,
        references: Optional[str] = None,
        attachments: Optional[List[Tuple[str, str, bytes]]] = None,
        draft_uid: Optional[str] = None,
    ) -> str:
        msg = self.build_mime_message(
            from_name=from_name,
            to_list=to_list,
            cc_list=cc_list,
            bcc_list=bcc_list,
            subject=subject,
            body_html=body_html,
            body_text=body_text,
            in_reply_to=in_reply_to,
            references=references,
            attachments=attachments,
        )

        all_recipients = [r for r in (to_list + cc_list + bcc_list) if r.strip()]
        if not all_recipients:
            raise ValueError("Ən azı bir alıcı e-poçt ünvanı daxil edilməlidir")

        ctx = _make_ssl_context(SMTP_SSL_VERIFY)
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=25) as smtp:
            smtp.ehlo()
            smtp.starttls(context=ctx)
            smtp.ehlo()
            smtp.login(self.email_addr, self.password)
            smtp.send_message(msg, from_addr=self.email_addr, to_addrs=all_recipients)

        # Save copy to Sent folder
        try:
            sent_folder = self.find_folder_by_type("sent") or "Sent"
            assert self.imap is not None
            self.imap.append(
                _quote_folder(sent_folder),
                "(\\Seen)",
                imaplib.Time2Internaldate(time.time()),
                msg.as_bytes(),
            )
            if draft_uid:
                drafts_folder = self.find_folder_by_type("drafts") or "Drafts"
                self.delete_messages(drafts_folder, [draft_uid], permanent=True)
        except Exception:
            pass

        return str(msg["Message-ID"])

    def save_draft(
        self,
        from_name: str,
        to_list: List[str],
        cc_list: List[str],
        bcc_list: List[str],
        subject: str,
        body_html: str,
        body_text: str,
        attachments: Optional[List[Tuple[str, str, bytes]]] = None,
        previous_draft_uid: Optional[str] = None,
    ) -> None:
        assert self.imap is not None
        msg = self.build_mime_message(
            from_name=from_name,
            to_list=to_list,
            cc_list=cc_list,
            bcc_list=bcc_list,
            subject=subject,
            body_html=body_html,
            body_text=body_text,
            attachments=attachments,
        )
        drafts_folder = self.find_folder_by_type("drafts") or "Drafts"
        if previous_draft_uid:
            try:
                self.delete_messages(drafts_folder, [previous_draft_uid], permanent=True)
            except Exception:
                pass
        self.imap.append(
            _quote_folder(drafts_folder),
            "(\\Draft \\Seen)",
            imaplib.Time2Internaldate(time.time()),
            msg.as_bytes(),
        )
