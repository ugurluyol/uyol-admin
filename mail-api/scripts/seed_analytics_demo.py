 """
Standalone optional demo seed script for `landing_analytics_events`.
NEVER deletes or modifies any real UYOL business tables (users, trips, bookings, parcels).
Usage (only in test environments if you want synthetic landing data):
    python scripts/seed_analytics_demo.py --days 30 --count 300
"""
import argparse
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db import get_conn  # noqa: E402
from app.landing_analytics import (  # noqa: E402
    classify_visitor,
    daily_visitor_hash,
    ensure_landing_analytics_table,
    parse_ua_details,
)

SAMPLE_UAS = [
    ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1", True, True),
    ("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36", True, True),
    ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36", True, True),
    ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Safari/605.1.15", True, False),
    ("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", False, False),
    ("Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)", False, False),
    ("Mozilla/5.0 AppleWebKit/537.36 (compatible; GPTBot/1.0; +https://openai.com/gptbot)", False, False),
    ("Mozilla/5.0 AppleWebKit/537.36 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)", False, False),
    ("Mozilla/5.0 AppleWebKit/537.36 (compatible; PerplexityBot/1.0)", False, False),
    ("curl/8.5.0", False, False),
]

GEO_SAMPLES = [
    ("AZ", "Bakı", "Bakı"),
    ("AZ", "Gəncə", "Gəncə"),
    ("AZ", "Sumqayıt", "Sumqayıt"),
    ("AZ", "Qəbələ", "Qəbələ"),
    ("AZ", "Lənkəran", "Lənkəran"),
    ("AZ", "Şəki", "Şəki"),
    ("TR", "Istanbul", "Istanbul"),
    ("RU", "Moscow", "Moscow"),
    ("DE", "Berlin", "Berlin"),
    ("US", "Ashburn", "Virginia"),
]

PATHS = ["/", "/", "/", "/privacy", "/terms", "/delete-account"]
SOURCES = [("Birbaşa", "", ""), ("instagram", "social", "launch_az"), ("google.com", "organic", ""), ("facebook.com", "social", ""), ("tiktok", "cpc", "winter")]
LANGS = ["AZ", "AZ", "AZ", "EN", "RU", "TR"]


def seed(days: int, count: int) -> None:
    ensure_landing_analytics_table()
    now = datetime.now(timezone.utc)
    rows = []
    for i in range(count):
        ts = now - timedelta(seconds=random.randint(0, days * 86400))
        ua, is_js, interacted = random.choice(SAMPLE_UAS)
        vtype, conf, bot_name = classify_visitor(ua, is_client_js=is_js, has_interaction=interacted)
        dev, os_n, br = parse_ua_details(ua, vtype)
        country, city, region = random.choice(GEO_SAMPLES)
        path = random.choice(PATHS)
        src, med, camp = random.choice(SOURCES)
        lang = random.choice(LANGS)
        vhash = daily_visitor_hash(f"198.51.100.{random.randint(1, 120)}", ua, ts)
        rows.append((
            ts, vhash, f"demo-{i}", "pageview" if is_js else "server_hit", path,
            None, src, src if med else None, med or None, camp or None,
            ua, vtype, bot_name, conf, country, city, region, dev, os_n, br, lang,
            None, None, interacted, None,
        ))
        if vtype == "human" and random.random() < 0.7:
            rows.append((
                ts + timedelta(seconds=30), vhash, f"demo-{i}", "engagement", path,
                None, src, None, None, None, ua, vtype, None, conf,
                country, city, region, dev, os_n, br, lang,
                random.randint(12, 240), random.randint(25, 100), True, None,
            ))
        if vtype == "human" and random.random() < 0.14:
            target = random.choice(["app_store", "google_play", "driver_app_store", "driver_google_play"])
            rows.append((
                ts + timedelta(seconds=15), vhash, f"demo-{i}", "store_click", path,
                None, src, None, None, None, ua, vtype, None, conf,
                country, city, region, dev, os_n, br, lang,
                None, None, True, target,
            ))

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO landing_analytics_events (
                    created_at, visitor_hash, session_hash, event_type, path,
                    referrer, referrer_domain, utm_source, utm_medium, utm_campaign,
                    user_agent, visitor_type, bot_name, confidence,
                    country_code, city, region, device_type, os_name, browser_name, language,
                    duration_sec, scroll_depth, has_interaction, store_target
                ) VALUES (
                    %s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s
                )
                """,
                rows,
            )
    print(f"Inserted {len(rows)} demo landing analytics events across {days} days.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--days", type=int, default=30)
    parser.add_argument("--count", type=int, default=250)
    args = parser.parse_args()
    seed(args.days, args.count)
