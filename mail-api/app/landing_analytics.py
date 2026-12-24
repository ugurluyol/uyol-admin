import hashlib
import logging
import os
import re
import socket
import threading
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from psycopg2.extras import RealDictCursor

from .cache import stats_cache
from .db import get_conn
from .stats_router import (
    BAKU_TZ,
    CACHE_TTL,
    bucket_key_str,
    calc_delta_pct,
    format_bucket_label,
    generate_buckets,
    parse_date_range,
    sql_bucket_expr_tz,
)

logger = logging.getLogger("uyol-landing-analytics")

ALLOWED_ORIGINS = {
    o.strip().rstrip("/")
    for o in os.getenv(
        "LANDING_CORS_ORIGINS",
        "https://uyol.app,https://www.uyol.app,https://logistics.uyol.app",
    ).split(",")
    if o.strip()
}


def normalize_site_host(raw: Optional[str] = None, origin: Optional[str] = None) -> str:
    """Normalize site host to canonical domain (uyol.app | logistics.uyol.app)."""
    candidate = (raw or "").strip().lower()
    if not candidate and origin:
        try:
            candidate = (urlparse(origin).hostname or "").strip().lower()
        except Exception:
            candidate = ""
    if "://" in candidate:
        try:
            candidate = (urlparse(candidate).hostname or "").strip().lower()
        except Exception:
            pass
    candidate = candidate.split(":")[0].strip(".")
    if candidate.startswith("www."):
        candidate = candidate[4:]
    if candidate == "logistics.uyol.app":
        return "logistics.uyol.app"
    if candidate in ("uyol.app", ""):
        return "uyol.app"
    return candidate[:120]


def add_business_days_baku(days: int = 2, now_utc: Optional[datetime] = None) -> str:
    """Compute YYYY-MM-DD N business days ahead in Asia/Baku timezone."""
    dt = (now_utc or datetime.now(timezone.utc)).astimezone(BAKU_TZ).date()
    added = 0
    while added < days:
        dt = dt + timedelta(days=1)
        if dt.weekday() < 5:
            added += 1
    return dt.isoformat()
ANALYTICS_SALT_SECRET = os.getenv("ANALYTICS_SALT_SECRET", "uyol-privacy-analytics-salt-2026")
GEOIP_DB_PATH = os.getenv("GEOIP_DB_PATH", "")
VERIFY_BOT_RDNS = os.getenv("VERIFY_BOT_RDNS", "false").lower() == "true"

# Optional MaxMind GeoLite2 reader (gracefully disabled if file or library not installed)
_geoip_reader = None
if GEOIP_DB_PATH and os.path.exists(GEOIP_DB_PATH):
    try:
        import geoip2.database  # type: ignore

        _geoip_reader = geoip2.database.Reader(GEOIP_DB_PATH)
        logger.info("Loaded MaxMind GeoIP DB from %s", GEOIP_DB_PATH)
    except Exception as exc:
        logger.warning("Could not load GeoIP DB %s: %s", GEOIP_DB_PATH, exc)

# ---------------------------------------------------------------------------
# Bot / AI Agent / Human Classifier (probabilistic, unit-tested)
# ---------------------------------------------------------------------------

VERIFIED_BOT_PATTERNS: List[Tuple[str, re.Pattern, Tuple[str, ...]]] = [
    ("Googlebot", re.compile(r"googlebot|google-inspectiontool|adsbot-google|mediapartners-google", re.I), (".googlebot.com", ".google.com")),
    ("Bingbot", re.compile(r"bingbot|adidxbot|bingpreview", re.I), (".search.msn.com",)),
    ("YandexBot", re.compile(r"yandexbot|yandeximages|yandexmobilebot", re.I), (".yandex.ru", ".yandex.net", ".yandex.com")),
    ("DuckDuckBot", re.compile(r"duckduckbot|duckduckgo-favicons", re.I), ()),
    ("Applebot", re.compile(r"applebot(?!-extended)", re.I), (".applebot.apple.com",)),
    ("Baiduspider", re.compile(r"baiduspider", re.I), (".baidu.com", ".baidu.jp")),
    ("Yahoo Slurp", re.compile(r"yahoo!\s*slurp", re.I), ()),
]

AI_AGENT_PATTERNS: List[Tuple[str, re.Pattern]] = [
    ("GPTBot", re.compile(r"gptbot", re.I)),
    ("OAI-SearchBot", re.compile(r"oai-searchbot", re.I)),
    ("ChatGPT-User", re.compile(r"chatgpt-user", re.I)),
    ("ClaudeBot", re.compile(r"claudebot|claude-web|anthropic-ai", re.I)),
    ("PerplexityBot", re.compile(r"perplexitybot|perplexity-user", re.I)),
    ("Google-Extended", re.compile(r"google-extended", re.I)),
    ("Applebot-Extended", re.compile(r"applebot-extended", re.I)),
    ("Meta-ExternalAgent", re.compile(r"meta-externalagent|meta-externalfetcher|facebookbot", re.I)),
    ("Bytespider", re.compile(r"bytespider", re.I)),
    ("CCBot", re.compile(r"ccbot", re.I)),
    ("Cohere-AI", re.compile(r"cohere-ai", re.I)),
    ("Amazonbot", re.compile(r"amazonbot", re.I)),
    ("YouBot", re.compile(r"youbot", re.I)),
    ("MistralAI", re.compile(r"mistralai-user", re.I)),
]

OTHER_BOT_PATTERNS: List[Tuple[str, re.Pattern]] = [
    ("Headless/Automation", re.compile(r"headlesschrome|phantomjs|selenium|playwright|puppeteer|webdriver", re.I)),
    ("HTTP Client", re.compile(r"^(curl|wget|python-requests|python-urllib|httpx|aiohttp|axios|go-http-client|java/|okhttp|node-fetch|undici|libwww|scrapy|postman)", re.I)),
    ("SEO/Monitor Bot", re.compile(r"ahrefsbot|semrushbot|mj12bot|dotbot|petalbot|uptimerobot|pingdom|statuscake|datadog|newrelic|site24x7|screaming frog|lighthouse|pagespeed", re.I)),
    ("Social Preview", re.compile(r"facebookexternalhit|twitterbot|linkedinbot|telegrambot|whatsapp|slackbot|discordbot|viber|skypeuripreview", re.I)),
    ("Generic Bot", re.compile(r"bot\b|crawler|spider|scraper|archiver|fetcher|indexer", re.I)),
]

BROWSER_UA_RE = re.compile(r"mozilla/5\.0.*(chrome|safari|firefox|edg|opr|opera)", re.I)

AZ_CITY_NORM = {
    "baku": "Bakı",
    "baki": "Bakı",
    "ganja": "Gəncə",
    "ganca": "Gəncə",
    "sumqayit": "Sumqayıt",
    "sumgait": "Sumqayıt",
    "mingachevir": "Mingəçevir",
    "mingecevir": "Mingəçevir",
    "lankaran": "Lənkəran",
    "shaki": "Şəki",
    "sheki": "Şəki",
    "nakhchivan": "Naxçıvan",
    "shirvan": "Şirvan",
    "yevlakh": "Yevlax",
    "khirdalan": "Abşeron",
    "xirdalan": "Abşeron",
    "absheron": "Abşeron",
    "quba": "Quba",
    "guba": "Quba",
    "gabala": "Qəbələ",
    "qabala": "Qəbələ",
    "khachmaz": "Xaçmaz",
    "shamakhi": "Şamaxı",
    "shamkir": "Şəmkir",
    "barda": "Bərdə",
    "agdam": "Ağdam",
    "shusha": "Şuşa",
    "masalli": "Masallı",
    "jalilabad": "Cəlilabad",
    "salyan": "Salyan",
    "sabirabad": "Sabirabad",
    "tovuz": "Tovuz",
    "qazakh": "Qazax",
    "zagatala": "Zaqatala",
    "astara": "Astara",
    "ismayilli": "İsmayıllı",
    "goychay": "Göyçay",
    "kurdamir": "Kürdəmir",
}


def verify_bot_rdns(ip: str, allowed_suffixes: Tuple[str, ...]) -> bool:
    if not VERIFY_BOT_RDNS or not ip or not allowed_suffixes:
        return False
    try:
        old_to = socket.getdefaulttimeout()
        socket.setdefaulttimeout(0.4)
        try:
            host, _, _ = socket.gethostbyaddr(ip)
            host_l = host.lower().rstrip(".")
            if any(host_l.endswith(sfx) for sfx in allowed_suffixes):
                addrs = socket.getaddrinfo(host_l, None)
                return any(a[4][0] == ip for a in addrs)
        finally:
            socket.setdefaulttimeout(old_to)
    except Exception:
        return False
    return False


def classify_visitor(
    user_agent: str,
    *,
    is_client_js: bool = False,
    has_interaction: bool = False,
    client_ip: str = "",
) -> Tuple[str, float, Optional[str]]:
    """
    Classify visitor into (visitor_type, confidence, bot_name).
    visitor_type in: 'human' | 'verified_bot' | 'ai_agent' | 'other_bot' | 'unknown'
    """
    ua = (user_agent or "").strip()
    if not ua:
        return ("other_bot", 0.85, "Empty UA")

    # 1. AI Agents & Crawlers (check before generic/verified bots because of Applebot-Extended etc.)
    for name, pat in AI_AGENT_PATTERNS:
        if pat.search(ua):
            return ("ai_agent", 0.95, name)

    # 2. Verified Search Engine Bots
    for name, pat, rdns_suffixes in VERIFIED_BOT_PATTERNS:
        if pat.search(ua):
            rdns_ok = verify_bot_rdns(client_ip, rdns_suffixes)
            return ("verified_bot", 0.99 if rdns_ok else 0.92, name)

    # 3. Other Bots / Scrapers / Headless
    for name, pat in OTHER_BOT_PATTERNS:
        if pat.search(ua):
            return ("other_bot", 0.90, name)

    # 4. Client-side JS signal (real browser execution)
    if is_client_js:
        if has_interaction:
            return ("human", 0.96, None)
        return ("human", 0.82, None)

    # 5. Server hit only: looks like a browser UA, no JS beacon received yet -> unknown
    if BROWSER_UA_RE.search(ua):
        return ("unknown", 0.45, None)

    return ("other_bot", 0.75, "Non-browser UA")


def parse_ua_details(user_agent: str, visitor_type: str) -> Tuple[str, str, str]:
    """Return (device_type, os_name, browser_name)."""
    if visitor_type in ("verified_bot", "ai_agent", "other_bot"):
        return ("bot", "Bot", "Bot")
    ua = user_agent or ""
    ual = ua.lower()

    # Device
    if "ipad" in ual or "tablet" in ual or ("android" in ual and "mobile" not in ual):
        device = "tablet"
    elif any(k in ual for k in ("iphone", "ipod", "android", "mobile", "windows phone")):
        device = "mobile"
    elif any(k in ual for k in ("windows nt", "macintosh", "linux", "x11", "cros")):
        device = "desktop"
    else:
        device = "unknown"

    # OS
    if "iphone" in ual or "ipad" in ual or "ipod" in ual:
        os_name = "iOS"
    elif "android" in ual:
        os_name = "Android"
    elif "windows" in ual:
        os_name = "Windows"
    elif "mac os x" in ual or "macintosh" in ual:
        os_name = "macOS"
    elif "linux" in ual:
        os_name = "Linux"
    else:
        os_name = "Digər"

    # Browser
    if "edg/" in ual or "edga/" in ual or "edgios/" in ual:
        browser = "Edge"
    elif "opr/" in ual or "opera" in ual:
        browser = "Opera"
    elif "yabrowser" in ual:
        browser = "Yandex"
    elif "samsungbrowser" in ual:
        browser = "Samsung Internet"
    elif "firefox" in ual or "fxios" in ual:
        browser = "Firefox"
    elif "chrome" in ual or "crios" in ual:
        browser = "Chrome"
    elif "safari" in ual:
        browser = "Safari"
    else:
        browser = "Digər"

    return (device, os_name, browser)


def parse_primary_language(accept_language: Optional[str]) -> str:
    if not accept_language:
        return "Naməlum"
    first = accept_language.split(",")[0].split(";")[0].strip().lower()
    code = first.split("-")[0]
    if not code or len(code) > 5:
        return "Naməlum"
    return code.upper()


def parse_referrer_domain(referrer: Optional[str]) -> str:
    if not referrer:
        return "Birbaşa"
    try:
        parsed = urlparse(referrer.strip())
        host = (parsed.netloc or "").lower().removeprefix("www.")
        if not host or host in ("uyol.app",):
            return "Birbaşa"
        return host[:200]
    except Exception:
        return "Birbaşa"


def parse_utm_from_path(path_or_url: str) -> Tuple[str, Optional[str], Optional[str], Optional[str]]:
    try:
        parsed = urlparse(path_or_url)
        clean_path = parsed.path or "/"
        qs = parse_qs(parsed.query)
        utm_source = (qs.get("utm_source") or [None])[0]
        utm_medium = (qs.get("utm_medium") or [None])[0]
        utm_campaign = (qs.get("utm_campaign") or [None])[0]
        return (
            clean_path[:500],
            utm_source[:120] if utm_source else None,
            utm_medium[:120] if utm_medium else None,
            utm_campaign[:120] if utm_campaign else None,
        )
    except Exception:
        return ("/", None, None, None)


def daily_visitor_hash(ip: str, user_agent: str, now_utc: Optional[datetime] = None) -> str:
    """Privacy-first daily rotating salted hash. Raw IP is NEVER persisted."""
    dt = now_utc or datetime.now(timezone.utc)
    day_salt = dt.astimezone(BAKU_TZ).strftime("%Y-%m-%d")
    raw = f"{ANALYTICS_SALT_SECRET}|{day_salt}|{ip}|{(user_agent or '')[:200]}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


def resolve_geo(
    ip: str, cf_country: Optional[str], cf_city: Optional[str], cf_region: Optional[str]
) -> Tuple[str, str, str]:
    country = (cf_country or "").strip().upper()
    city = (cf_city or "").strip()
    region = (cf_region or "").strip()

    if (not country or country in ("XX", "T1")) and _geoip_reader and ip:
        try:
            resp = _geoip_reader.city(ip)
            country = (resp.country.iso_code or "").upper()
            city = city or (resp.city.name or "")
            region = region or (resp.subdivisions.most_specific.name or "")
        except Exception:
            pass

    if not country or country in ("XX", "T1"):
        country = "UNKNOWN"

    if country == "AZ":
        norm_city = AZ_CITY_NORM.get(city.lower(), city) if city else ""
        norm_region = AZ_CITY_NORM.get(region.lower(), region) if region else ""
        if not norm_region and norm_city:
            norm_region = norm_city
        city = norm_city or "Naməlum"
        region = norm_region or "Naməlum"
    else:
        city = city or "Naməlum"
        region = region or "Naməlum"

    return (country[:8], city[:120], region[:120])


# ---------------------------------------------------------------------------
# Simple in-memory rate limiter for /public/analytics/collect
# ---------------------------------------------------------------------------

class RateLimiter:
    def __init__(self, max_requests: int = 60, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window = window_seconds
        self._hits: Dict[str, List[float]] = defaultdict(list)
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window
        with self._lock:
            arr = [t for t in self._hits[key] if t > cutoff]
            if len(arr) >= self.max_requests:
                self._hits[key] = arr
                return False
            arr.append(now)
            self._hits[key] = arr
            if len(self._hits) > 5000:
                self._hits.clear()
            return True


collect_limiter = RateLimiter(max_requests=60, window_seconds=60)
application_limiter = RateLimiter(max_requests=10, window_seconds=60)


# ---------------------------------------------------------------------------
# Schema Bootstrap (Additive only — never modifies existing UYOL tables)
# ---------------------------------------------------------------------------


def ensure_landing_analytics_table() -> None:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS landing_analytics_events (
                    id BIGSERIAL PRIMARY KEY,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    site_host VARCHAR(120) NOT NULL DEFAULT 'uyol.app',
                    visitor_hash VARCHAR(64) NOT NULL,
                    session_hash VARCHAR(64),
                    event_type VARCHAR(32) NOT NULL,
                    path VARCHAR(512) NOT NULL,
                    referrer VARCHAR(1024),
                    referrer_domain VARCHAR(255),
                    utm_source VARCHAR(120),
                    utm_medium VARCHAR(120),
                    utm_campaign VARCHAR(120),
                    user_agent TEXT,
                    visitor_type VARCHAR(32) NOT NULL,
                    bot_name VARCHAR(100),
                    confidence DOUBLE PRECISION NOT NULL DEFAULT 0.5,
                    country_code VARCHAR(8),
                    city VARCHAR(120),
                    region VARCHAR(120),
                    device_type VARCHAR(32),
                    os_name VARCHAR(64),
                    browser_name VARCHAR(64),
                    language VARCHAR(16),
                    duration_sec INTEGER,
                    scroll_depth INTEGER,
                    has_interaction BOOLEAN NOT NULL DEFAULT FALSE,
                    store_target VARCHAR(32)
                );
                ALTER TABLE landing_analytics_events
                    ADD COLUMN IF NOT EXISTS site_host VARCHAR(120) NOT NULL DEFAULT 'uyol.app';
                CREATE INDEX IF NOT EXISTS idx_lae_created_at ON landing_analytics_events (created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_lae_site_host ON landing_analytics_events (site_host, created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_lae_visitor_type ON landing_analytics_events (visitor_type, created_at);
                CREATE INDEX IF NOT EXISTS idx_lae_visitor_hash ON landing_analytics_events (visitor_hash, created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_lae_event_type ON landing_analytics_events (event_type, created_at);
                CREATE INDEX IF NOT EXISTS idx_lae_country ON landing_analytics_events (country_code, created_at);

                CREATE TABLE IF NOT EXISTS logistics_landing_applications (
                    id BIGSERIAL PRIMARY KEY,
                    app_code VARCHAR(32) UNIQUE NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    company VARCHAR(160) NOT NULL,
                    email VARCHAR(180) NOT NULL,
                    phone VARCHAR(40) NOT NULL,
                    trips INTEGER NOT NULL DEFAULT 1,
                    lang VARCHAR(8) NOT NULL DEFAULT 'AZ',
                    status VARCHAR(24) NOT NULL DEFAULT 'new',
                    due_date DATE NOT NULL,
                    note TEXT NOT NULL DEFAULT '',
                    referrer_domain VARCHAR(255),
                    utm_source VARCHAR(120),
                    utm_medium VARCHAR(120),
                    utm_campaign VARCHAR(120),
                    country_code VARCHAR(8),
                    city VARCHAR(120),
                    visitor_hash VARCHAR(64),
                    linked_company_id VARCHAR(64)
                );
                CREATE INDEX IF NOT EXISTS idx_lla_created_at ON logistics_landing_applications (created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_lla_status ON logistics_landing_applications (status, created_at DESC);
                """
            )


# ---------------------------------------------------------------------------
# Pydantic Models for Public Collection & Logistics Applications
# ---------------------------------------------------------------------------


class CollectEventPayload(BaseModel):
    event: str = Field(default="pageview", pattern="^(pageview|engagement|store_click)$")
    site: Optional[str] = Field(default=None, max_length=120)
    path: str = Field(default="/", max_length=512)
    referrer: Optional[str] = Field(default=None, max_length=1024)
    utmSource: Optional[str] = Field(default=None, max_length=120)
    utmMedium: Optional[str] = Field(default=None, max_length=120)
    utmCampaign: Optional[str] = Field(default=None, max_length=120)
    sessionId: Optional[str] = Field(default=None, max_length=64)
    durationSec: Optional[int] = Field(default=None, ge=0, le=7200)
    scrollDepth: Optional[int] = Field(default=None, ge=0, le=100)
    hasInteraction: bool = Field(default=False)
    storeTarget: Optional[str] = Field(default=None, max_length=32)


class LogisticsApplicationPayload(BaseModel):
    company: str = Field(..., min_length=1, max_length=160)
    email: str = Field(..., min_length=4, max_length=180)
    phone: str = Field(..., min_length=7, max_length=40)
    trips: int = Field(..., ge=1, le=999999)
    lang: str = Field(default="AZ", max_length=8)
    at: Optional[str] = Field(default=None, max_length=64)
    referrer: Optional[str] = Field(default=None, max_length=1024)
    utmSource: Optional[str] = Field(default=None, max_length=120)
    utmMedium: Optional[str] = Field(default=None, max_length=120)
    utmCampaign: Optional[str] = Field(default=None, max_length=120)
    website: Optional[str] = Field(default="", max_length=120)


class LogisticsApplicationUpdatePayload(BaseModel):
    status: Optional[str] = Field(default=None, pattern="^(new|call|offer|sign|inv|active|lost)$")
    note: Optional[str] = Field(default=None, max_length=4000)
    linkedCompanyId: Optional[str] = Field(default=None, max_length=64)


def _extract_client_ip(request: Request) -> str:
    cf_ip = request.headers.get("cf-connecting-ip")
    if cf_ip:
        return cf_ip.strip()
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    xri = request.headers.get("x-real-ip")
    if xri:
        return xri.strip()
    return request.client.host if request.client else ""


# ---------------------------------------------------------------------------
# Admin Query Functions
# ---------------------------------------------------------------------------


def _site_filter_sql(site: Optional[str]) -> Tuple[str, Tuple[Any, ...]]:
    s = (site or "").strip().lower()
    if not s or s == "all":
        return ("", ())
    return (" AND site_host = %s ", (normalize_site_host(s),))


def compute_landing_summary(
    start_utc: datetime,
    end_utc: datetime,
    prev_start: datetime,
    prev_end: datetime,
    site: Optional[str] = None,
) -> Dict[str, Any]:
    site_sql, site_args = _site_filter_sql(site)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            def period_stats(p_s: datetime, p_e: datetime) -> Dict[str, Any]:
                s_tz = p_s.replace(tzinfo=timezone.utc)
                e_tz = p_e.replace(tzinfo=timezone.utc)
                cur.execute(
                    f"""
                    SELECT
                        COUNT(*) FILTER (WHERE event_type IN ('server_hit', 'pageview')) AS total_views,
                        COUNT(DISTINCT visitor_hash) FILTER (WHERE event_type IN ('server_hit', 'pageview')) AS unique_visitors,
                        COUNT(*) FILTER (WHERE event_type IN ('server_hit', 'pageview') AND visitor_type = 'human') AS human_views,
                        COUNT(*) FILTER (WHERE event_type IN ('server_hit', 'pageview') AND visitor_type IN ('verified_bot', 'ai_agent', 'other_bot')) AS bot_views,
                        COUNT(*) FILTER (WHERE event_type = 'store_click') AS store_clicks,
                        COUNT(*) FILTER (WHERE event_type = 'store_click' AND store_target IN ('app_store', 'driver_app_store')) AS app_store_clicks,
                        COUNT(*) FILTER (WHERE event_type = 'store_click' AND store_target IN ('google_play', 'driver_google_play')) AS google_play_clicks,
                        COUNT(*) FILTER (WHERE event_type = 'store_click' AND store_target = 'login_click') AS login_clicks,
                        COUNT(*) FILTER (WHERE event_type = 'store_click' AND store_target = 'application_submit') AS app_submits,
                        COALESCE(AVG(duration_sec) FILTER (WHERE event_type = 'engagement' AND duration_sec > 0), 0) AS avg_duration
                    FROM landing_analytics_events
                    WHERE created_at BETWEEN %s AND %s {site_sql}
                    """,
                    (s_tz, e_tz, *site_args),
                )
                r = cur.fetchone() or {}
                human_v = int(r.get("human_views") or 0)
                clicks = int(r.get("store_clicks") or 0)
                return {
                    "pageviews": int(r.get("total_views") or 0),
                    "uniqueVisitors": int(r.get("unique_visitors") or 0),
                    "humanViews": human_v,
                    "botViews": int(r.get("bot_views") or 0),
                    "avgSessionSec": round(float(r.get("avg_duration") or 0), 1),
                    "storeClicks": clicks,
                    "appStoreClicks": int(r.get("app_store_clicks") or 0),
                    "googlePlayClicks": int(r.get("google_play_clicks") or 0),
                    "loginClicks": int(r.get("login_clicks") or 0),
                    "applicationSubmits": int(r.get("app_submits") or 0),
                    "conversionRatePct": round((clicks / human_v) * 100, 2) if human_v else 0.0,
                }

            curr = period_stats(start_utc, end_utc)
            prev = period_stats(prev_start, prev_end)

            def card(k: str) -> Dict[str, Any]:
                return {
                    "value": curr[k],
                    "previousValue": prev[k],
                    "changePct": calc_delta_pct(curr[k], prev[k]),
                }

            return {
                "cards": {
                    "pageviews": card("pageviews"),
                    "uniqueVisitors": card("uniqueVisitors"),
                    "humanViews": card("humanViews"),
                    "botViews": card("botViews"),
                    "avgSessionSec": card("avgSessionSec"),
                    "storeClicks": {
                        **card("storeClicks"),
                        "appStore": curr["appStoreClicks"],
                        "googlePlay": curr["googlePlayClicks"],
                        "loginClicks": curr["loginClicks"],
                        "applicationSubmits": curr["applicationSubmits"],
                    },
                },
                "conversionRatePct": curr["conversionRatePct"],
                "previousConversionRatePct": prev["conversionRatePct"],
                "site": site or "all",
                "total": curr["pageviews"],
                "previousPeriodTotal": prev["pageviews"],
                "updatedAt": datetime.now(BAKU_TZ).isoformat(),
            }


def compute_landing_timeseries(
    start_utc: datetime, end_utc: datetime, group_by: str, site: Optional[str] = None
) -> Dict[str, Any]:
    site_sql, site_args = _site_filter_sql(site)
    buckets = generate_buckets(start_utc, end_utc, group_by)
    labels = [format_bucket_label(b, group_by) for b in buckets]
    keys = [bucket_key_str(b, group_by) for b in buckets]
    b_expr = sql_bucket_expr_tz("created_at", group_by)

    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                SELECT {b_expr} AS bucket,
                       COUNT(*) FILTER (WHERE visitor_type = 'human') AS human,
                       COUNT(*) FILTER (WHERE visitor_type IN ('verified_bot', 'other_bot')) AS bot,
                       COUNT(*) FILTER (WHERE visitor_type = 'ai_agent') AS ai_agent,
                       COUNT(*) FILTER (WHERE visitor_type = 'unknown') AS unknown
                FROM landing_analytics_events
                WHERE event_type IN ('server_hit', 'pageview')
                  AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1 ORDER BY 1
                """,
                (start_utc.replace(tzinfo=timezone.utc), end_utc.replace(tzinfo=timezone.utc), *site_args),
            )
            by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
            points = [
                {
                    "key": k,
                    "label": labels[i],
                    "human": int(by_k.get(k, {}).get("human") or 0),
                    "bot": int(by_k.get(k, {}).get("bot") or 0),
                    "aiAgent": int(by_k.get(k, {}).get("ai_agent") or 0),
                    "unknown": int(by_k.get(k, {}).get("unknown") or 0),
                }
                for i, k in enumerate(keys)
            ]
            total = sum(p["human"] + p["bot"] + p["aiAgent"] + p["unknown"] for p in points)
            return {
                "labels": labels,
                "points": points,
                "series": ["human", "bot", "aiAgent", "unknown"],
                "total": total,
                "previousPeriodTotal": 0,
            }


def compute_landing_geo(start_utc: datetime, end_utc: datetime, site: Optional[str] = None) -> Dict[str, Any]:
    site_sql, site_args = _site_filter_sql(site)
    s_tz = start_utc.replace(tzinfo=timezone.utc)
    e_tz = end_utc.replace(tzinfo=timezone.utc)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                SELECT COALESCE(NULLIF(country_code, ''), 'UNKNOWN') AS code,
                       COUNT(*) AS views,
                       COUNT(DISTINCT visitor_hash) AS unique_visitors
                FROM landing_analytics_events
                WHERE event_type IN ('server_hit', 'pageview')
                  AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1 ORDER BY views DESC LIMIT 30
                """,
                (s_tz, e_tz, *site_args),
            )
            countries = [
                {"code": r["code"], "views": int(r["views"]), "uniqueVisitors": int(r["unique_visitors"])}
                for r in cur.fetchall()
            ]

            cur.execute(
                f"""
                SELECT COALESCE(NULLIF(city, ''), 'Naməlum') AS city,
                       COALESCE(NULLIF(country_code, ''), 'UNKNOWN') AS country,
                       COUNT(*) AS views,
                       COUNT(DISTINCT visitor_hash) AS unique_visitors
                FROM landing_analytics_events
                WHERE event_type IN ('server_hit', 'pageview')
                  AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1, 2 ORDER BY views DESC LIMIT 15
                """,
                (s_tz, e_tz, *site_args),
            )
            cities = [
                {"city": r["city"], "country": r["country"], "views": int(r["views"]), "uniqueVisitors": int(r["unique_visitors"])}
                for r in cur.fetchall()
            ]

            cur.execute(
                f"""
                SELECT COALESCE(NULLIF(region, ''), 'Naməlum') AS region,
                       COUNT(*) AS views,
                       COUNT(DISTINCT visitor_hash) AS unique_visitors
                FROM landing_analytics_events
                WHERE event_type IN ('server_hit', 'pageview')
                  AND country_code = 'AZ'
                  AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1 ORDER BY views DESC LIMIT 25
                """,
                (s_tz, e_tz, *site_args),
            )
            az_regions = [
                {"region": r["region"], "views": int(r["views"]), "uniqueVisitors": int(r["unique_visitors"])}
                for r in cur.fetchall()
            ]

            total = sum(c["views"] for c in countries)
            return {
                "countries": countries,
                "cities": cities,
                "azRegions": az_regions,
                "labels": [c["code"] for c in countries],
                "points": countries,
                "series": ["views"],
                "total": total,
                "previousPeriodTotal": 0,
            }


def compute_landing_breakdown(start_utc: datetime, end_utc: datetime, site: Optional[str] = None) -> Dict[str, Any]:
    site_sql, site_args = _site_filter_sql(site)
    s_tz = start_utc.replace(tzinfo=timezone.utc)
    e_tz = end_utc.replace(tzinfo=timezone.utc)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # 1. Traffic types
            cur.execute(
                f"""
                SELECT visitor_type, COUNT(*) AS cnt
                FROM landing_analytics_events
                WHERE event_type IN ('server_hit', 'pageview') AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1 ORDER BY cnt DESC
                """,
                (s_tz, e_tz, *site_args),
            )
            t_map = {r["visitor_type"]: int(r["cnt"]) for r in cur.fetchall()}
            traffic_types = [
                {"key": "human", "label": "İnsan", "value": t_map.get("human", 0)},
                {"key": "verified_bot", "label": "Doğrulanmış axtarış botu", "value": t_map.get("verified_bot", 0)},
                {"key": "ai_agent", "label": "AI agent / crawler", "value": t_map.get("ai_agent", 0)},
                {"key": "other_bot", "label": "Digər / naməlum bot", "value": t_map.get("other_bot", 0)},
                {"key": "unknown", "label": "Qeyri-müəyyən", "value": t_map.get("unknown", 0)},
            ]

            # 2. Top bot / AI agent names
            cur.execute(
                f"""
                SELECT bot_name, visitor_type, COUNT(*) AS cnt
                FROM landing_analytics_events
                WHERE event_type IN ('server_hit', 'pageview')
                  AND bot_name IS NOT NULL
                  AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1, 2 ORDER BY cnt DESC LIMIT 12
                """,
                (s_tz, e_tz, *site_args),
            )
            top_bots = [
                {"name": r["bot_name"], "type": r["visitor_type"], "value": int(r["cnt"])}
                for r in cur.fetchall()
            ]

            # 3. Traffic sources (UTM or referrer)
            cur.execute(
                f"""
                SELECT COALESCE(NULLIF(utm_source, ''), NULLIF(referrer_domain, ''), 'Birbaşa') AS source,
                       COALESCE(utm_medium, '') AS medium,
                       COALESCE(utm_campaign, '') AS campaign,
                       COUNT(*) AS views
                FROM landing_analytics_events
                WHERE event_type IN ('server_hit', 'pageview') AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1, 2, 3 ORDER BY views DESC LIMIT 12
                """,
                (s_tz, e_tz, *site_args),
            )
            sources = [
                {
                    "source": r["source"],
                    "medium": r["medium"],
                    "campaign": r["campaign"],
                    "label": f"{r['source']}" + (f" / {r['medium']}" if r["medium"] else ""),
                    "value": int(r["views"]),
                }
                for r in cur.fetchall()
            ]

            # 4. Devices, OS, Browsers (human + unknown only so bots don't distort)
            def group_col(col: str, limit: int = 8) -> List[Dict[str, Any]]:
                cur.execute(
                    f"""
                    SELECT COALESCE(NULLIF({col}, ''), 'Naməlum') AS label, COUNT(*) AS cnt
                    FROM landing_analytics_events
                    WHERE event_type IN ('server_hit', 'pageview')
                      AND visitor_type IN ('human', 'unknown')
                      AND created_at BETWEEN %s AND %s {site_sql}
                    GROUP BY 1 ORDER BY cnt DESC LIMIT %s
                    """,
                    (s_tz, e_tz, *site_args, limit),
                )
                return [{"label": r["label"], "value": int(r["cnt"])} for r in cur.fetchall()]

            devices = group_col("device_type", 6)
            operating_systems = group_col("os_name", 8)
            browsers = group_col("browser_name", 8)

            # 5. Top Pages
            cur.execute(
                f"""
                SELECT path AS label,
                       COUNT(*) AS views,
                       COUNT(DISTINCT visitor_hash) AS unique_visitors
                FROM landing_analytics_events
                WHERE event_type IN ('server_hit', 'pageview') AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1 ORDER BY views DESC LIMIT 12
                """,
                (s_tz, e_tz, *site_args),
            )
            top_pages = [
                {"path": r["label"], "views": int(r["views"]), "uniqueVisitors": int(r["unique_visitors"])}
                for r in cur.fetchall()
            ]

            # 6. Languages
            cur.execute(
                f"""
                SELECT COALESCE(NULLIF(language, ''), 'Naməlum') AS label, COUNT(*) AS cnt
                FROM landing_analytics_events
                WHERE event_type IN ('server_hit', 'pageview') AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1 ORDER BY cnt DESC LIMIT 10
                """,
                (s_tz, e_tz, *site_args),
            )
            languages = [{"label": r["label"], "value": int(r["cnt"])} for r in cur.fetchall()]

            # 7. Store & CTA clicks breakdown
            cur.execute(
                f"""
                SELECT COALESCE(store_target, 'other') AS target, COUNT(*) AS cnt
                FROM landing_analytics_events
                WHERE event_type = 'store_click' AND created_at BETWEEN %s AND %s {site_sql}
                GROUP BY 1 ORDER BY cnt DESC
                """,
                (s_tz, e_tz, *site_args),
            )
            store_label = {
                "app_store": "App Store (İstifadəçi)",
                "google_play": "Google Play (İstifadəçi)",
                "driver_app_store": "App Store (Sürücü)",
                "driver_google_play": "Google Play (Sürücü)",
                "login_click": "Daxil ol düyməsi (Logistics)",
                "apply_click": "Müraciət et düyməsi (Logistics)",
                "application_submit": "Göndərilən müraciət (Logistics)",
            }
            store_clicks = [
                {"key": r["target"], "label": store_label.get(r["target"], r["target"]), "value": int(r["cnt"])}
                for r in cur.fetchall()
            ]

            total_views = sum(x["value"] for x in traffic_types)
            return {
                "trafficTypes": traffic_types,
                "topBots": top_bots,
                "sources": sources,
                "devices": devices,
                "operatingSystems": operating_systems,
                "browsers": browsers,
                "topPages": top_pages,
                "languages": languages,
                "storeClicks": store_clicks,
                "labels": [x["label"] for x in traffic_types],
                "points": traffic_types,
                "series": ["value"],
                "total": total_views,
                "previousPeriodTotal": 0,
            }


def compute_landing_realtime(site: Optional[str] = None) -> Dict[str, Any]:
    site_sql, site_args = _site_filter_sql(site)
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=30)
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                SELECT
                    COUNT(DISTINCT visitor_hash) AS active_all,
                    COUNT(DISTINCT visitor_hash) FILTER (WHERE visitor_type = 'human') AS active_humans,
                    COUNT(DISTINCT visitor_hash) FILTER (WHERE visitor_type IN ('verified_bot', 'ai_agent', 'other_bot')) AS active_bots
                FROM landing_analytics_events
                WHERE created_at >= %s {site_sql}
                """,
                (cutoff, *site_args),
            )
            r = cur.fetchone() or {}
            cur.execute(
                f"""
                SELECT path, COUNT(DISTINCT visitor_hash) AS visitors
                FROM landing_analytics_events
                WHERE created_at >= %s AND event_type IN ('server_hit', 'pageview') {site_sql}
                GROUP BY path ORDER BY visitors DESC LIMIT 8
                """,
                (cutoff, *site_args),
            )
            active_pages = [{"path": x["path"], "visitors": int(x["visitors"])} for x in cur.fetchall()]
            return {
                "windowMinutes": 30,
                "activeVisitors": int(r.get("active_all") or 0),
                "activeHumans": int(r.get("active_humans") or 0),
                "activeBots": int(r.get("active_bots") or 0),
                "activePages": active_pages,
                "site": site or "all",
                "updatedAt": datetime.now(BAKU_TZ).isoformat(),
            }


# ---------------------------------------------------------------------------
# Router Factory
# ---------------------------------------------------------------------------


def create_landing_analytics_router(get_current_admin_dep) -> APIRouter:
    router = APIRouter(tags=["Landing Analytics"])

    def _cors_headers(origin: Optional[str]) -> Dict[str, str]:
        if origin and origin.rstrip("/") in ALLOWED_ORIGINS:
            return {
                "Access-Control-Allow-Origin": origin.rstrip("/"),
                "Access-Control-Allow-Methods": "POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type",
                "Vary": "Origin",
            }
        return {}

    @router.options("/public/analytics/collect")
    async def collect_options(origin: Optional[str] = Header(default=None)):
        return Response(status_code=204, headers=_cors_headers(origin))

    @router.api_route("/public/analytics/server-hit", methods=["GET", "POST", "HEAD"], status_code=204)
    async def collect_server_hit(request: Request):
        """
        Internal Nginx mirror receiver for uyol.app & logistics.uyol.app HTML requests.
        Captures ALL visitors including non-JS bots and AI crawlers without adding latency.
        """
        orig_uri = request.headers.get("x-original-uri") or "/"
        site_host = normalize_site_host(
            request.headers.get("x-original-host") or request.headers.get("x-site-host"),
            request.headers.get("origin"),
        )
        ua = request.headers.get("x-original-ua") or request.headers.get("user-agent") or ""
        referrer = request.headers.get("x-original-referer") or ""
        lang = parse_primary_language(request.headers.get("x-original-lang"))
        ip = _extract_client_ip(request)

        clean_path, utm_s, utm_m, utm_c = parse_utm_from_path(orig_uri)
        # Skip static files, health checks, or analytics endpoints
        if re.search(r"\.(js|css|png|jpg|jpeg|gif|ico|svg|webp|woff2?|ttf|map|xml|txt|json)$", clean_path, re.I):
            return Response(status_code=204)

        vhash = daily_visitor_hash(ip, ua)
        vtype, conf, bot_name = classify_visitor(ua, is_client_js=False, has_interaction=False, client_ip=ip)
        device, os_name, browser = parse_ua_details(ua, vtype)
        country, city, region = resolve_geo(
            ip,
            request.headers.get("x-cf-country") or request.headers.get("cf-ipcountry"),
            request.headers.get("x-cf-city") or request.headers.get("cf-ipcity"),
            request.headers.get("x-cf-region") or request.headers.get("cf-region"),
        )
        ref_domain = parse_referrer_domain(referrer)

        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    # Deduplicate Nginx try_files internal redirects firing mirror twice within 2 seconds
                    cur.execute(
                        """
                        SELECT 1 FROM landing_analytics_events
                        WHERE visitor_hash = %s
                          AND site_host = %s
                          AND path = %s
                          AND event_type = 'server_hit'
                          AND created_at >= NOW() - INTERVAL '2 seconds'
                        LIMIT 1
                        """,
                        (vhash, site_host, clean_path),
                    )
                    if cur.fetchone():
                        return Response(status_code=204)
                    cur.execute(
                        """
                        INSERT INTO landing_analytics_events (
                            site_host, visitor_hash, event_type, path, referrer, referrer_domain,
                            utm_source, utm_medium, utm_campaign, user_agent,
                            visitor_type, bot_name, confidence,
                            country_code, city, region,
                            device_type, os_name, browser_name, language
                        ) VALUES (
                            %s, %s, 'server_hit', %s, %s, %s,
                            %s, %s, %s, %s,
                            %s, %s, %s,
                            %s, %s, %s,
                            %s, %s, %s, %s
                        )
                        """,
                        (
                            site_host, vhash, clean_path, referrer[:1000] if referrer else None, ref_domain,
                            utm_s, utm_m, utm_c, ua[:1000],
                            vtype, bot_name, conf,
                            country, city, region,
                            device, os_name, browser, lang,
                        ),
                    )
        except Exception as exc:
            logger.warning("server-hit insert failed: %s", exc)

        return Response(status_code=204)

    @router.post("/public/analytics/collect", status_code=204)
    async def collect_client_event(
        payload: CollectEventPayload,
        request: Request,
        origin: Optional[str] = Header(default=None),
    ):
        """
        Privacy-first public collector for uyol.app & logistics.uyol.app (<2KB script).
        Strict CORS, rate-limited, no cookies, no raw IP stored, returns 204.
        """
        headers = _cors_headers(origin)
        if origin and origin.rstrip("/") not in ALLOWED_ORIGINS:
            raise HTTPException(status_code=403, detail="Origin not allowed")

        site_host = normalize_site_host(payload.site, origin)
        ua = request.headers.get("user-agent") or ""
        ip = _extract_client_ip(request)
        vhash = daily_visitor_hash(ip, ua)

        if not collect_limiter.allow(vhash):
            return Response(status_code=429, headers=headers)

        clean_path, utm_s, utm_m, utm_c = parse_utm_from_path(payload.path)
        utm_source = payload.utmSource or utm_s
        utm_medium = payload.utmMedium or utm_m
        utm_campaign = payload.utmCampaign or utm_c

        vtype, conf, bot_name = classify_visitor(
            ua, is_client_js=True, has_interaction=payload.hasInteraction, client_ip=ip
        )
        device, os_name, browser = parse_ua_details(ua, vtype)
        lang = parse_primary_language(request.headers.get("accept-language"))
        country, city, region = resolve_geo(
            ip,
            request.headers.get("cf-ipcountry") or request.headers.get("x-cf-country"),
            request.headers.get("cf-ipcity") or request.headers.get("x-cf-city"),
            request.headers.get("cf-region") or request.headers.get("x-cf-region"),
        )
        ref_domain = parse_referrer_domain(payload.referrer)

        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    if payload.event == "pageview":
                        # Upgrade matching server_hit from last 20 seconds instead of double-counting!
                        cur.execute(
                            """
                            UPDATE landing_analytics_events
                            SET visitor_type = %s,
                                confidence = GREATEST(confidence, %s),
                                session_hash = COALESCE(%s, session_hash),
                                referrer = COALESCE(NULLIF(%s, ''), referrer),
                                referrer_domain = CASE WHEN %s <> 'Birbaşa' THEN %s ELSE referrer_domain END,
                                utm_source = COALESCE(%s, utm_source),
                                utm_medium = COALESCE(%s, utm_medium),
                                utm_campaign = COALESCE(%s, utm_campaign),
                                has_interaction = has_interaction OR %s
                            WHERE id = (
                                SELECT id FROM landing_analytics_events
                                WHERE visitor_hash = %s
                                  AND site_host = %s
                                  AND path = %s
                                  AND event_type = 'server_hit'
                                  AND created_at >= NOW() - INTERVAL '20 seconds'
                                ORDER BY created_at DESC LIMIT 1
                            )
                            RETURNING id
                            """,
                            (
                                vtype, conf, payload.sessionId,
                                payload.referrer, ref_domain, ref_domain,
                                utm_source, utm_medium, utm_campaign,
                                payload.hasInteraction,
                                vhash, site_host, clean_path,
                            ),
                        )
                        upgraded = cur.fetchone()
                        if upgraded:
                            return Response(status_code=204, headers=headers)

                    cur.execute(
                        """
                        INSERT INTO landing_analytics_events (
                            site_host, visitor_hash, session_hash, event_type, path,
                            referrer, referrer_domain, utm_source, utm_medium, utm_campaign,
                            user_agent, visitor_type, bot_name, confidence,
                            country_code, city, region,
                            device_type, os_name, browser_name, language,
                            duration_sec, scroll_depth, has_interaction, store_target
                        ) VALUES (
                            %s, %s, %s, %s, %s,
                            %s, %s, %s, %s, %s,
                            %s, %s, %s, %s,
                            %s, %s, %s,
                            %s, %s, %s, %s,
                            %s, %s, %s, %s
                        )
                        """,
                        (
                            site_host, vhash, payload.sessionId, payload.event, clean_path,
                            payload.referrer, ref_domain, utm_source, utm_medium, utm_campaign,
                            ua[:1000], vtype, bot_name, conf,
                            country, city, region,
                            device, os_name, browser, lang,
                            payload.durationSec, payload.scrollDepth, payload.hasInteraction, payload.storeTarget,
                        ),
                    )
        except Exception as exc:
            logger.warning("client collect failed: %s", exc)

        return Response(status_code=204, headers=headers)

    # -----------------------------------------------------------------------
    # Public & Admin Logistics Landing Applications (logistics.uyol.app -> admin.uyol.app)
    # -----------------------------------------------------------------------

    @router.options("/public/logistics/applications")
    async def logistics_app_options(origin: Optional[str] = Header(default=None)):
        return Response(status_code=204, headers=_cors_headers(origin))

    @router.post("/public/logistics/applications", status_code=201)
    async def submit_logistics_application(
        payload: LogisticsApplicationPayload,
        request: Request,
        response: Response,
        origin: Optional[str] = Header(default=None),
    ):
        """Public endpoint receiving B2B onboarding applications from logistics.uyol.app."""
        cors_hdrs = _cors_headers(origin)
        for k, v in cors_hdrs.items():
            response.headers[k] = v

        if origin and origin.rstrip("/") not in ALLOWED_ORIGINS:
            raise HTTPException(status_code=403, detail="Origin not allowed")

        # Honeypot silent accept for bots
        if (payload.website or "").strip():
            return {"ok": True, "appCode": "APP-OK"}

        company = re.sub(r"\s+", " ", payload.company).strip()
        email = payload.email.strip()
        phone = payload.phone.strip()
        digits = re.sub(r"\D", "", phone)
        if not company or not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$", email):
            raise HTTPException(status_code=422, detail="Şirkət adı və ya e-poçt ünvanı yanlışdır.")
        if not re.match(r"^\+?[\d\s().-]+$", phone) or len(digits) < 9 or len(digits) > 15:
            raise HTTPException(status_code=422, detail="Telefon nömrəsi ölkə kodu ilə daxil edilməlidir.")

        ua = request.headers.get("user-agent") or ""
        ip = _extract_client_ip(request)
        vhash = daily_visitor_hash(ip, ua)
        if not application_limiter.allow(vhash):
            raise HTTPException(status_code=429, detail="Çox sayda sorğu göndərildi. Bir dəqiqə sonra yenidən cəhd edin.")

        country, city, _region = resolve_geo(
            ip,
            request.headers.get("cf-ipcountry") or request.headers.get("x-cf-country"),
            request.headers.get("cf-ipcity") or request.headers.get("x-cf-city"),
            request.headers.get("cf-region") or request.headers.get("x-cf-region"),
        )
        ref_domain = parse_referrer_domain(payload.referrer)
        due_date = add_business_days_baku(2)
        lang_code = re.sub(r"[^A-Za-z]", "", (payload.lang or "AZ")).upper()[:8] or "AZ"
        app_code = f"L-{datetime.now(BAKU_TZ).strftime('%y%m%d')}-{int(time.time() * 1000) % 10000:04d}"

        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    """
                    INSERT INTO logistics_landing_applications (
                        app_code, company, email, phone, trips, lang, status, due_date,
                        referrer_domain, utm_source, utm_medium, utm_campaign,
                        country_code, city, visitor_hash
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s, 'new', %s,
                        %s, %s, %s, %s,
                        %s, %s, %s
                    )
                    RETURNING id, app_code, due_date, created_at
                    """,
                    (
                        app_code, company[:160], email[:180], phone[:40], int(payload.trips), lang_code, due_date,
                        ref_domain, payload.utmSource, payload.utmMedium, payload.utmCampaign,
                        country, city, vhash,
                    ),
                )
                row = cur.fetchone()

        return {
            "ok": True,
            "id": int(row["id"]),
            "appCode": row["app_code"],
            "dueDate": str(row["due_date"]),
            "createdAt": row["created_at"].isoformat() if row["created_at"] else datetime.now(BAKU_TZ).isoformat(),
        }

    @router.get("/admin/logistics/applications")
    async def list_logistics_applications(
        status: Optional[str] = Query(default=None),
        limit: int = Query(default=200, ge=1, le=500),
        _admin=Depends(get_current_admin_dep),
    ):
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                if status and status != "all":
                    cur.execute(
                        """
                        SELECT * FROM logistics_landing_applications
                        WHERE status = %s
                        ORDER BY created_at DESC LIMIT %s
                        """,
                        (status, limit),
                    )
                else:
                    cur.execute(
                        """
                        SELECT * FROM logistics_landing_applications
                        ORDER BY created_at DESC LIMIT %s
                        """,
                        (limit,),
                    )
                rows = cur.fetchall()

                cur.execute(
                    """
                    SELECT status, COUNT(*) AS cnt
                    FROM logistics_landing_applications
                    GROUP BY status
                    """
                )
                stage_counts = {r["status"]: int(r["cnt"]) for r in cur.fetchall()}

        items = [
            {
                "id": f"live_{r['id']}",
                "dbId": int(r["id"]),
                "appCode": r["app_code"],
                "co": r["company"],
                "company": r["company"],
                "email": r["email"],
                "phone": r["phone"],
                "trips": int(r["trips"]),
                "lang": r["lang"],
                "st": r["status"],
                "status": r["status"],
                "at": r["created_at"].astimezone(BAKU_TZ).strftime("%Y-%m-%d") if r["created_at"] else "",
                "createdAt": r["created_at"].isoformat() if r["created_at"] else "",
                "due": str(r["due_date"]),
                "note": r["note"] or "",
                "referrerDomain": r["referrer_domain"] or "Birbaşa",
                "utmSource": r["utm_source"] or "",
                "utmMedium": r["utm_medium"] or "",
                "utmCampaign": r["utm_campaign"] or "",
                "countryCode": r["country_code"] or "UNKNOWN",
                "city": r["city"] or "Naməlum",
                "linkedCompanyId": r["linked_company_id"] or None,
                "source": "live_landing",
            }
            for r in rows
        ]
        return {
            "items": items,
            "stageCounts": stage_counts,
            "total": sum(stage_counts.values()),
        }

    @router.patch("/admin/logistics/applications/{app_id}")
    async def update_logistics_application(
        app_id: int,
        payload: LogisticsApplicationUpdatePayload,
        _admin=Depends(get_current_admin_dep),
    ):
        sets: List[str] = ["updated_at = NOW()"]
        vals: List[Any] = []
        if payload.status is not None:
            sets.append("status = %s")
            vals.append(payload.status)
        if payload.note is not None:
            sets.append("note = %s")
            vals.append(payload.note)
        if payload.linkedCompanyId is not None:
            sets.append("linked_company_id = %s")
            vals.append(payload.linkedCompanyId or None)

        vals.append(app_id)
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    f"""
                    UPDATE logistics_landing_applications
                    SET {', '.join(sets)}
                    WHERE id = %s
                    RETURNING id, app_code, status, note, linked_company_id, updated_at
                    """,
                    tuple(vals),
                )
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=404, detail="Müraciət tapılmadı.")
        return {
            "ok": True,
            "dbId": int(row["id"]),
            "appCode": row["app_code"],
            "status": row["status"],
            "note": row["note"] or "",
            "linkedCompanyId": row["linked_company_id"],
            "updatedAt": row["updated_at"].isoformat() if row["updated_at"] else "",
        }

    # Admin-protected GET endpoints (multi-site: all | uyol.app | logistics.uyol.app)
    @router.get("/admin/landing-analytics/summary")
    async def landing_summary(
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        site: Optional[str] = Query(default=None),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, ps, pe = parse_date_range(from_date, to_date)
        ckey = f"la:summary:{s.date()}:{e.date()}:{site or 'all'}"
        return stats_cache.get_or_compute(
            ckey, lambda: compute_landing_summary(s, e, ps, pe, site=site), ttl=CACHE_TTL, bypass=refresh
        )

    @router.get("/admin/landing-analytics/timeseries")
    async def landing_timeseries(
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        groupBy: str = Query(default="day", pattern="^(day|week|month)$"),
        site: Optional[str] = Query(default=None),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, _ps, _pe = parse_date_range(from_date, to_date)
        ckey = f"la:ts:{s.date()}:{e.date()}:{groupBy}:{site or 'all'}"
        return stats_cache.get_or_compute(
            ckey, lambda: compute_landing_timeseries(s, e, groupBy, site=site), ttl=CACHE_TTL, bypass=refresh
        )

    @router.get("/admin/landing-analytics/geo")
    async def landing_geo(
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        site: Optional[str] = Query(default=None),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, _ps, _pe = parse_date_range(from_date, to_date)
        ckey = f"la:geo:{s.date()}:{e.date()}:{site or 'all'}"
        return stats_cache.get_or_compute(
            ckey, lambda: compute_landing_geo(s, e, site=site), ttl=CACHE_TTL, bypass=refresh
        )

    @router.get("/admin/landing-analytics/breakdown")
    async def landing_breakdown(
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        site: Optional[str] = Query(default=None),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, _ps, _pe = parse_date_range(from_date, to_date)
        ckey = f"la:brk:{s.date()}:{e.date()}:{site or 'all'}"
        return stats_cache.get_or_compute(
            ckey, lambda: compute_landing_breakdown(s, e, site=site), ttl=CACHE_TTL, bypass=refresh
        )

    @router.get("/admin/landing-analytics/realtime")
    async def landing_realtime(
        site: Optional[str] = Query(default=None),
        _admin=Depends(get_current_admin_dep),
    ):
        return compute_landing_realtime(site=site)

    return router
