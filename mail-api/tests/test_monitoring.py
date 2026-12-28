import os
import tempfile
import unittest

# Ensure SECRET_KEY_PATH points to a writable temp location during CI unit tests
os.environ.setdefault("SECRET_KEY_PATH", os.path.join(tempfile.gettempdir(), "uyol-ci-test", "secret.key"))

from app.monitoring_agent_src import AGENT_PY_SOURCE, build_install_script
from app.monitoring_router import (
    DEFAULT_SERVERS,
    build_monitoring_summary,
    evaluate_snapshot_alerts,
    get_monitor_ingest_token,
)


class TestServerMonitoring(unittest.TestCase):
    def test_agent_python_source_compiles(self):
        compile(AGENT_PY_SOURCE, "agent.py", "exec")

    def test_dual_install_script_generation(self):
        script = build_install_script(
            ingest_url="https://admin.uyol.app/tasks-api/monitoring/ingest",
            agent_url="https://admin.uyol.app/tasks-api/monitoring/agent.py",
            token="uyol_mon_test_token_123456",
            server_id="erp",
            server_name="ERP (Logistics)",
            mode="auto",
            interval_seconds=5,
        )
        self.assertIn('SERVER_ID="erp"', script)
        self.assertIn('RESOLVED_MODE="docker"', script)
        self.assertIn('RESOLVED_MODE="systemd"', script)
        self.assertIn("-v /proc:/host/proc:ro", script)
        self.assertIn("uyol-monitor-agent.service", script)

    def test_default_four_servers_registered(self):
        ids = [s["serverId"] for s in DEFAULT_SERVERS]
        self.assertEqual(ids, ["uyol-admin", "erp", "account", "mail"])

    def test_alert_evaluation_thresholds_and_containers(self):
        settings = {
            "cpuWarn": 85,
            "cpuCrit": 95,
            "ramWarn": 85,
            "ramCrit": 95,
            "diskWarn": 85,
            "diskCrit": 90,
        }
        # Healthy snapshot -> 0 alerts
        healthy = {
            "cpu": {"percent": 22.5},
            "memory": {"percent": 54.0},
            "disks": [{"mount": "/", "percent": 45.0, "freeGb": 50.0}],
            "containers": [{"name": "uyol-admin", "state": "running", "health": "healthy"}],
        }
        self.assertEqual(evaluate_snapshot_alerts("uyol-admin", "UYOL + Admin Panel", healthy, settings), [])

        # Critical CPU + Warning RAM + Critical Disk + Down Container
        stressed = {
            "cpu": {"percent": 97.2},
            "memory": {"percent": 88.0},
            "disks": [{"mount": "/", "percent": 92.5, "freeGb": 3.1}],
            "containers": [
                {"name": "uyol-admin", "state": "running", "health": "healthy"},
                {"name": "uyol-mail-api", "state": "exited", "health": "none"},
            ],
        }
        alerts = evaluate_snapshot_alerts("uyol-admin", "UYOL + Admin Panel", stressed, settings)
        by_key = {a["ruleKey"]: a for a in alerts}
        self.assertEqual(by_key["cpu_high"]["severity"], "critical")
        self.assertEqual(by_key["ram_high"]["severity"], "warning")
        self.assertEqual(by_key["disk_high"]["severity"], "critical")
        self.assertEqual(by_key["container_down"]["severity"], "critical")
        self.assertIn("uyol-mail-api", by_key["container_down"]["message"])

    def test_ingest_token_generated(self):
        tok = get_monitor_ingest_token()
        self.assertTrue(len(tok) >= 16)

    def test_summary_structure(self):
        summary = build_monitoring_summary()
        self.assertIn("overallStatus", summary)
        self.assertIn("totals", summary)
        self.assertGreaterEqual(len(summary["servers"]), 4)


if __name__ == "__main__":
    unittest.main()
