import os
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

os.environ.setdefault("SECRET_KEY_PATH", "/tmp/uyol-test-secret/secret.key")

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.cache import TTLCache  # noqa: E402
from app.landing_analytics import (  # noqa: E402
    RateLimiter,
    classify_visitor,
    daily_visitor_hash,
    parse_primary_language,
    parse_referrer_domain,
    parse_ua_details,
    parse_utm_from_path,
    resolve_geo,
)
from app.stats_router import (  # noqa: E402
    calc_delta_pct,
    compute_regions_overview,
    compute_summary,
    compute_timeseries,
    format_bucket_label,
    generate_buckets,
    normalize_region_name,
    parse_date_range,
    parse_region_ids,
)


class TestStatsHelpers(unittest.TestCase):
    def test_delta_pct(self):
        self.assertEqual(calc_delta_pct(0, 0), 0.0)
        self.assertEqual(calc_delta_pct(15, 0), 100.0)
        self.assertEqual(calc_delta_pct(150, 100), 50.0)
        self.assertEqual(calc_delta_pct(75, 100), -25.0)

    def test_region_normalization(self):
        self.assertEqual(normalize_region_name("Gəncə (Nizami ray)"), "Gəncə")
        self.assertEqual(normalize_region_name("Babək Rayonu"), "Babək")
        self.assertEqual(normalize_region_name("Bakı"), "Bakı")
        self.assertEqual(normalize_region_name(""), "Naməlum")
        self.assertEqual(normalize_region_name(None), "Naməlum")

    def test_parse_region_ids_single_and_multi(self):
        self.assertEqual(parse_region_ids(None), [])
        self.assertEqual(parse_region_ids("69"), [69])
        self.assertEqual(parse_region_ids("69, 70, 69, abc"), [69, 70])

    def test_date_range_and_buckets(self):
        s, e, ps, pe = parse_date_range("2026-01-01", "2026-03-31")
        self.assertLess(s, e)
        self.assertEqual(pe, s)
        self.assertLess(ps, pe)

        month_buckets = generate_buckets(s, e, "month")
        self.assertEqual(len(month_buckets), 3)
        self.assertEqual(format_bucket_label(month_buckets[0], "month"), "Yan 2026")
        self.assertEqual(format_bucket_label(month_buckets[2], "month"), "Mar 2026")

        # Large range (10 years daily) is safely capped
        ls, le, _, _ = parse_date_range("2015-01-01", "2026-01-01")
        day_buckets = generate_buckets(ls, le, "day")
        self.assertLessEqual(len(day_buckets), 400)

    def test_ttl_cache(self):
        c = TTLCache(default_ttl=60, max_size=2)
        calls = {"n": 0}

        def compute():
            calls["n"] += 1
            return {"ok": calls["n"]}

        r1 = c.get_or_compute("k1", compute)
        r2 = c.get_or_compute("k1", compute)
        self.assertEqual(r1, r2)
        self.assertEqual(calls["n"], 1)

        r3 = c.get_or_compute("k1", compute, bypass=True)
        self.assertEqual(r3["ok"], 2)


class TestLandingAnalyticsClassifier(unittest.TestCase):
    def test_verified_search_bots(self):
        vt, conf, name = classify_visitor(
            "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
        )
        self.assertEqual(vt, "verified_bot")
        self.assertEqual(name, "Googlebot")
        self.assertGreaterEqual(conf, 0.9)

        vt2, _, name2 = classify_visitor("Mozilla/5.0 (compatible; bingbot/2.0)")
        self.assertEqual(vt2, "verified_bot")
        self.assertEqual(name2, "Bingbot")

    def test_ai_agents(self):
        for ua, expected in [
            ("Mozilla/5.0 AppleWebKit/537.36 (compatible; GPTBot/1.0)", "GPTBot"),
            ("Mozilla/5.0 AppleWebKit/537.36 (compatible; ClaudeBot/1.0)", "ClaudeBot"),
            ("Mozilla/5.0 AppleWebKit/537.36 (compatible; PerplexityBot/1.0)", "PerplexityBot"),
            ("Mozilla/5.0 (compatible; OAI-SearchBot/1.0)", "OAI-SearchBot"),
        ]:
            vt, conf, name = classify_visitor(ua)
            self.assertEqual(vt, "ai_agent", ua)
            self.assertEqual(name, expected)
            self.assertGreaterEqual(conf, 0.9)

    def test_other_bots_and_headless(self):
        vt1, _, _ = classify_visitor("curl/8.5.0")
        self.assertEqual(vt1, "other_bot")
        vt2, _, _ = classify_visitor("Mozilla/5.0 HeadlessChrome/125.0")
        self.assertEqual(vt2, "other_bot")
        vt3, _, _ = classify_visitor("")
        self.assertEqual(vt3, "other_bot")

    def test_human_vs_unknown(self):
        chrome_ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
        # Server hit only without JS beacon -> unknown
        vt_srv, conf_srv, _ = classify_visitor(chrome_ua, is_client_js=False)
        self.assertEqual(vt_srv, "unknown")
        self.assertLess(conf_srv, 0.6)

        # Client JS without interaction -> human (medium-high confidence)
        vt_js, conf_js, _ = classify_visitor(chrome_ua, is_client_js=True, has_interaction=False)
        self.assertEqual(vt_js, "human")
        self.assertGreaterEqual(conf_js, 0.8)

        # Client JS with scroll/click -> human (high confidence)
        vt_int, conf_int, _ = classify_visitor(chrome_ua, is_client_js=True, has_interaction=True)
        self.assertEqual(vt_int, "human")
        self.assertGreater(conf_int, conf_js)

    def test_privacy_daily_hash_rotation(self):
        d1 = datetime(2026, 11, 20, 10, 0, tzinfo=timezone.utc)
        d2 = datetime(2026, 11, 21, 10, 0, tzinfo=timezone.utc)
        h1a = daily_visitor_hash("203.0.113.5", "Chrome", d1)
        h1b = daily_visitor_hash("203.0.113.5", "Chrome", d1)
        h2 = daily_visitor_hash("203.0.113.5", "Chrome", d2)
        self.assertEqual(h1a, h1b)
        self.assertNotEqual(h1a, h2)
        self.assertNotIn("203.0.113.5", h1a)

    def test_geo_and_ua_parsing(self):
        self.assertEqual(resolve_geo("", "AZ", "Baku", "Baku"), ("AZ", "Bakı", "Bakı"))
        self.assertEqual(resolve_geo("", "AZ", "Ganja", ""), ("AZ", "Gəncə", "Gəncə"))
        self.assertEqual(resolve_geo("", None, None, None), ("UNKNOWN", "Naməlum", "Naməlum"))

        dev, os_n, br = parse_ua_details(
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
            "human",
        )
        self.assertEqual((dev, os_n, br), ("mobile", "iOS", "Safari"))
        self.assertEqual(parse_primary_language("az-AZ,az;q=0.9,en;q=0.8"), "AZ")
        self.assertEqual(parse_referrer_domain("https://www.google.com/search?q=uyol"), "google.com")
        self.assertEqual(parse_referrer_domain("https://uyol.app/privacy"), "Birbaşa")
        self.assertEqual(
            parse_utm_from_path("/?utm_source=instagram&utm_medium=social&utm_campaign=launch"),
            ("/", "instagram", "social", "launch"),
        )

    def test_rate_limiter(self):
        rl = RateLimiter(max_requests=3, window_seconds=60)
        self.assertTrue(rl.allow("v1"))
        self.assertTrue(rl.allow("v1"))
        self.assertTrue(rl.allow("v1"))
        self.assertFalse(rl.allow("v1"))
        self.assertTrue(rl.allow("v2"))

    def test_multi_site_normalization_and_business_days(self):
        from app.landing_analytics import add_business_days_baku, normalize_site_host

        self.assertEqual(normalize_site_host("logistics.uyol.app"), "logistics.uyol.app")
        self.assertEqual(normalize_site_host(None, "https://logistics.uyol.app"), "logistics.uyol.app")
        self.assertEqual(normalize_site_host("www.uyol.app"), "uyol.app")
        self.assertEqual(normalize_site_host(""), "uyol.app")
        # Friday 2026-12-25 -> +2 business days = Tuesday 2026-12-29
        fri = datetime(2026, 12, 25, 10, 0, tzinfo=timezone.utc)
        self.assertEqual(add_business_days_baku(2, fri), "2026-12-29")


class TestAggregationScenariosMockedDB(unittest.TestCase):
    """Test empty data, large data, and single-region scenarios without touching live DB."""

    def _mock_conn(self, fetchone_seq=None, fetchall_seq=None):
        cur = MagicMock()
        if fetchone_seq is not None:
            cur.fetchone.side_effect = fetchone_seq
        else:
            cur.fetchone.return_value = {}
        if fetchall_seq is not None:
            cur.fetchall.side_effect = fetchall_seq
        else:
            cur.fetchall.return_value = []

        conn = MagicMock()
        conn.cursor.return_value.__enter__.return_value = cur
        cm = MagicMock()
        cm.__enter__.return_value = conn
        cm.__exit__.return_value = False
        return cm, cur

    def test_empty_database_summary_and_timeseries(self):
        s, e, ps, pe = parse_date_range("2026-01-01", "2026-03-31")
        cm, _ = self._mock_conn()
        with patch("app.stats_router.get_conn", return_value=cm):
            summary = compute_summary(s, e, ps, pe, [])
        self.assertEqual(len(summary["cards"]), 9)
        for k, v in summary["cards"].items():
            self.assertEqual(v["value"], 0, k)

        cm2, _ = self._mock_conn(fetchall_seq=[[]])
        with patch("app.stats_router.get_conn", return_value=cm2):
            ts = compute_timeseries("trips", s, e, ps, pe, "month", [], compare=False)
        self.assertEqual(len(ts["points"]), 3)
        self.assertEqual(ts["total"], 0.0)

    def test_single_region_filter_passed_to_sql(self):
        s, e, ps, pe = parse_date_range("2026-01-01", "2026-06-30")
        cm, cur = self._mock_conn(fetchall_seq=[[{"bucket": datetime(2026, 2, 1), "completed": 12, "cancelled": 3, "active": 1}]])
        with patch("app.stats_router.get_conn", return_value=cm):
            ts = compute_timeseries("trips", s, e, ps, pe, "month", [69], compare=False)
        self.assertEqual(ts["total"], 16.0)
        # Verify region_id [69] was bound in SQL parameters
        called_params = cur.execute.call_args[0][1]
        self.assertIn([69], called_params)

    def test_large_dataset_regions_with_unknown_bucket(self):
        s, e, _, _ = parse_date_range("2026-01-01", "2026-12-31")
        regions_71 = [{"id": i, "name": f"Region {i}"} for i in range(1, 72)]
        cm, _ = self._mock_conn(
            fetchall_seq=[
                regions_71,
                [{"dep_rid": 1, "out_trips": 50000, "drivers_cnt": 1200}, {"dep_rid": 0, "out_trips": 40, "drivers_cnt": 5}],
                [{"dst_rid": 2, "in_trips": 48000}],
                [{"dep_rid": 1, "users_cnt": 15000}],
                [{"dep_rid": 1, "pax_cnt": 120000}],
                [{"dep_rid": 1, "dst_rid": 2, "cnt": 8500}],
                [{"from_id": 1, "from_name": "Region 1", "to_id": 2, "to_name": "Region 2", "trips": 45000}],
            ]
        )
        with patch("app.stats_router.get_conn", return_value=cm):
            res = compute_regions_overview(s, e)
        self.assertEqual(res["total"], 72)  # 71 regions + Naməlum bucket
        self.assertEqual(res["points"][0]["name"], "Region 1")
        self.assertEqual(res["points"][0]["outgoingTrips"], 50000)
        names = [p["name"] for p in res["points"]]
        self.assertIn("Naməlum", names)


if __name__ == "__main__":
    unittest.main()
