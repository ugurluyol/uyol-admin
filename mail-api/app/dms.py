import fcntl
import os
import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from passlib.hash import sha512_crypt

from .config import DMS_ACCOUNTS_FILE, DMS_MAIL_DATA_DIR, MAIL_DOMAIN

USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{0,62}$")


def normalize_email(email: str) -> str:
    return email.strip().lower()


def validate_username(username: str) -> str:
    cleaned = username.strip().lower()
    if "@" in cleaned:
        local, domain = cleaned.split("@", 1)
        if domain != MAIL_DOMAIN:
            raise ValueError(f"Yalnız @{MAIL_DOMAIN} domeni dəstəklənir")
        cleaned = local
    if not cleaned or not USERNAME_RE.match(cleaned):
        raise ValueError(
            "İstifadəçi adı yalnız kiçik hərflər, rəqəmlər, nöqtə, tire və alt xəttdən ibarət ola bilər"
        )
    if ".." in cleaned:
        raise ValueError("İstifadəçi adında ardıcıl nöqtə ola bilməz")
    return cleaned


def make_dms_hash(password: str) -> str:
    # Standard SHA512-CRYPT format recognized by docker-mailserver (Dovecot + Postfix)
    hashed = sha512_crypt.using(rounds=5000).hash(password)
    return f"{{SHA512-CRYPT}}{hashed}"


def verify_dms_hash(password: str, stored_value: str) -> bool:
    raw_hash = stored_value.strip()
    if raw_hash.startswith("{SHA512-CRYPT}"):
        raw_hash = raw_hash[len("{SHA512-CRYPT}"):]
    elif raw_hash.startswith("{CRYPT}"):
        raw_hash = raw_hash[len("{CRYPT}"):]
    try:
        return sha512_crypt.verify(password, raw_hash)
    except Exception:
        return False


def _read_accounts_unlocked() -> Dict[str, str]:
    accounts: Dict[str, str] = {}
    if not DMS_ACCOUNTS_FILE.exists():
        return accounts
    content = DMS_ACCOUNTS_FILE.read_text(encoding="utf-8", errors="replace")
    for line in content.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "|" not in stripped:
            continue
        email, pw_hash = stripped.split("|", 1)
        email = normalize_email(email)
        if email:
            accounts[email] = pw_hash.strip()
    return accounts


def _write_accounts_unlocked(accounts: Dict[str, str]) -> None:
    DMS_ACCOUNTS_FILE.parent.mkdir(parents=True, exist_ok=True)
    lines = [f"{email}|{pw_hash}" for email, pw_hash in accounts.items()]
    payload = ("\n".join(lines) + "\n") if lines else ""
    # Direct write preserving existing inode/permissions (required for docker bind-mounted file!)
    with open(DMS_ACCOUNTS_FILE, "w", encoding="utf-8") as f:
        f.write(payload)
        f.flush()
        os.fsync(f.fileno())


def list_dms_accounts() -> List[str]:
    if not DMS_ACCOUNTS_FILE.exists():
        return []
    return list(_read_accounts_unlocked().keys())


def account_exists(email: str) -> bool:
    return normalize_email(email) in _read_accounts_unlocked()


def verify_dms_credentials(email: str, password: str) -> bool:
    email_norm = normalize_email(email)
    accounts = _read_accounts_unlocked()
    stored = accounts.get(email_norm)
    if not stored:
        return False
    return verify_dms_hash(password, stored)


def add_dms_account(email: str, password: str) -> None:
    email_norm = normalize_email(email)
    lock_path = DMS_ACCOUNTS_FILE.parent / ".postfix-accounts.lock"
    with open(lock_path, "w") as lock_file:
        fcntl.flock(lock_file, fcntl.LOCK_EX)
        try:
            accounts = _read_accounts_unlocked()
            if email_norm in accounts:
                raise ValueError(f"{email_norm} artıq mövcuddur")
            accounts[email_norm] = make_dms_hash(password)
            _write_accounts_unlocked(accounts)
        finally:
            fcntl.flock(lock_file, fcntl.LOCK_UN)


def update_dms_password(email: str, new_password: str) -> None:
    email_norm = normalize_email(email)
    lock_path = DMS_ACCOUNTS_FILE.parent / ".postfix-accounts.lock"
    with open(lock_path, "w") as lock_file:
        fcntl.flock(lock_file, fcntl.LOCK_EX)
        try:
            accounts = _read_accounts_unlocked()
            if email_norm not in accounts:
                raise KeyError(f"{email_norm} tapılmadı")
            accounts[email_norm] = make_dms_hash(new_password)
            _write_accounts_unlocked(accounts)
        finally:
            fcntl.flock(lock_file, fcntl.LOCK_UN)


def delete_dms_account(email: str) -> None:
    email_norm = normalize_email(email)
    lock_path = DMS_ACCOUNTS_FILE.parent / ".postfix-accounts.lock"
    with open(lock_path, "w") as lock_file:
        fcntl.flock(lock_file, fcntl.LOCK_EX)
        try:
            accounts = _read_accounts_unlocked()
            if email_norm not in accounts:
                raise KeyError(f"{email_norm} tapılmadı")
            del accounts[email_norm]
            _write_accounts_unlocked(accounts)
        finally:
            fcntl.flock(lock_file, fcntl.LOCK_UN)


def get_mailbox_disk_stats(email: str) -> Tuple[int, int]:
    """Return (storage_bytes, message_count) for a given @domain mailbox from Maildir."""
    email_norm = normalize_email(email)
    if "@" not in email_norm:
        return (0, 0)
    local, domain = email_norm.split("@", 1)
    user_dir = DMS_MAIL_DATA_DIR / domain / local
    if not user_dir.exists() or not user_dir.is_dir():
        return (0, 0)

    total_bytes = 0
    msg_count = 0
    try:
        for root, _dirs, files in os.walk(user_dir):
            base = os.path.basename(root)
            is_msg_dir = base in ("cur", "new")
            for fname in files:
                fpath = os.path.join(root, fname)
                try:
                    total_bytes += os.path.getsize(fpath)
                    if is_msg_dir:
                        msg_count += 1
                except OSError:
                    continue
    except OSError:
        return (0, 0)
    return (total_bytes, msg_count)
