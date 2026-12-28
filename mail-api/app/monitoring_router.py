"""
UYOL Real-Time Server Monitoring — Central Collector, External Probes, Alerts & SSE Stream.
Tracks all 4 core servers (UYOL+Admin Panel, ERP, Account, Mail) + any dynamic server:
  - Push ingest (POST /tasks-api/monitoring/ingest, X-Monitor-Token)
  - Dual Docker/systemd installer serving (GET /tasks-api/monitoring/install.sh & agent.py)
  - External HTTPS latency, TLS/SSL expiry & Mail IMAP/SMTP TCP port probes (every 30s)
  - 7-day PostgreSQL history (auto-pruned hourly)
  - Critical alert engine with automatic email notifications + recovery emails
  - Real-time Server-Sent Events stream (GET /tasks-api/monitoring/stream)
"""

import asyncio
import hmac
import json
import logging
import os
import re
import secrets
import smtplib
import socket
import ssl
import time
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import quote, urlparse

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse, StreamingResponse
from psycopg2.extras import Json, RealDictCursor
from pydantic import BaseModel, Field

from .config import (
    DEFAULT_SUPER_ADMIN_EMAILS,
    MAIL_DOMAIN,
    SECRET_KEY_PATH,
    SMTP_HOST,
    SMTP_PORT,
    get_fernet,
)
from .db import get_conn
from .monitoring_agent_src import AGENT_PY_SOURCE, AGENT_VERSION, build_install_script

logger = logging.getLogger("uyol-monitoring")

SERVER_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,39}$")
BAKU_TZ = timezone(timedelta(hours=4))
PUBLIC_ADMIN_BASE = os.getenv("PUBLIC_ADMIN_BASE_URL", f"https://admin.{MAIL_DOMAIN}").rstrip("/")

# 4 Core UYOL Servers pre-registered out of the box
DEFAULT_SERVERS: List[Dict[str, Any]] = [
    {
        "serverId": "uyol-admin",
        "name": "UYOL + Admin Panel",
        "role": "Core API & Admin",
        "primaryDomain": f"admin.{MAIL_DOMAIN}",
        "endpoints": [
            {"label": "Admin Panel", "url": f"https://admin.{MAIL_DOMAIN}", "type": "https"},
            {"label": "UYOL Backend API", "url": f"https://api.{MAIL_DOMAIN}/swagger-ui/index.html", "type": "https"},
            {"label": "UYOL Landing", "url": f"https://{MAIL_DOMAIN}", "type": "https"},
        ],
        "tcpPorts": [],
    },
    {
        "serverId": "erp",
        "name": "ERP (Logistics)",
        "role": "Logistics ERP",
        "primaryDomain": f"logistics.{MAIL_DOMAIN}",
        "endpoints": [
            {"label": "Logistics Landing", "url": f"https://logistics.{MAIL_DOMAIN}", "type": "https"},
            {"label": "ERP Admin Service", "url": f"https://logistics.{MAIL_DOMAIN}/svc/admin/health", "type": "https"},
        ],
        "tcpPorts": [],
    },
    {
        "serverId": "account",
        "name": "Account (Identity Hub)",
        "role": "Central Identity & Auth",
        "primaryDomain": f"accounts.{MAIL_DOMAIN}",
        "endpoints": [
            {"label": "Accounts API Health", "url": f"https://accounts.{MAIL_DOMAIN}/health", "type": "https"},
        ],
        "tcpPorts": [],
    },
    {
        "serverId": "mail",
        "name": "Mail Server",
        "role": "Headless Mail (IMAP/SMTP)",
        "primaryDomain": f"mail.{MAIL_DOMAIN}",
        "endpoints": [
            {"label": "Mail API", "url": f"https://mail.{MAIL_DOMAIN}/health", "type": "https"},
        ],
        "tcpPorts": [
            {"label": "IMAPS (993)", "host": f"mail.{MAIL_DOMAIN}", "port": 993},
            {"label": "SMTP Submission (587)", "host": f"mail.{MAIL_DOMAIN}", "port": 587},
        ],
    },
]

DEFAULT_SERVERS_MAP: Dict[str, Dict[str, Any]] = {s["serverId"]: s for s in DEFAULT_SERVERS}

# In-memory real-time cache for zero-latency SSE & Topbar summary
_live_snapshots: Dict[str, Dict[str, Any]] = {}
_live_probes: Dict[str, Dict[str, Any]] = {}
_last_db_point_ts: Dict[str, float] = {}
_cached_ingest_token: Optional[str] = None
_fernet = get_fernet()


def _token_file_path() -> Path:
    return SECRET_KEY_PATH.parent / "monitor_ingest_token"


def get_monitor_ingest_token() -> str:
    global _cached_ingest_token
    env_tok = os.getenv("MONITOR_INGEST_TOKEN", "").strip()
    if env_tok:
        return env_tok
    if _cached_ingest_token:
        return _cached_ingest_token

    tpath = _token_file_path()
    try:
        tpath.parent.mkdir(parents=True, exist_ok=True)
        if tpath.exists():
            val = tpath.read_text(encoding="utf-8").strip()
            if len(val) >= 16:
                _cached_ingest_token = val
                return val
        new_tok = "uyol_mon_" + secrets.token_urlsafe(32)
        tpath.write_text(new_tok, encoding="utf-8")
        try:
            os.chmod(tpath, 0o600)
        except OSError:
            pass
        _cached_ingest_token = new_tok
        return new_tok
    except OSError:
        _cached_ingest_token = "uyol_mon_" + secrets.token_urlsafe(32)
        return _cached_ingest_token


def rotate_monitor_ingest_token() -> str:
    global _cached_ingest_token
    if os.getenv("MONITOR_INGEST_TOKEN", "").strip():
        raise HTTPException(
            status_code=400,
            detail="MONITOR_INGEST_TOKEN ətraf mühit dəyişəni (.env) ilə təyin olunub — yeniləmək üçün server .env faylını dəyişin.",
        )
    new_tok = "uyol_mon_" + secrets.token_urlsafe(32)
    tpath = _token_file_path()
    tpath.parent.mkdir(parents=True, exist_ok=True)
    tpath.write_text(new_tok, encoding="utf-8")
    try:
        os.chmod(tpath, 0o600)
    except OSError:
        pass
    _cached_ingest_token = new_tok
    return new_tok


def _verify_ingest_token(token: Optional[str]) -> None:
    expected = get_monitor_ingest_token()
    if not token or not hmac.compare_digest(token.strip(), expected):
        raise HTTPException(status_code=401, detail="Yanlış və ya əksik X-Monitor-Token")


def _format_baku(dt: Optional[datetime]) -> str:
    if not dt:
        return "—"
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(BAKU_TZ).strftime("%d.%m.%Y %H:%M:%S")


# ---------------------------------------------------------------------------
# PostgreSQL Schema & Persistence
# ---------------------------------------------------------------------------

def ensure_monitoring_schema() -> None:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS monitor_servers (
                    server_id VARCHAR(64) PRIMARY KEY,
                    display_name VARCHAR(160) NOT NULL,
                    role_tag VARCHAR(120) NOT NULL DEFAULT '',
                    primary_domain VARCHAR(255) NOT NULL DEFAULT '',
                    last_seen_at TIMESTAMPTZ,
                    last_snapshot JSONB,
                    last_probe JSONB,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS monitor_metric_points (
                    id BIGSERIAL PRIMARY KEY,
                    server_id VARCHAR(64) NOT NULL,
                    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    cpu_pct REAL NOT NULL DEFAULT 0,
                    ram_pct REAL NOT NULL DEFAULT 0,
                    disk_pct REAL NOT NULL DEFAULT 0,
                    load_1m REAL NOT NULL DEFAULT 0,
                    net_rx_kbps REAL NOT NULL DEFAULT 0,
                    net_tx_kbps REAL NOT NULL DEFAULT 0,
                    disk_read_kbps REAL NOT NULL DEFAULT 0,
                    disk_write_kbps REAL NOT NULL DEFAULT 0,
                    containers_running INT NOT NULL DEFAULT 0,
                    containers_total INT NOT NULL DEFAULT 0,
                    http_latency_ms REAL
                );

                CREATE INDEX IF NOT EXISTS idx_monitor_points_srv_time
                    ON monitor_metric_points (server_id, recorded_at DESC);

                CREATE TABLE IF NOT EXISTS monitor_alerts (
                    id BIGSERIAL PRIMARY KEY,
                    server_id VARCHAR(64) NOT NULL,
                    rule_key VARCHAR(120) NOT NULL,
                    severity VARCHAR(24) NOT NULL DEFAULT 'warning',
                    title VARCHAR(255) NOT NULL,
                    message TEXT NOT NULL DEFAULT '',
                    is_active BOOLEAN NOT NULL DEFAULT TRUE,
                    email_sent BOOLEAN NOT NULL DEFAULT FALSE,
                    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    resolved_at TIMESTAMPTZ,
                    last_notified_at TIMESTAMPTZ
                );

                CREATE INDEX IF NOT EXISTS idx_monitor_alerts_active
                    ON monitor_alerts (is_active, started_at DESC);
                CREATE UNIQUE INDEX IF NOT EXISTS idx_monitor_alerts_active_unique
                    ON monitor_alerts (server_id, rule_key) WHERE is_active = TRUE;

                CREATE TABLE IF NOT EXISTS monitor_settings (
                    id INT PRIMARY KEY DEFAULT 1,
                    alert_emails TEXT NOT NULL DEFAULT '',
                    email_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                    cpu_warn REAL NOT NULL DEFAULT 85,
                    cpu_crit REAL NOT NULL DEFAULT 95,
                    ram_warn REAL NOT NULL DEFAULT 85,
                    ram_crit REAL NOT NULL DEFAULT 95,
                    disk_warn REAL NOT NULL DEFAULT 85,
                    disk_crit REAL NOT NULL DEFAULT 90,
                    offline_seconds INT NOT NULL DEFAULT 30,
                    ssl_warn_days INT NOT NULL DEFAULT 14,
                    retention_days INT NOT NULL DEFAULT 7,
                    smtp_host VARCHAR(255) NOT NULL DEFAULT '',
                    smtp_port INT NOT NULL DEFAULT 587,
                    smtp_user VARCHAR(255) NOT NULL DEFAULT '',
                    smtp_pass_enc TEXT NOT NULL DEFAULT '',
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )

            default_emails = os.getenv(
                "MONITOR_ALERT_EMAILS",
                ",".join(sorted(DEFAULT_SUPER_ADMIN_EMAILS)),
            )
            cur.execute(
                """
                INSERT INTO monitor_settings (id, alert_emails, retention_days)
                VALUES (1, %s, 7)
                ON CONFLICT (id) DO NOTHING
                """,
                (default_emails,),
            )

            for srv in DEFAULT_SERVERS:
                cur.execute(
                    """
                    INSERT INTO monitor_servers (server_id, display_name, role_tag, primary_domain)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (server_id) DO NOTHING
                    """,
                    (srv["serverId"], srv["name"], srv["role"], srv["primaryDomain"]),
                )

    # Hydrate in-memory cache from DB on startup
    try:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute("SELECT * FROM monitor_servers")
                for row in cur.fetchall():
                    sid = row["server_id"]
                    if row.get("last_snapshot"):
                        _live_snapshots[sid] = {
                            "snapshot": row["last_snapshot"],
                            "receivedAt": row["last_seen_at"].isoformat() if row.get("last_seen_at") else None,
                            "receivedMono": time.monotonic() - (
                                max(0.0, (datetime.now(timezone.utc) - row["last_seen_at"]).total_seconds())
                                if row.get("last_seen_at")
                                else 9999.0
                            ),
                        }
                    if row.get("last_probe"):
                        _live_probes[sid] = row["last_probe"]
    except Exception as exc:
        logger.debug("Monitor cache hydration skipped: %s", exc)


def get_monitor_settings(include_secret_flag: bool = True) -> Dict[str, Any]:
    defaults: Dict[str, Any] = {
        "alertEmails": os.getenv("MONITOR_ALERT_EMAILS", ",".join(sorted(DEFAULT_SUPER_ADMIN_EMAILS))),
        "emailAlertsEnabled": True,
        "cpuWarn": 85.0,
        "cpuCrit": 95.0,
        "ramWarn": 85.0,
        "ramCrit": 95.0,
        "diskWarn": 85.0,
        "diskCrit": 90.0,
        "offlineSeconds": 30,
        "sslWarnDays": 14,
        "retentionDays": 7,
        "smtpHost": os.getenv("MONITOR_SMTP_HOST", f"mail.{MAIL_DOMAIN}"),
        "smtpPort": int(os.getenv("MONITOR_SMTP_PORT", str(SMTP_PORT))),
        "smtpUser": os.getenv("MONITOR_SMTP_USER", os.getenv("TASK_NOTIFY_SMTP_USER", f"no-reply@{MAIL_DOMAIN}")),
        "smtpPasswordConfigured": bool(
            os.getenv("MONITOR_SMTP_PASS", "").strip()
            or os.getenv("TASK_NOTIFY_SMTP_PASS", "").strip()
        ),
        "_smtpPassPlain": os.getenv("MONITOR_SMTP_PASS", os.getenv("TASK_NOTIFY_SMTP_PASS", "")).strip(),
    }
    try:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute("SELECT * FROM monitor_settings WHERE id = 1")
                row = cur.fetchone()
                if row:
                    db_pass = ""
                    if row.get("smtp_pass_enc"):
                        try:
                            db_pass = _fernet.decrypt(row["smtp_pass_enc"].encode("utf-8")).decode("utf-8")
                        except Exception:
                            db_pass = ""
                    plain = db_pass or defaults["_smtpPassPlain"]
                    defaults.update(
                        {
                            "alertEmails": row.get("alert_emails") or defaults["alertEmails"],
                            "emailAlertsEnabled": bool(row.get("email_alerts_enabled", True)),
                            "cpuWarn": float(row.get("cpu_warn", 85)),
                            "cpuCrit": float(row.get("cpu_crit", 95)),
                            "ramWarn": float(row.get("ram_warn", 85)),
                            "ramCrit": float(row.get("ram_crit", 95)),
                            "diskWarn": float(row.get("disk_warn", 85)),
                            "diskCrit": float(row.get("disk_crit", 90)),
                            "offlineSeconds": int(row.get("offline_seconds", 30)),
                            "sslWarnDays": int(row.get("ssl_warn_days", 14)),
                            "retentionDays": int(row.get("retention_days", 7)),
                            "smtpHost": (
                                (row.get("smtp_host") or "").strip()
                                if (row.get("smtp_host") or "").strip() not in ("", "uyol-mailserver")
                                else defaults["smtpHost"]
                            ),
                            "smtpPort": int(row.get("smtp_port") or defaults["smtpPort"]),
                            "smtpUser": (row.get("smtp_user") or "").strip() or defaults["smtpUser"],
                            "smtpPasswordConfigured": bool(plain),
                            "_smtpPassPlain": plain,
                        }
                    )
    except Exception as exc:
        logger.debug("get_monitor_settings fallback: %s", exc)

    if include_secret_flag:
        return {k: v for k, v in defaults.items() if not k.startswith("_")}
    return defaults


def _resolve_ipv4_first(host: str, port: int) -> str:
    """Resolve IPv4 address first to prevent 15s+ IPv6 TLS/connect timeouts on VPS routes."""
    try:
        infos = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
        if infos:
            return str(infos[0][4][0])
    except Exception:
        pass
    return host


def _send_alert_email_sync(
    subject: str,
    body: str,
    override_recipients: Optional[List[str]] = None,
    override_smtp: Optional[Dict[str, Any]] = None,
) -> Tuple[bool, str]:
    cfg = get_monitor_settings(include_secret_flag=False)
    if override_recipients is None and not cfg.get("emailAlertsEnabled", True):
        return False, "E-poçt bildirişləri deaktiv edilib"

    raw_recipients = override_recipients if override_recipients is not None else [
        e.strip() for e in str(cfg.get("alertEmails") or "").split(",") if "@" in e.strip()
    ]
    if not raw_recipients:
        return False, "Alıcı e-poçt ünvanı təyin edilməyib"

    ov = override_smtp or {}
    smtp_host = str(ov.get("smtpHost") or cfg.get("smtpHost") or f"mail.{MAIL_DOMAIN}").strip()
    if smtp_host == "uyol-mailserver":
        smtp_host = f"mail.{MAIL_DOMAIN}"
    smtp_port = int(ov.get("smtpPort") or cfg.get("smtpPort") or 587)
    smtp_user = str(ov.get("smtpUser") or cfg.get("smtpUser") or f"no-reply@{MAIL_DOMAIN}").strip()
    smtp_pass = str(ov.get("smtpPassword") or cfg.get("_smtpPassPlain") or "").strip()

    if not smtp_host or not smtp_pass:
        return False, "SMTP host və ya şifrə konfiqurasiya olunmayıb (əvvəlcə şifrəni yazıb yadda saxlayın)"

    connect_host = _resolve_ipv4_first(smtp_host, smtp_port)

    try:
        msg = EmailMessage()
        msg["From"] = f"UYOL Server Monitor <{smtp_user}>"
        msg["To"] = ", ".join(raw_recipients)
        msg["Subject"] = subject
        msg.set_content(body)

        tls_ctx = ssl.create_default_context()
        if smtp_port == 465:
            server = smtplib.SMTP_SSL(timeout=25, context=tls_ctx)
            server._host = smtp_host  # preserve SNI hostname when connecting via IPv4 IP
            server.connect(connect_host, smtp_port)
            try:
                server.ehlo()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            finally:
                try:
                    server.quit()
                except Exception:
                    server.close()
        else:
            server = smtplib.SMTP(timeout=25)
            server.connect(connect_host, smtp_port)
            try:
                server.ehlo()
                if server.has_extn("starttls"):
                    server._host = smtp_host
                    server.starttls(context=tls_ctx)
                    server.ehlo()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            finally:
                try:
                    server.quit()
                except Exception:
                    server.close()
        return True, f"Göndərildi → {', '.join(raw_recipients)}"
    except Exception as exc:
        logger.warning("Monitor alert email failed (%s:%s): %s", smtp_host, smtp_port, exc)
        return False, str(exc)[:220]


# ---------------------------------------------------------------------------
# Alert Rule Evaluation Engine
# ---------------------------------------------------------------------------

def evaluate_snapshot_alerts(
    server_id: str,
    server_name: str,
    snapshot: Dict[str, Any],
    settings: Dict[str, Any],
) -> List[Dict[str, str]]:
    """Pure alert evaluation helper (easy to unit-test without DB)."""
    alerts: List[Dict[str, str]] = []

    cpu_pct = float((snapshot.get("cpu") or {}).get("percent") or 0)
    if cpu_pct >= settings["cpuCrit"]:
        alerts.append(
            {
                "ruleKey": "cpu_high",
                "severity": "critical",
                "title": f"{server_name}: CPU kritik həddədir ({cpu_pct:.1f}%)",
                "message": f"CPU istifadəsi {cpu_pct:.1f}% təşkil edir (kritik hədd: {settings['cpuCrit']}%).",
            }
        )
    elif cpu_pct >= settings["cpuWarn"]:
        alerts.append(
            {
                "ruleKey": "cpu_high",
                "severity": "warning",
                "title": f"{server_name}: CPU yüksəkdir ({cpu_pct:.1f}%)",
                "message": f"CPU istifadəsi {cpu_pct:.1f}% təşkil edir (xəbərdarlıq həddi: {settings['cpuWarn']}%).",
            }
        )

    ram_pct = float((snapshot.get("memory") or {}).get("percent") or 0)
    if ram_pct >= settings["ramCrit"]:
        alerts.append(
            {
                "ruleKey": "ram_high",
                "severity": "critical",
                "title": f"{server_name}: RAM kritik həddədir ({ram_pct:.1f}%)",
                "message": f"RAM istifadəsi {ram_pct:.1f}% təşkil edir (kritik hədd: {settings['ramCrit']}%).",
            }
        )
    elif ram_pct >= settings["ramWarn"]:
        alerts.append(
            {
                "ruleKey": "ram_high",
                "severity": "warning",
                "title": f"{server_name}: RAM yüksəkdir ({ram_pct:.1f}%)",
                "message": f"RAM istifadəsi {ram_pct:.1f}% təşkil edir (xəbərdarlıq həddi: {settings['ramWarn']}%).",
            }
        )

    disks = snapshot.get("disks") or []
    max_disk = max(disks, key=lambda d: float(d.get("percent") or 0), default=None)
    if max_disk:
        dp = float(max_disk.get("percent") or 0)
        mnt = max_disk.get("mount") or "/"
        if dp >= settings["diskCrit"]:
            alerts.append(
                {
                    "ruleKey": "disk_high",
                    "severity": "critical",
                    "title": f"{server_name}: Disk kritik doludur ({mnt} — {dp:.1f}%)",
                    "message": f"{mnt} bölməsində {dp:.1f}% istifadə olunub (boş: {max_disk.get('freeGb', 0)} GB).",
                }
            )
        elif dp >= settings["diskWarn"]:
            alerts.append(
                {
                    "ruleKey": "disk_high",
                    "severity": "warning",
                    "title": f"{server_name}: Disk dolmağa yaxındır ({mnt} — {dp:.1f}%)",
                    "message": f"{mnt} bölməsində {dp:.1f}% istifadə olunub (boş: {max_disk.get('freeGb', 0)} GB).",
                }
            )

    containers = snapshot.get("containers") or []
    bad_containers = [
        c for c in containers
        if str(c.get("state") or "").lower() in ("exited", "dead", "restarting")
        or str(c.get("health") or "").lower() == "unhealthy"
    ]
    if bad_containers:
        names = ", ".join(str(c.get("name") or c.get("id")) for c in bad_containers[:5])
        alerts.append(
            {
                "ruleKey": "container_down",
                "severity": "critical",
                "title": f"{server_name}: {len(bad_containers)} Docker konteyneri problemlidir",
                "message": f"Dayanmış / unhealthy konteynerlər: {names}",
            }
        )

    return alerts


def _sync_alerts_in_db(
    server_id: str,
    server_name: str,
    desired_alerts: List[Dict[str, str]],
    managed_rule_keys: List[str],
) -> List[Tuple[str, str]]:
    """
    Syncs active alerts for a subset of rule keys.
    Returns list of (subject, body) critical emails to dispatch asynchronously.
    """
    emails_to_send: List[Tuple[str, str]] = []
    desired_map = {a["ruleKey"]: a for a in desired_alerts}
    now = datetime.now(timezone.utc)

    try:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT * FROM monitor_alerts
                    WHERE server_id = %s AND is_active = TRUE AND rule_key = ANY(%s)
                    """,
                    (server_id, managed_rule_keys),
                )
                existing = {row["rule_key"]: row for row in cur.fetchall()}

                # Open or escalate alerts
                for rule_key, item in desired_map.items():
                    if rule_key not in existing:
                        is_crit = item["severity"] == "critical"
                        cur.execute(
                            """
                            INSERT INTO monitor_alerts
                                (server_id, rule_key, severity, title, message, is_active, email_sent, started_at, last_notified_at)
                            VALUES (%s, %s, %s, %s, %s, TRUE, %s, %s, %s)
                            """,
                            (
                                server_id,
                                rule_key,
                                item["severity"],
                                item["title"],
                                item["message"],
                                is_crit,
                                now,
                                now if is_crit else None,
                            ),
                        )
                        if is_crit:
                            emails_to_send.append(
                                (
                                    f"[KRİTİK] {item['title']}",
                                    f"UYOL Server Monitorinq — Kritik Xəbərdarlıq\n\n"
                                    f"Server: {server_name} ({server_id})\n"
                                    f"Vəziyyət: {item['title']}\n"
                                    f"Təfərrüat: {item['message']}\n"
                                    f"Vaxt (Bakı): {_format_baku(now)}\n\n"
                                    f"Canlı panel: {PUBLIC_ADMIN_BASE}/admin/servers",
                                )
                            )
                    else:
                        row = existing[rule_key]
                        escalated = row["severity"] != "critical" and item["severity"] == "critical"
                        cur.execute(
                            """
                            UPDATE monitor_alerts
                            SET severity = %s, title = %s, message = %s,
                                email_sent = CASE WHEN %s THEN TRUE ELSE email_sent END,
                                last_notified_at = CASE WHEN %s THEN %s ELSE last_notified_at END
                            WHERE id = %s
                            """,
                            (
                                item["severity"],
                                item["title"],
                                item["message"],
                                escalated,
                                escalated,
                                now,
                                row["id"],
                            ),
                        )
                        if escalated:
                            emails_to_send.append(
                                (
                                    f"[KRİTİK] {item['title']}",
                                    f"UYOL Server Monitorinq — Kritik Səviyyəyə Keçid\n\n"
                                    f"Server: {server_name} ({server_id})\n"
                                    f"Təfərrüat: {item['message']}\n"
                                    f"Vaxt (Bakı): {_format_baku(now)}\n\n"
                                    f"Canlı panel: {PUBLIC_ADMIN_BASE}/admin/servers",
                                )
                            )

                # Resolve cleared alerts
                for rule_key, row in existing.items():
                    if rule_key not in desired_map:
                        cur.execute(
                            """
                            UPDATE monitor_alerts
                            SET is_active = FALSE, resolved_at = %s
                            WHERE id = %s
                            """,
                            (now, row["id"]),
                        )
                        if row["severity"] == "critical" and row.get("email_sent"):
                            emails_to_send.append(
                                (
                                    f"[BƏRPA OLUNDU] {server_name} — {row['title']}",
                                    f"UYOL Server Monitorinq — Bərpa Bildirişi\n\n"
                                    f"Server: {server_name} ({server_id})\n"
                                    f"Həll olunan xəbərdarlıq: {row['title']}\n"
                                    f"Vaxt (Bakı): {_format_baku(now)}\n\n"
                                    f"Canlı panel: {PUBLIC_ADMIN_BASE}/admin/servers",
                                )
                            )
    except Exception as exc:
        logger.debug("_sync_alerts_in_db error: %s", exc)

    return emails_to_send


async def _dispatch_emails_bg(emails: List[Tuple[str, str]]) -> None:
    if not emails:
        return
    for subject, body in emails:
        await asyncio.to_thread(_send_alert_email_sync, subject, body)


# ---------------------------------------------------------------------------
# External Active Probes (HTTPS Latency, TLS SSL Expiry, TCP Ports)
# ---------------------------------------------------------------------------

def _check_ssl_days_left(hostname: str, port: int = 443) -> Dict[str, Any]:
    try:
        ctx = ssl.create_default_context()
        with socket.create_connection((hostname, port), timeout=5) as sock:
            with ctx.wrap_socket(sock, server_hostname=hostname) as ssock:
                cert = ssock.getpeercert()
                not_after = cert.get("notAfter")
                if not_after:
                    exp_dt = datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(
                        tzinfo=timezone.utc
                    )
                    days = (exp_dt - datetime.now(timezone.utc)).days
                    return {
                        "valid": days > 0,
                        "daysLeft": days,
                        "expiresAt": exp_dt.isoformat(),
                    }
    except Exception as exc:
        return {"valid": False, "daysLeft": None, "error": str(exc)[:120]}
    return {"valid": False, "daysLeft": None}


def _check_tcp_port(host: str, port: int) -> Dict[str, Any]:
    t0 = time.monotonic()
    try:
        with socket.create_connection((host, port), timeout=4):
            ms = round((time.monotonic() - t0) * 1000.0, 1)
            return {"ok": True, "latencyMs": ms}
    except Exception as exc:
        return {"ok": False, "latencyMs": None, "error": str(exc)[:100]}


async def run_external_probes() -> Dict[str, Dict[str, Any]]:
    settings = get_monitor_settings()
    ssl_warn_days = int(settings.get("sslWarnDays", 14))
    offline_seconds = int(settings.get("offlineSeconds", 30))
    now_iso = datetime.now(timezone.utc).isoformat()

    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, verify=True) as client:
        for srv in DEFAULT_SERVERS:
            sid = srv["serverId"]
            ep_results: List[Dict[str, Any]] = []
            latencies: List[float] = []

            for ep in srv.get("endpoints") or []:
                t0 = time.monotonic()
                try:
                    resp = await client.get(ep["url"])
                    ms = round((time.monotonic() - t0) * 1000.0, 1)
                    ok = resp.status_code < 500
                    if ok:
                        latencies.append(ms)
                    ep_results.append(
                        {
                            "label": ep["label"],
                            "url": ep["url"],
                            "ok": ok,
                            "statusCode": resp.status_code,
                            "latencyMs": ms,
                        }
                    )
                except Exception as exc:
                    ep_results.append(
                        {
                            "label": ep["label"],
                            "url": ep["url"],
                            "ok": False,
                            "statusCode": 0,
                            "latencyMs": None,
                            "error": str(exc)[:120],
                        }
                    )

            tcp_results: List[Dict[str, Any]] = []
            for tp in srv.get("tcpPorts") or []:
                r = await asyncio.to_thread(_check_tcp_port, tp["host"], tp["port"])
                tcp_results.append(
                    {
                        "label": tp["label"],
                        "host": tp["host"],
                        "port": tp["port"],
                        **r,
                    }
                )

            domain = srv.get("primaryDomain") or ""
            ssl_info = await asyncio.to_thread(_check_ssl_days_left, domain) if domain else {}
            avg_latency = round(sum(latencies) / len(latencies), 1) if latencies else None
            all_ok = all(e["ok"] for e in ep_results) and all(t["ok"] for t in tcp_results)

            probe_payload = {
                "checkedAt": now_iso,
                "allOk": all_ok,
                "avgLatencyMs": avg_latency,
                "ssl": ssl_info,
                "endpoints": ep_results,
                "tcpPorts": tcp_results,
            }
            _live_probes[sid] = probe_payload

            # Persist probe to DB
            try:
                with get_conn() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            UPDATE monitor_servers
                            SET last_probe = %s, updated_at = NOW()
                            WHERE server_id = %s
                            """,
                            (Json(probe_payload), sid),
                        )
            except Exception:
                pass

            # Evaluate probe-level & offline alerts
            probe_alerts: List[Dict[str, str]] = []
            days_left = ssl_info.get("daysLeft")
            if isinstance(days_left, int):
                if days_left <= 5:
                    probe_alerts.append(
                        {
                            "ruleKey": "ssl_expiry",
                            "severity": "critical",
                            "title": f"{srv['name']}: SSL sertifikatı {days_left} günə bitir ({domain})",
                            "message": f"{domain} SSL sertifikatının müddəti {days_left} gün sonra başa çatır.",
                        }
                    )
                elif days_left <= ssl_warn_days:
                    probe_alerts.append(
                        {
                            "ruleKey": "ssl_expiry",
                            "severity": "warning",
                            "title": f"{srv['name']}: SSL sertifikatına {days_left} gün qalıb ({domain})",
                            "message": f"{domain} SSL sertifikatını yeniləməyi yoxlayın.",
                        }
                    )

            down_eps = [e for e in ep_results if not e["ok"]]
            if down_eps:
                probe_alerts.append(
                    {
                        "ruleKey": "endpoint_down",
                        "severity": "critical",
                        "title": f"{srv['name']}: {down_eps[0]['label']} cavab vermir",
                        "message": f"URL: {down_eps[0]['url']} — {down_eps[0].get('error') or 'HTTP ' + str(down_eps[0].get('statusCode'))}",
                    }
                )

            # Check offline agent ONLY if agent has previously sent a heartbeat
            live_entry = _live_snapshots.get(sid)
            if live_entry and live_entry.get("receivedMono") is not None:
                age_sec = time.monotonic() - float(live_entry["receivedMono"])
                if age_sec > max(offline_seconds, 20):
                    probe_alerts.append(
                        {
                            "ruleKey": "server_offline",
                            "severity": "critical",
                            "title": f"{srv['name']}: Agent bağlantısı kəsildi ({int(age_sec)} san)",
                            "message": f"{srv['name']} serverindən son {int(age_sec)} saniyədir telemetriya daxil olmur.",
                        }
                    )

            emails = _sync_alerts_in_db(
                sid,
                srv["name"],
                probe_alerts,
                ["ssl_expiry", "endpoint_down", "server_offline"],
            )
            if emails:
                asyncio.create_task(_dispatch_emails_bg(emails))

    return _live_probes


def prune_old_metric_points() -> int:
    settings = get_monitor_settings()
    days = max(1, min(90, int(settings.get("retentionDays", 7))))
    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "DELETE FROM monitor_metric_points WHERE recorded_at < NOW() - (%s || ' days')::INTERVAL",
                    (str(days),),
                )
                return cur.rowcount or 0
    except Exception as exc:
        logger.debug("prune_old_metric_points error: %s", exc)
        return 0


async def monitoring_background_loop() -> None:
    """Runs external HTTPS/SSL probes every 30s and prunes >7d history hourly."""
    last_prune = 0.0
    await asyncio.sleep(3)
    while True:
        try:
            await run_external_probes()
            now = time.monotonic()
            if now - last_prune >= 3600:
                await asyncio.to_thread(prune_old_metric_points)
                last_prune = now
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("monitoring_background_loop error: %s", exc)
        await asyncio.sleep(30)


# ---------------------------------------------------------------------------
# Summary & Detail Builders
# ---------------------------------------------------------------------------

def _get_active_alerts_map() -> Tuple[List[Dict[str, Any]], Dict[str, List[Dict[str, Any]]]]:
    all_active: List[Dict[str, Any]] = []
    by_srv: Dict[str, List[Dict[str, Any]]] = {}
    try:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT id, server_id, rule_key, severity, title, message,
                           is_active, email_sent, started_at, resolved_at
                    FROM monitor_alerts
                    WHERE is_active = TRUE
                    ORDER BY CASE WHEN severity = 'critical' THEN 0 ELSE 1 END, started_at DESC
                    """
                )
                for row in cur.fetchall():
                    item = {
                        "id": row["id"],
                        "serverId": row["server_id"],
                        "ruleKey": row["rule_key"],
                        "severity": row["severity"],
                        "title": row["title"],
                        "message": row["message"],
                        "isActive": row["is_active"],
                        "emailSent": row["email_sent"],
                        "startedAt": row["started_at"].isoformat() if row.get("started_at") else None,
                        "resolvedAt": row["resolved_at"].isoformat() if row.get("resolved_at") else None,
                    }
                    all_active.append(item)
                    by_srv.setdefault(row["server_id"], []).append(item)
    except Exception:
        pass
    return all_active, by_srv


def build_monitoring_summary() -> Dict[str, Any]:
    settings = get_monitor_settings()
    offline_sec = max(20, int(settings.get("offlineSeconds", 30)))
    active_alerts, alerts_by_srv = _get_active_alerts_map()

    all_server_ids: List[str] = [s["serverId"] for s in DEFAULT_SERVERS]
    for extra_id in sorted(_live_snapshots.keys()):
        if extra_id not in all_server_ids:
            all_server_ids.append(extra_id)

    servers_out: List[Dict[str, Any]] = []
    online_agents = 0
    total_containers = 0
    running_containers = 0
    latencies: List[float] = []

    for sid in all_server_ids:
        meta = DEFAULT_SERVERS_MAP.get(sid) or {
            "serverId": sid,
            "name": (_live_snapshots.get(sid, {}).get("snapshot") or {}).get("serverName") or sid,
            "role": "Custom Server",
            "primaryDomain": "",
        }
        live_entry = _live_snapshots.get(sid)
        snap = live_entry.get("snapshot") if live_entry else None
        probe = _live_probes.get(sid) or {}
        srv_alerts = alerts_by_srv.get(sid, [])

        last_seen_sec: Optional[int] = None
        agent_connected = False
        if live_entry and live_entry.get("receivedMono") is not None:
            age = max(0, int(time.monotonic() - float(live_entry["receivedMono"])))
            last_seen_sec = age
            agent_connected = age <= offline_sec

        if agent_connected:
            online_agents += 1

        containers = (snap or {}).get("containers") or []
        c_total = len(containers)
        c_running = sum(1 for c in containers if str(c.get("state") or "").lower() == "running")
        total_containers += c_total
        running_containers += c_running

        if isinstance(probe.get("avgLatencyMs"), (int, float)):
            latencies.append(float(probe["avgLatencyMs"]))

        disks = (snap or {}).get("disks") or []
        root_disk = next((d for d in disks if d.get("mount") == "/"), disks[0] if disks else None)

        has_crit = any(a["severity"] == "critical" for a in srv_alerts)
        has_warn = any(a["severity"] == "warning" for a in srv_alerts)

        if not snap:
            # Agent not installed yet — rely on external probe
            if probe.get("allOk") is False:
                status = "critical"
            elif probe.get("checkedAt"):
                status = "awaiting_agent"
            else:
                status = "awaiting_agent"
        elif not agent_connected:
            status = "offline"
        elif has_crit:
            status = "critical"
        elif has_warn:
            status = "warning"
        else:
            status = "healthy"

        servers_out.append(
            {
                "serverId": sid,
                "name": meta["name"],
                "role": meta["role"],
                "primaryDomain": meta.get("primaryDomain") or "",
                "status": status,
                "agentConnected": agent_connected,
                "lastSeenAt": live_entry.get("receivedAt") if live_entry else None,
                "lastSeenSecondsAgo": last_seen_sec,
                "host": (snap or {}).get("host"),
                "cpu": (snap or {}).get("cpu"),
                "memory": (snap or {}).get("memory"),
                "rootDisk": root_disk,
                "disks": disks,
                "diskIo": (snap or {}).get("diskIo"),
                "network": (snap or {}).get("network"),
                "processes": (snap or {}).get("processes") or [],
                "containers": containers,
                "services": (snap or {}).get("services") or [],
                "containersRunning": c_running,
                "containersTotal": c_total,
                "probe": probe,
                "activeAlerts": srv_alerts,
            }
        )

    crit_count = sum(1 for a in active_alerts if a["severity"] == "critical")
    warn_count = sum(1 for a in active_alerts if a["severity"] == "warning")
    offline_count = sum(1 for s in servers_out if s["status"] == "offline")

    overall_status = (
        "critical"
        if (crit_count > 0 or offline_count > 0)
        else "warning"
        if warn_count > 0
        else "healthy"
    )

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "overallStatus": overall_status,
        "totals": {
            "serversTotal": len(servers_out),
            "agentsOnline": online_agents,
            "containersRunning": running_containers,
            "containersTotal": total_containers,
            "criticalAlerts": crit_count,
            "warningAlerts": warn_count,
            "activeAlerts": len(active_alerts),
            "avgHttpLatencyMs": round(sum(latencies) / len(latencies), 1) if latencies else None,
        },
        "servers": servers_out,
        "activeAlerts": active_alerts[:30],
    }


def query_server_history(server_id: str, range_key: str = "1h") -> List[Dict[str, Any]]:
    range_spec: Dict[str, Tuple[str, int]] = {
        "15m": ("15 minutes", 30),
        "1h": ("1 hour", 60),
        "6h": ("6 hours", 180),
        "24h": ("24 hours", 600),
        "7d": ("7 days", 3600),
    }
    interval_sql, bucket_sec = range_spec.get(range_key, ("1 hour", 60))

    try:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    f"""
                    SELECT
                        to_timestamp(floor(extract(epoch from recorded_at) / %s) * %s) AS bucket,
                        ROUND(AVG(cpu_pct)::numeric, 1) AS cpu_pct,
                        ROUND(AVG(ram_pct)::numeric, 1) AS ram_pct,
                        ROUND(AVG(disk_pct)::numeric, 1) AS disk_pct,
                        ROUND(AVG(load_1m)::numeric, 2) AS load_1m,
                        ROUND(AVG(net_rx_kbps)::numeric, 1) AS net_rx_kbps,
                        ROUND(AVG(net_tx_kbps)::numeric, 1) AS net_tx_kbps,
                        ROUND(AVG(disk_read_kbps)::numeric, 1) AS disk_read_kbps,
                        ROUND(AVG(disk_write_kbps)::numeric, 1) AS disk_write_kbps,
                        ROUND(AVG(http_latency_ms)::numeric, 1) AS http_latency_ms
                    FROM monitor_metric_points
                    WHERE server_id = %s
                      AND recorded_at >= NOW() - INTERVAL '{interval_sql}'
                    GROUP BY bucket
                    ORDER BY bucket ASC
                    """,
                    (bucket_sec, bucket_sec, server_id),
                )
                points: List[Dict[str, Any]] = []
                for row in cur.fetchall():
                    b = row["bucket"]
                    points.append(
                        {
                            "ts": b.isoformat() if b else None,
                            "label": b.astimezone(BAKU_TZ).strftime(
                                "%d %b %H:%M" if range_key == "7d" else "%H:%M"
                            )
                            if b
                            else "",
                            "cpuPct": float(row["cpu_pct"] or 0),
                            "ramPct": float(row["ram_pct"] or 0),
                            "diskPct": float(row["disk_pct"] or 0),
                            "load1m": float(row["load_1m"] or 0),
                            "netRxKbps": float(row["net_rx_kbps"] or 0),
                            "netTxKbps": float(row["net_tx_kbps"] or 0),
                            "diskReadKbps": float(row["disk_read_kbps"] or 0),
                            "diskWriteKbps": float(row["disk_write_kbps"] or 0),
                            "httpLatencyMs": float(row["http_latency_ms"])
                            if row["http_latency_ms"] is not None
                            else None,
                        }
                    )
                return points
    except Exception as exc:
        logger.debug("query_server_history error: %s", exc)
        return []


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class MonitorSettingsUpdate(BaseModel):
    alertEmails: Optional[str] = None
    emailAlertsEnabled: Optional[bool] = None
    cpuWarn: Optional[float] = Field(default=None, ge=30, le=99)
    cpuCrit: Optional[float] = Field(default=None, ge=40, le=100)
    ramWarn: Optional[float] = Field(default=None, ge=30, le=99)
    ramCrit: Optional[float] = Field(default=None, ge=40, le=100)
    diskWarn: Optional[float] = Field(default=None, ge=30, le=99)
    diskCrit: Optional[float] = Field(default=None, ge=40, le=100)
    offlineSeconds: Optional[int] = Field(default=None, ge=15, le=600)
    sslWarnDays: Optional[int] = Field(default=None, ge=1, le=60)
    retentionDays: Optional[int] = Field(default=None, ge=1, le=90)
    smtpHost: Optional[str] = None
    smtpPort: Optional[int] = Field(default=None, ge=1, le=65535)
    smtpUser: Optional[str] = None
    smtpPassword: Optional[str] = None


class TestAlertEmailInput(BaseModel):
    toEmail: Optional[str] = None
    smtpHost: Optional[str] = None
    smtpPort: Optional[int] = None
    smtpUser: Optional[str] = None
    smtpPassword: Optional[str] = None


# ---------------------------------------------------------------------------
# FastAPI Router Factory
# ---------------------------------------------------------------------------

def create_monitoring_router(
    get_current_admin_dep: Callable,
) -> APIRouter:
    router = APIRouter()

    def _require_super_admin(profile: Dict[str, Any] = Depends(get_current_admin_dep)) -> Dict[str, Any]:
        roles = [str(r).upper() for r in (profile.get("roles") or [])]
        if "SUPER_ADMIN" not in roles:
            raise HTTPException(
                status_code=403,
                detail="Server monitorinqi yalnız Super Admin üçün əlçatandır",
            )
        return profile

    # 1. Agent Telemetry Ingest (authenticated via X-Monitor-Token)
    @router.post("/tasks-api/monitoring/ingest")
    async def ingest_server_snapshot(
        payload: Dict[str, Any],
        x_monitor_token: Optional[str] = Header(default=None, alias="X-Monitor-Token"),
    ):
        _verify_ingest_token(x_monitor_token)

        sid = str(payload.get("serverId") or "").strip().lower()
        if not SERVER_ID_RE.match(sid):
            raise HTTPException(status_code=400, detail="Yanlış serverId formatı (a-z, 0-9, -, _)")

        meta = DEFAULT_SERVERS_MAP.get(sid)
        display_name = (
            (meta["name"] if meta else None)
            or str(payload.get("serverName") or sid).strip()[:120]
        )

        now_dt = datetime.now(timezone.utc)
        now_mono = time.monotonic()

        _live_snapshots[sid] = {
            "snapshot": payload,
            "receivedAt": now_dt.isoformat(),
            "receivedMono": now_mono,
        }

        cpu_pct = float((payload.get("cpu") or {}).get("percent") or 0)
        load_1m = float((payload.get("cpu") or {}).get("load1") or 0)
        ram_pct = float((payload.get("memory") or {}).get("percent") or 0)
        disks = payload.get("disks") or []
        root_disk = next((d for d in disks if d.get("mount") == "/"), disks[0] if disks else {})
        disk_pct = float((root_disk or {}).get("percent") or 0)
        net = payload.get("network") or {}
        disk_io = payload.get("diskIo") or {}
        containers = payload.get("containers") or []
        c_total = len(containers)
        c_running = sum(1 for c in containers if str(c.get("state") or "").lower() == "running")
        probe_latency = (_live_probes.get(sid) or {}).get("avgLatencyMs")

        # Update latest snapshot in DB & insert metric history point every 30s
        should_insert_point = (now_mono - _last_db_point_ts.get(sid, 0.0)) >= 28.0
        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO monitor_servers (server_id, display_name, role_tag, primary_domain, last_seen_at, last_snapshot, updated_at)
                        VALUES (%s, %s, %s, %s, %s, %s, NOW())
                        ON CONFLICT (server_id) DO UPDATE SET
                            last_seen_at = EXCLUDED.last_seen_at,
                            last_snapshot = EXCLUDED.last_snapshot,
                            updated_at = NOW()
                        """,
                        (
                            sid,
                            display_name,
                            meta["role"] if meta else "Custom Server",
                            meta["primaryDomain"] if meta else "",
                            now_dt,
                            Json(payload),
                        ),
                    )
                    if should_insert_point:
                        cur.execute(
                            """
                            INSERT INTO monitor_metric_points (
                                server_id, recorded_at, cpu_pct, ram_pct, disk_pct, load_1m,
                                net_rx_kbps, net_tx_kbps, disk_read_kbps, disk_write_kbps,
                                containers_running, containers_total, http_latency_ms
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                            """,
                            (
                                sid,
                                now_dt,
                                cpu_pct,
                                ram_pct,
                                disk_pct,
                                load_1m,
                                float(net.get("rxKbps") or 0),
                                float(net.get("txKbps") or 0),
                                float(disk_io.get("readKbps") or 0),
                                float(disk_io.get("writeKbps") or 0),
                                c_running,
                                c_total,
                                float(probe_latency) if isinstance(probe_latency, (int, float)) else None,
                            ),
                        )
                        _last_db_point_ts[sid] = now_mono
        except Exception as exc:
            logger.warning("Monitor ingest DB write failed for %s: %s", sid, exc)

        # Evaluate resource & container alerts (+ auto-resolve server_offline)
        settings = get_monitor_settings()
        desired = evaluate_snapshot_alerts(sid, display_name, payload, settings)
        emails = _sync_alerts_in_db(
            sid,
            display_name,
            desired,
            ["cpu_high", "ram_high", "disk_high", "container_down", "server_offline"],
        )
        if emails:
            asyncio.create_task(_dispatch_emails_bg(emails))

        return {"ok": True, "serverId": sid, "recordedAt": now_dt.isoformat()}

    # 2. Agent Script & Dual Installer Download (Docker / systemd)
    @router.get("/tasks-api/monitoring/agent.py", response_class=PlainTextResponse)
    async def download_agent_py(
        token: Optional[str] = Query(default=None),
        x_monitor_token: Optional[str] = Header(default=None, alias="X-Monitor-Token"),
    ):
        _verify_ingest_token(x_monitor_token or token)
        return PlainTextResponse(AGENT_PY_SOURCE, media_type="text/x-python")

    @router.get("/tasks-api/monitoring/install.sh", response_class=PlainTextResponse)
    async def download_install_sh(
        server_id: str = Query(..., min_length=2, max_length=40),
        mode: str = Query(default="auto", pattern="^(auto|docker|systemd)$"),
        interval: int = Query(default=5, ge=2, le=60),
        token: Optional[str] = Query(default=None),
        x_monitor_token: Optional[str] = Header(default=None, alias="X-Monitor-Token"),
    ):
        tok = (x_monitor_token or token or "").strip()
        _verify_ingest_token(tok)

        clean_sid = server_id.strip().lower()
        if not SERVER_ID_RE.match(clean_sid):
            raise HTTPException(status_code=400, detail="Yanlış server_id")

        meta = DEFAULT_SERVERS_MAP.get(clean_sid)
        safe_name = (meta["name"] if meta else clean_sid).replace('"', "").replace("'", "")

        script = build_install_script(
            ingest_url=f"{PUBLIC_ADMIN_BASE}/tasks-api/monitoring/ingest",
            agent_url=f"{PUBLIC_ADMIN_BASE}/tasks-api/monitoring/agent.py",
            token=tok,
            server_id=clean_sid,
            server_name=safe_name,
            mode=mode,
            interval_seconds=interval,
        )
        return PlainTextResponse(script, media_type="text/x-shellscript")

    # 3. SuperAdmin Summary (Topbar status indicator + 4-server live grid)
    @router.get("/tasks-api/monitoring/summary")
    async def get_monitoring_summary(_admin=Depends(_require_super_admin)):
        return build_monitoring_summary()

    # 4. SuperAdmin Server Detail + 7-Day Historical Charts
    @router.get("/tasks-api/monitoring/servers/{server_id}")
    async def get_server_detail(
        server_id: str,
        range_key: str = Query(default="1h", alias="range", pattern="^(15m|1h|6h|24h|7d)$"),
        _admin=Depends(_require_super_admin),
    ):
        sid = server_id.strip().lower()
        summary = build_monitoring_summary()
        srv = next((s for s in summary["servers"] if s["serverId"] == sid), None)
        if not srv:
            raise HTTPException(status_code=404, detail=f"Server tapılmadı: {sid}")
        history = await asyncio.to_thread(query_server_history, sid, range_key)
        return {
            "server": srv,
            "range": range_key,
            "history": history,
            "generatedAt": summary["generatedAt"],
        }

    # 5. Real-Time SSE Stream (pushes live snapshots every 3 seconds)
    @router.get("/tasks-api/monitoring/stream")
    async def stream_monitoring(
        request: Request,
        token: Optional[str] = Query(default=None),
        authorization: Optional[str] = Header(default=None),
    ):
        raw_tok = ""
        if authorization and authorization.lower().startswith("bearer "):
            raw_tok = authorization.split(" ", 1)[1].strip()
        elif token:
            raw_tok = token.strip()

        if not raw_tok:
            raise HTTPException(status_code=401, detail="SSE bağlantısı üçün etibarlı Super Admin tokeni tələb olunur")
        profile = await get_current_admin_dep(
            authorization=f"Bearer {raw_tok}",
            x_accounts_authorization=None,
        )
        roles = [str(r).upper() for r in (profile.get("roles") or [])]
        if "SUPER_ADMIN" not in roles:
            raise HTTPException(status_code=403, detail="Yalnız Super Admin icazəlidir")

        async def _event_gen():
            try:
                while True:
                    if await request.is_disconnected():
                        break
                    data = build_monitoring_summary()
                    yield f"event: summary\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"
                    await asyncio.sleep(3)
            except asyncio.CancelledError:
                return

        return StreamingResponse(
            _event_gen(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    # 6. Alert History Log
    @router.get("/tasks-api/monitoring/alerts")
    async def list_monitoring_alerts(
        activeOnly: bool = Query(default=False),
        serverId: Optional[str] = Query(default=None),
        limit: int = Query(default=100, ge=1, le=500),
        _admin=Depends(_require_super_admin),
    ):
        clauses = []
        params: List[Any] = []
        if activeOnly:
            clauses.append("is_active = TRUE")
        if serverId:
            clauses.append("server_id = %s")
            params.append(serverId.strip().lower())
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit)

        items: List[Dict[str, Any]] = []
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    f"""
                    SELECT id, server_id, rule_key, severity, title, message,
                           is_active, email_sent, started_at, resolved_at
                    FROM monitor_alerts
                    {where_sql}
                    ORDER BY is_active DESC, started_at DESC
                    LIMIT %s
                    """,
                    params,
                )
                for row in cur.fetchall():
                    items.append(
                        {
                            "id": row["id"],
                            "serverId": row["server_id"],
                            "ruleKey": row["rule_key"],
                            "severity": row["severity"],
                            "title": row["title"],
                            "message": row["message"],
                            "isActive": row["is_active"],
                            "emailSent": row["email_sent"],
                            "startedAt": row["started_at"].isoformat() if row.get("started_at") else None,
                            "resolvedAt": row["resolved_at"].isoformat() if row.get("resolved_at") else None,
                        }
                    )
        return {"total": len(items), "alerts": items}

    # 7. Trigger Immediate External HTTPS/SSL Probe
    @router.post("/tasks-api/monitoring/probe-now")
    async def trigger_probe_now(_admin=Depends(_require_super_admin)):
        await run_external_probes()
        return build_monitoring_summary()

    # 8. Monitoring Settings + Ready-to-Copy Install Commands for All 4 Servers
    @router.get("/tasks-api/monitoring/settings")
    async def get_settings_endpoint(_admin=Depends(_require_super_admin)):
        tok = get_monitor_ingest_token()
        cfg = get_monitor_settings()
        install_commands = []
        for srv in DEFAULT_SERVERS:
            sid = srv["serverId"]
            q_tok = quote(tok, safe="")
            base_url = f"{PUBLIC_ADMIN_BASE}/tasks-api/monitoring/install.sh?token={q_tok}&server_id={sid}"
            install_commands.append(
                {
                    "serverId": sid,
                    "name": srv["name"],
                    "primaryDomain": srv["primaryDomain"],
                    "autoCommand": f'curl -fsSL "{base_url}&mode=auto" | sudo bash',
                    "dockerCommand": f'curl -fsSL "{base_url}&mode=docker" | sudo bash',
                    "systemdCommand": f'curl -fsSL "{base_url}&mode=systemd" | sudo bash',
                }
            )
        return {
            "settings": cfg,
            "agentVersion": AGENT_VERSION,
            "ingestUrl": f"{PUBLIC_ADMIN_BASE}/tasks-api/monitoring/ingest",
            "ingestToken": tok,
            "tokenManagedByEnv": bool(os.getenv("MONITOR_INGEST_TOKEN", "").strip()),
            "installCommands": install_commands,
        }

    @router.patch("/tasks-api/monitoring/settings")
    async def update_settings_endpoint(
        body: MonitorSettingsUpdate,
        _admin=Depends(_require_super_admin),
    ):
        updates: List[str] = []
        params: List[Any] = []
        mapping = [
            ("alertEmails", "alert_emails"),
            ("emailAlertsEnabled", "email_alerts_enabled"),
            ("cpuWarn", "cpu_warn"),
            ("cpuCrit", "cpu_crit"),
            ("ramWarn", "ram_warn"),
            ("ramCrit", "ram_crit"),
            ("diskWarn", "disk_warn"),
            ("diskCrit", "disk_crit"),
            ("offlineSeconds", "offline_seconds"),
            ("sslWarnDays", "ssl_warn_days"),
            ("retentionDays", "retention_days"),
            ("smtpHost", "smtp_host"),
            ("smtpPort", "smtp_port"),
            ("smtpUser", "smtp_user"),
        ]
        for field_name, col_name in mapping:
            val = getattr(body, field_name)
            if val is not None:
                updates.append(f"{col_name} = %s")
                params.append(val)

        if body.smtpPassword is not None and body.smtpPassword.strip():
            enc = _fernet.encrypt(body.smtpPassword.strip().encode("utf-8")).decode("utf-8")
            updates.append("smtp_pass_enc = %s")
            params.append(enc)

        if updates:
            updates.append("updated_at = NOW()")
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        f"UPDATE monitor_settings SET {', '.join(updates)} WHERE id = 1",
                        params,
                    )
        return {"ok": True, "settings": get_monitor_settings()}

    @router.post("/tasks-api/monitoring/test-email")
    async def send_test_alert_email(
        body: TestAlertEmailInput,
        _admin=Depends(_require_super_admin),
    ):
        recipients = [body.toEmail.strip()] if (body.toEmail and "@" in body.toEmail) else None
        overrides = {
            k: v
            for k, v in {
                "smtpHost": body.smtpHost,
                "smtpPort": body.smtpPort,
                "smtpUser": body.smtpUser,
                "smtpPassword": body.smtpPassword,
            }.items()
            if v is not None and str(v).strip() != ""
        }
        ok, detail = await asyncio.to_thread(
            _send_alert_email_sync,
            "[TEST] UYOL Real-Time Server Monitorinq E-poçt Bildirişi",
            f"Salam!\n\nBu mesaj UYOL Admin Panel Real-Time Server Monitorinq sisteminin kritik e-poçt bildiriş kanalını yoxlamaq üçün göndərildi.\n"
            f"Vaxt (Bakı): {_format_baku(datetime.now(timezone.utc))}\n"
            f"Panel: {PUBLIC_ADMIN_BASE}/admin/servers",
            recipients,
            overrides or None,
        )
        if not ok:
            raise HTTPException(status_code=400, detail=detail)
        return {"ok": True, "message": detail}

    @router.post("/tasks-api/monitoring/rotate-token")
    async def rotate_token_endpoint(_admin=Depends(_require_super_admin)):
        new_tok = rotate_monitor_ingest_token()
        return {"ok": True, "ingestToken": new_tok}

    return router
