import os
import secrets
from pathlib import Path
from cryptography.fernet import Fernet

MAIL_DOMAIN = os.getenv("MAIL_DOMAIN", "uyol.app").lower()
DMS_ACCOUNTS_FILE = Path(os.getenv("DMS_ACCOUNTS_FILE", "/dms-config/postfix-accounts.cf"))
DMS_MAIL_DATA_DIR = Path(os.getenv("DMS_MAIL_DATA_DIR", "/var/mail"))

IMAP_HOST = os.getenv("IMAP_HOST", "uyol-mailserver")
IMAP_PORT = int(os.getenv("IMAP_PORT", "993"))
IMAP_SSL_VERIFY = os.getenv("IMAP_SSL_VERIFY", "false").lower() == "true"

SMTP_HOST = os.getenv("SMTP_HOST", "uyol-mailserver")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_SSL_VERIFY = os.getenv("SMTP_SSL_VERIFY", "false").lower() == "true"

UYOL_API_BASE_URL = os.getenv("UYOL_API_BASE_URL", "http://host.docker.internal:8081").rstrip("/")
ACCOUNTS_API_BASE_URL = os.getenv("ACCOUNTS_API_BASE_URL", "https://accounts.uyol.app").rstrip("/")
ACCOUNTS_SERVICE_KEY = os.getenv("ACCOUNTS_SERVICE_KEY", "").strip()
MAIL_SERVER_BASE_URL = os.getenv("MAIL_SERVER_BASE_URL", "https://mail.uyol.app").rstrip("/")
MAIL_SERVER_API_KEY = os.getenv("MAIL_SERVER_API_KEY", "").strip()

DB_HOST = os.getenv("DB_HOST", "host.docker.internal")
DB_PORT = int(os.getenv("DB_PORT", "5432"))
DB_NAME = os.getenv("DB_NAME", "uyol_db")
DB_USER = os.getenv("DB_USER", "uyol_user")
DB_PASSWORD = os.getenv("DB_PASSWORD", "B@kU20!!")

SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL_SECONDS", str(7 * 24 * 3600)))
SECRET_KEY_PATH = Path(os.getenv("SECRET_KEY_PATH", "/data/secret.key"))

# Initial role & display metadata mapping for the 4 core @uyol.app mailboxes
DEFAULT_SUPER_ADMIN_EMAILS = {
    f"aliyevnariman@{MAIL_DOMAIN}",
    f"narimanaliyev@{MAIL_DOMAIN}",
    f"admin@{MAIL_DOMAIN}",
}

DEFAULT_ACCOUNT_PROFILES = {
    f"aliyevnariman@{MAIL_DOMAIN}": ("Nəriman", "Əliyev", "SUPER_ADMIN"),
    f"admin@{MAIL_DOMAIN}": ("UYOL", "Admin", "SUPER_ADMIN"),
    f"support@{MAIL_DOMAIN}": ("UYOL", "Support", "ADMIN"),
    f"no-reply@{MAIL_DOMAIN}": ("UYOL", "No-Reply", "ADMIN"),
}


def get_fernet() -> Fernet:
    env_key = os.getenv("MAIL_API_SECRET_KEY")
    if env_key:
        return Fernet(env_key.encode("utf-8"))
    SECRET_KEY_PATH.parent.mkdir(parents=True, exist_ok=True)
    if SECRET_KEY_PATH.exists():
        key = SECRET_KEY_PATH.read_bytes().strip()
        if key:
            return Fernet(key)
    key = Fernet.generate_key()
    try:
        SECRET_KEY_PATH.write_bytes(key)
        os.chmod(SECRET_KEY_PATH, 0o600)
    except OSError:
        # Fallback if mount is read-only
        key = Fernet.generate_key()
    return Fernet(key)
