"""
UYOL Lightweight Server Monitoring Agent (Pure Python 3 stdlib — ZERO pip dependencies).
Works identically in BOTH modes:
  1) Docker container (read-only mounts: /proc -> /host/proc, /sys -> /host/sys, / -> /rootfs, /var/run/docker.sock)
  2) Native systemd service on Linux host (reads /proc, /sys, /, /var/run/docker.sock directly)

Served directly from https://admin.uyol.app/tasks-api/monitoring/agent.py and install.sh
so each of the 4 UYOL servers can be connected with a single command.
"""

AGENT_VERSION = "1.0.0"

AGENT_PY_SOURCE = r'''#!/usr/bin/env python3
"""
UYOL Real-Time Server Monitoring Agent (v1.0.0)
Pure Python 3 standard library — zero external dependencies, read-only host inspection.
"""

import concurrent.futures
import http.client
import json
import os
import platform
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

AGENT_VERSION = "1.0.0"

SERVER_ID = os.getenv("SERVER_ID", socket.gethostname()).strip().lower()
SERVER_NAME = os.getenv("SERVER_NAME", SERVER_ID).strip()
INGEST_URL = os.getenv("INGEST_URL", "https://admin.uyol.app/tasks-api/monitoring/ingest").strip()
MONITOR_TOKEN = os.getenv("MONITOR_TOKEN", "").strip()
INTERVAL_SECONDS = max(2, min(60, int(os.getenv("INTERVAL_SECONDS", "5"))))
AGENT_MODE = os.getenv("AGENT_MODE", "docker" if os.path.exists("/host/proc") else "systemd").strip()

HOST_PROC = os.getenv("HOST_PROC", "/host/proc" if os.path.exists("/host/proc") else "/proc")
HOST_SYS = os.getenv("HOST_SYS", "/host/sys" if os.path.exists("/host/sys") else "/sys")
HOST_ROOTFS = os.getenv("HOST_ROOTFS", "/rootfs" if os.path.exists("/rootfs/etc") else "/")
DOCKER_SOCK = os.getenv("DOCKER_SOCK", "/var/run/docker.sock")

WATCHED_SYSTEMD_SERVICES = [
    s.strip()
    for s in os.getenv(
        "WATCHED_SERVICES",
        "nginx,postgresql,docker,postfix,dovecot,redis-server,fail2ban,cron",
    ).split(",")
    if s.strip()
]

SKIP_FS_TYPES = {
    "proc", "sysfs", "tmpfs", "devtmpfs", "devpts", "cgroup", "cgroup2",
    "mqueue", "hugetlbfs", "debugfs", "tracefs", "securityfs", "pstore",
    "overlay", "squashfs", "nsfs", "autofs", "fusectl", "configfs", "bpf",
    "ramfs", "rpc_pipefs", "binfmt_misc",
}


def _read_text(path: str, default: str = "") -> str:
    try:
        return Path(path).read_text(encoding="utf-8", errors="ignore")
    except Exception:
        return default


def _get_hostname() -> str:
    etc_host = _read_text(os.path.join(HOST_ROOTFS, "etc/hostname")).strip()
    if etc_host:
        return etc_host.splitlines()[0].strip()
    return socket.gethostname()


def _get_os_pretty() -> str:
    raw = _read_text(os.path.join(HOST_ROOTFS, "etc/os-release"))
    for line in raw.splitlines():
        if line.startswith("PRETTY_NAME="):
            return line.split("=", 1)[1].strip().strip('"')
    return f"{platform.system()} {platform.release()}"


def _get_primary_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(1.0)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def _read_uptime() -> float:
    raw = _read_text(os.path.join(HOST_PROC, "uptime")).strip()
    try:
        return float(raw.split()[0])
    except Exception:
        return 0.0


def _read_loadavg() -> Tuple[float, float, float]:
    raw = _read_text(os.path.join(HOST_PROC, "loadavg")).strip()
    parts = raw.split()
    if len(parts) >= 3:
        try:
            return float(parts[0]), float(parts[1]), float(parts[2])
        except Exception:
            pass
    return 0.0, 0.0, 0.0


def _read_cpu_times() -> Dict[str, Tuple[int, int, int]]:
    """Returns dict: cpu_label -> (total, idle, iowait)."""
    raw = _read_text(os.path.join(HOST_PROC, "stat"))
    out: Dict[str, Tuple[int, int, int]] = {}
    for line in raw.splitlines():
        if not line.startswith("cpu"):
            continue
        parts = line.split()
        label = parts[0]
        if label != "cpu" and not label[3:].isdigit():
            continue
        vals = [int(x) for x in parts[1:11]]
        while len(vals) < 8:
            vals.append(0)
        idle = vals[3] + vals[4]
        iowait = vals[4]
        total = sum(vals)
        out[label] = (total, idle, iowait)
    return out


def _compute_cpu(
    prev: Dict[str, Tuple[int, int, int]],
    curr: Dict[str, Tuple[int, int, int]],
) -> Dict[str, Any]:
    def _pct(label: str) -> Tuple[float, float]:
        if label not in curr or label not in prev:
            return 0.0, 0.0
        dt = curr[label][0] - prev[label][0]
        di = curr[label][1] - prev[label][1]
        dw = curr[label][2] - prev[label][2]
        if dt <= 0:
            return 0.0, 0.0
        busy = max(0.0, min(100.0, ((dt - di) / dt) * 100.0))
        iow = max(0.0, min(100.0, (dw / dt) * 100.0))
        return round(busy, 1), round(iow, 1)

    total_pct, iowait_pct = _pct("cpu")
    core_keys = sorted(
        [k for k in curr.keys() if k != "cpu" and k[3:].isdigit()],
        key=lambda k: int(k[3:]),
    )
    per_core = [_pct(k)[0] for k in core_keys]
    l1, l5, l15 = _read_loadavg()
    return {
        "percent": total_pct,
        "iowaitPercent": iowait_pct,
        "cores": len(core_keys) or (os.cpu_count() or 1),
        "perCore": per_core,
        "load1": round(l1, 2),
        "load5": round(l5, 2),
        "load15": round(l15, 2),
    }


def _read_memory() -> Dict[str, Any]:
    raw = _read_text(os.path.join(HOST_PROC, "meminfo"))
    kv: Dict[str, int] = {}
    for line in raw.splitlines():
        if ":" not in line:
            continue
        k, rest = line.split(":", 1)
        parts = rest.strip().split()
        if parts and parts[0].isdigit():
            kv[k.strip()] = int(parts[0])  # kB

    total_kb = kv.get("MemTotal", 0)
    avail_kb = kv.get("MemAvailable", kv.get("MemFree", 0) + kv.get("Buffers", 0) + kv.get("Cached", 0))
    free_kb = kv.get("MemFree", 0)
    cached_kb = kv.get("Cached", 0) + kv.get("Buffers", 0)
    used_kb = max(0, total_kb - avail_kb)
    pct = round((used_kb / total_kb) * 100.0, 1) if total_kb > 0 else 0.0

    swap_total_kb = kv.get("SwapTotal", 0)
    swap_free_kb = kv.get("SwapFree", 0)
    swap_used_kb = max(0, swap_total_kb - swap_free_kb)
    swap_pct = round((swap_used_kb / swap_total_kb) * 100.0, 1) if swap_total_kb > 0 else 0.0

    return {
        "totalMb": round(total_kb / 1024.0, 1),
        "usedMb": round(used_kb / 1024.0, 1),
        "freeMb": round(free_kb / 1024.0, 1),
        "availableMb": round(avail_kb / 1024.0, 1),
        "cachedMb": round(cached_kb / 1024.0, 1),
        "percent": pct,
        "swapTotalMb": round(swap_total_kb / 1024.0, 1),
        "swapUsedMb": round(swap_used_kb / 1024.0, 1),
        "swapPercent": swap_pct,
    }


def _read_disks() -> List[Dict[str, Any]]:
    mounts_file = os.path.join(HOST_PROC, "1/mounts")
    if not os.path.exists(mounts_file):
        mounts_file = os.path.join(HOST_PROC, "mounts")
    raw = _read_text(mounts_file)
    seen_devs = set()
    seen_mounts = set()
    disks: List[Dict[str, Any]] = []

    for line in raw.splitlines():
        parts = line.split()
        if len(parts) < 3:
            continue
        dev, mnt, fstype = parts[0], parts[1], parts[2]
        if fstype in SKIP_FS_TYPES:
            continue
        if not dev.startswith("/dev/"):
            continue
        if mnt.startswith("/snap/") or mnt.startswith("/boot/efi") or "/docker/" in mnt or "/containerd/" in mnt:
            continue
        if dev in seen_devs or mnt in seen_mounts:
            continue

        target_path = mnt if HOST_ROOTFS == "/" else os.path.join(HOST_ROOTFS, mnt.lstrip("/"))
        try:
            st = os.statvfs(target_path)
        except Exception:
            continue

        total_bytes = st.f_blocks * st.f_frsize
        if total_bytes < 100 * 1024 * 1024:  # skip tiny <100MB mounts
            continue
        free_bytes = st.f_bfree * st.f_frsize
        avail_bytes = st.f_bavail * st.f_frsize
        used_bytes = max(0, total_bytes - free_bytes)
        usable = used_bytes + avail_bytes
        pct = round((used_bytes / usable) * 100.0, 1) if usable > 0 else 0.0
        inode_pct = (
            round(((st.f_files - st.f_ffree) / st.f_files) * 100.0, 1)
            if st.f_files > 0
            else 0.0
        )

        seen_devs.add(dev)
        seen_mounts.add(mnt)
        disks.append(
            {
                "mount": mnt,
                "device": dev,
                "fsType": fstype,
                "totalGb": round(total_bytes / (1024 ** 3), 2),
                "usedGb": round(used_bytes / (1024 ** 3), 2),
                "freeGb": round(avail_bytes / (1024 ** 3), 2),
                "percent": pct,
                "inodePercent": inode_pct,
            }
        )

    disks.sort(key=lambda d: (0 if d["mount"] == "/" else 1, -d["totalGb"]))
    return disks[:10]


def _read_disk_io_sectors() -> Tuple[int, int]:
    raw = _read_text(os.path.join(HOST_PROC, "diskstats"))
    read_sec = 0
    write_sec = 0
    for line in raw.splitlines():
        parts = line.split()
        if len(parts) < 10:
            continue
        name = parts[2]
        if name.startswith(("loop", "ram", "dm-")):
            continue
        # Count whole disks (sda, vda, xvda, nvme0n1) to avoid double counting partitions
        if name.startswith("nvme"):
            if "p" in name.split("n", 1)[-1]:
                continue
        elif name[-1].isdigit():
            continue
        try:
            read_sec += int(parts[5])
            write_sec += int(parts[9])
        except Exception:
            continue
    return read_sec, write_sec


def _read_net_counters() -> Tuple[int, int, List[Dict[str, Any]]]:
    raw = _read_text(os.path.join(HOST_PROC, "net/dev"))
    total_rx = 0
    total_tx = 0
    ifaces: List[Dict[str, Any]] = []
    for line in raw.splitlines()[2:]:
        if ":" not in line:
            continue
        iface, data = line.split(":", 1)
        iface = iface.strip()
        if iface == "lo" or iface.startswith(("veth", "br-", "docker", "virbr")):
            continue
        cols = data.split()
        if len(cols) < 10:
            continue
        rx_b = int(cols[0])
        tx_b = int(cols[8])
        total_rx += rx_b
        total_tx += tx_b
        ifaces.append({"name": iface, "rxBytes": rx_b, "txBytes": tx_b})
    return total_rx, total_tx, ifaces[:6]


def _read_tcp_states() -> Tuple[int, int]:
    established = 0
    time_wait = 0
    for fname in ("net/tcp", "net/tcp6"):
        raw = _read_text(os.path.join(HOST_PROC, fname))
        for line in raw.splitlines()[1:]:
            cols = line.split()
            if len(cols) < 4:
                continue
            st = cols[3]
            if st == "01":
                established += 1
            elif st == "06":
                time_wait += 1
    return established, time_wait


def _read_top_processes(
    prev_proc_cpu: Dict[int, int],
    dt_cpu_ticks: int,
    total_mem_kb: int,
    cores: int,
) -> Tuple[List[Dict[str, Any]], Dict[int, int]]:
    curr_proc_cpu: Dict[int, int] = {}
    procs: List[Dict[str, Any]] = []
    try:
        entries = os.listdir(HOST_PROC)
    except Exception:
        return [], {}

    for entry in entries:
        if not entry.isdigit():
            continue
        pid = int(entry)
        pdir = os.path.join(HOST_PROC, entry)
        stat_raw = _read_text(os.path.join(pdir, "stat"))
        if not stat_raw or ")" not in stat_raw:
            continue
        try:
            rparen = stat_raw.rfind(")")
            comm = stat_raw[stat_raw.find("(") + 1 : rparen]
            rest = stat_raw[rparen + 2 :].split()
            state = rest[0]
            utime = int(rest[11])
            stime = int(rest[12])
            rss_pages = int(rest[21])
        except Exception:
            continue

        proc_ticks = utime + stime
        curr_proc_cpu[pid] = proc_ticks

        cpu_pct = 0.0
        if pid in prev_proc_cpu and dt_cpu_ticks > 0:
            dp = max(0, proc_ticks - prev_proc_cpu[pid])
            cpu_pct = round((dp / dt_cpu_ticks) * 100.0 * max(1, cores), 1)
            cpu_pct = min(cpu_pct, 100.0 * max(1, cores))

        ram_kb = rss_pages * (os.sysconf("SC_PAGE_SIZE") // 1024 if hasattr(os, "sysconf") else 4)
        ram_mb = round(ram_kb / 1024.0, 1)
        ram_pct = round((ram_kb / total_mem_kb) * 100.0, 1) if total_mem_kb > 0 else 0.0

        if cpu_pct > 0.0 or ram_mb >= 10.0:
            procs.append(
                {
                    "pid": pid,
                    "name": comm[:48],
                    "cpuPercent": cpu_pct,
                    "ramMb": ram_mb,
                    "ramPercent": ram_pct,
                    "state": state,
                }
            )

    procs.sort(key=lambda p: (p["cpuPercent"], p["ramMb"]), reverse=True)
    return procs[:8], curr_proc_cpu


class _UnixHTTPConnection(http.client.HTTPConnection):
    def __init__(self, sock_path: str, timeout: float = 2.0):
        super().__init__("localhost", timeout=timeout)
        self._sock_path = sock_path

    def connect(self):
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        sock.settimeout(self.timeout)
        sock.connect(self._sock_path)
        self.sock = sock


def _docker_get_json(path: str, timeout: float = 2.0) -> Any:
    conn = _UnixHTTPConnection(DOCKER_SOCK, timeout=timeout)
    try:
        conn.request("GET", path)
        resp = conn.getresponse()
        body = resp.read()
        if resp.status >= 400:
            return None
        return json.loads(body.decode("utf-8", errors="ignore"))
    except Exception:
        return None
    finally:
        try:
            conn.close()
        except Exception:
            pass


def _collect_docker_containers() -> List[Dict[str, Any]]:
    if not os.path.exists(DOCKER_SOCK):
        return []
    raw_list = _docker_get_json("/containers/json?all=1", timeout=2.5)
    if not isinstance(raw_list, list):
        return []

    def _inspect_one(item: Dict[str, Any]) -> Dict[str, Any]:
        cid = str(item.get("Id") or "")
        names = item.get("Names") or []
        name = (names[0].lstrip("/") if names else cid[:12]) or cid[:12]
        state = str(item.get("State") or "unknown").lower()
        status_text = str(item.get("Status") or "")
        image = str(item.get("Image") or "")

        health = "none"
        low_status = status_text.lower()
        if "(healthy)" in low_status:
            health = "healthy"
        elif "(unhealthy)" in low_status:
            health = "unhealthy"
        elif "(health: starting)" in low_status:
            health = "starting"

        ports_fmt: List[str] = []
        for p in item.get("Ports") or []:
            pub = p.get("PublicPort")
            priv = p.get("PrivatePort")
            if pub and priv:
                ports_fmt.append(f"{pub}->{priv}")
            elif priv:
                ports_fmt.append(str(priv))
        ports_str = ", ".join(dict.fromkeys(ports_fmt))[:80]

        restart_count = 0
        cpu_pct = 0.0
        ram_mb = 0.0
        ram_limit_mb = 0.0
        ram_pct = 0.0

        info = _docker_get_json(f"/containers/{cid}/json", timeout=1.5)
        if isinstance(info, dict):
            restart_count = int(info.get("RestartCount") or 0)
            st_obj = info.get("State") or {}
            if isinstance(st_obj.get("Health"), dict) and st_obj["Health"].get("Status"):
                health = str(st_obj["Health"]["Status"]).lower()

        if state == "running":
            stats = _docker_get_json(f"/containers/{cid}/stats?stream=false&one-shot=true", timeout=1.8)
            if isinstance(stats, dict):
                mem = stats.get("memory_stats") or {}
                usage = int(mem.get("usage") or 0)
                cache = int((mem.get("stats") or {}).get("cache") or (mem.get("stats") or {}).get("inactive_file") or 0)
                used_b = max(0, usage - cache)
                limit_b = int(mem.get("limit") or 0)
                ram_mb = round(used_b / (1024 * 1024), 1)
                ram_limit_mb = round(limit_b / (1024 * 1024), 1) if limit_b > 0 else 0.0
                if limit_b > 0:
                    ram_pct = round((used_b / limit_b) * 100.0, 1)

                c_stats = stats.get("cpu_stats") or {}
                p_stats = stats.get("precpu_stats") or {}
                c_total = int((c_stats.get("cpu_usage") or {}).get("total_usage") or 0)
                p_total = int((p_stats.get("cpu_usage") or {}).get("total_usage") or 0)
                c_sys = int(c_stats.get("system_cpu_usage") or 0)
                p_sys = int(p_stats.get("system_cpu_usage") or 0)
                n_cpus = int(c_stats.get("online_cpus") or len((c_stats.get("cpu_usage") or {}).get("percpu_usage") or []) or 1)
                if c_total > p_total and c_sys > p_sys:
                    cpu_pct = round(((c_total - p_total) / (c_sys - p_sys)) * n_cpus * 100.0, 1)

        return {
            "id": cid[:12],
            "name": name,
            "image": image,
            "state": state,
            "status": status_text,
            "health": health,
            "restartCount": restart_count,
            "cpuPercent": cpu_pct,
            "ramMb": ram_mb,
            "ramLimitMb": ram_limit_mb,
            "ramPercent": ram_pct,
            "ports": ports_str,
        }

    max_workers = min(8, max(1, len(raw_list)))
    with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
        results = list(pool.map(_inspect_one, raw_list))

    results.sort(key=lambda c: (0 if c["state"] != "running" else 1, c["name"]))
    return results


def _collect_systemd_services() -> List[Dict[str, str]]:
    if AGENT_MODE == "docker":
        return []
    services: List[Dict[str, str]] = []
    for svc in WATCHED_SYSTEMD_SERVICES:
        try:
            proc = subprocess.run(
                ["systemctl", "is-active", svc],
                capture_output=True,
                text=True,
                timeout=1.5,
            )
            st = (proc.stdout or proc.stderr or "").strip().lower()
            if st in ("active", "activating", "failed", "deactivating", "reloading"):
                services.append({"name": svc, "status": st})
        except Exception:
            break
    return services


def _post_snapshot(payload: Dict[str, Any]) -> Tuple[bool, str]:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    req = urllib.request.Request(
        INGEST_URL,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Monitor-Token": MONITOR_TOKEN,
            "User-Agent": f"uyol-monitor-agent/{AGENT_VERSION}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return 200 <= resp.status < 300, f"HTTP {resp.status}"
    except urllib.error.HTTPError as exc:
        return False, f"HTTP {exc.code}: {exc.read().decode('utf-8', errors='ignore')[:160]}"
    except Exception as exc:
        return False, str(exc)[:160]


def main() -> None:
    if not MONITOR_TOKEN:
        print("ERROR: MONITOR_TOKEN env variable is required.", file=sys.stderr)
        sys.exit(1)

    print(
        f"[uyol-monitor-agent v{AGENT_VERSION}] Starting server_id={SERVER_ID} mode={AGENT_MODE} interval={INTERVAL_SECONDS}s -> {INGEST_URL}",
        flush=True,
    )

    prev_cpu = _read_cpu_times()
    prev_net_rx, prev_net_tx, _ = _read_net_counters()
    prev_disk_r, prev_disk_w = _read_disk_io_sectors()
    prev_proc_cpu: Dict[int, int] = {}
    prev_ts = time.monotonic()

    # Warm-up 1s so first report already has accurate CPU/net rates
    time.sleep(1.0)

    while True:
        loop_start = time.monotonic()
        try:
            now_mono = time.monotonic()
            dt = max(0.5, now_mono - prev_ts)

            curr_cpu = _read_cpu_times()
            cpu_data = _compute_cpu(prev_cpu, curr_cpu)
            dt_cpu_ticks = 0
            if "cpu" in curr_cpu and "cpu" in prev_cpu:
                dt_cpu_ticks = max(0, curr_cpu["cpu"][0] - prev_cpu["cpu"][0])

            mem_data = _read_memory()
            disks_data = _read_disks()

            curr_disk_r, curr_disk_w = _read_disk_io_sectors()
            disk_read_kbps = round((max(0, curr_disk_r - prev_disk_r) * 512.0 / 1024.0) / dt, 1)
            disk_write_kbps = round((max(0, curr_disk_w - prev_disk_w) * 512.0 / 1024.0) / dt, 1)

            curr_rx, curr_tx, ifaces = _read_net_counters()
            rx_kbps = round((max(0, curr_rx - prev_net_rx) / 1024.0) / dt, 1)
            tx_kbps = round((max(0, curr_tx - prev_net_tx) / 1024.0) / dt, 1)
            tcp_est, tcp_tw = _read_tcp_states()

            total_mem_kb = int(mem_data["totalMb"] * 1024)
            top_procs, curr_proc_cpu = _read_top_processes(
                prev_proc_cpu, dt_cpu_ticks, total_mem_kb, cpu_data["cores"]
            )
            containers = _collect_docker_containers()
            services = _collect_systemd_services()

            snapshot = {
                "serverId": SERVER_ID,
                "serverName": SERVER_NAME,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "host": {
                    "hostname": _get_hostname(),
                    "os": _get_os_pretty(),
                    "kernel": platform.release(),
                    "arch": platform.machine(),
                    "ip": _get_primary_ip(),
                    "uptimeSeconds": int(_read_uptime()),
                    "agentVersion": AGENT_VERSION,
                    "mode": AGENT_MODE,
                },
                "cpu": cpu_data,
                "memory": mem_data,
                "disks": disks_data,
                "diskIo": {
                    "readKbps": disk_read_kbps,
                    "writeKbps": disk_write_kbps,
                },
                "network": {
                    "rxKbps": rx_kbps,
                    "txKbps": tx_kbps,
                    "totalRxGb": round(curr_rx / (1024 ** 3), 2),
                    "totalTxGb": round(curr_tx / (1024 ** 3), 2),
                    "tcpEstablished": tcp_est,
                    "tcpTimeWait": tcp_tw,
                    "interfaces": ifaces,
                },
                "processes": top_procs,
                "containers": containers,
                "services": services,
            }

            ok, msg = _post_snapshot(snapshot)
            if not ok:
                print(f"[uyol-monitor-agent] ingest failed: {msg}", file=sys.stderr, flush=True)

            prev_cpu = curr_cpu
            prev_net_rx, prev_net_tx = curr_rx, curr_tx
            prev_disk_r, prev_disk_w = curr_disk_r, curr_disk_w
            prev_proc_cpu = curr_proc_cpu
            prev_ts = now_mono
        except Exception as exc:
            print(f"[uyol-monitor-agent] loop error: {exc}", file=sys.stderr, flush=True)

        elapsed = time.monotonic() - loop_start
        sleep_for = max(0.5, INTERVAL_SECONDS - elapsed)
        time.sleep(sleep_for)


if __name__ == "__main__":
    main()
'''


def build_install_script(
    *,
    ingest_url: str,
    agent_url: str,
    token: str,
    server_id: str,
    server_name: str,
    mode: str = "auto",
    interval_seconds: int = 5,
) -> str:
    safe_mode = mode if mode in ("auto", "docker", "systemd") else "auto"
    safe_interval = max(2, min(60, int(interval_seconds)))
    return f"""#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# UYOL Real-Time Server Monitoring Agent — Dual Installer (Docker / systemd)
# Server ID : {server_id}
# Server    : {server_name}
# Mode      : {safe_mode} (auto = Docker if available, otherwise native systemd)
# ==============================================================================

SERVER_ID="{server_id}"
SERVER_NAME="{server_name}"
INGEST_URL="{ingest_url}"
AGENT_URL="{agent_url}"
MONITOR_TOKEN="{token}"
MODE="{safe_mode}"
INTERVAL_SECONDS="{safe_interval}"
INSTALL_DIR="/opt/uyol-monitor-agent"

if [ "$(id -u)" -ne 0 ]; then
  echo "Zəhmət olmasa root və ya sudo ilə işlədin: curl ... | sudo bash"
  exit 1
fi

echo "==> UYOL Monitorinq Agenti quraşdırılır (server=$SERVER_ID, rejim=$MODE)..."
mkdir -p "$INSTALL_DIR"

curl -fsSL -H "X-Monitor-Token: $MONITOR_TOKEN" "$AGENT_URL" -o "$INSTALL_DIR/agent.py"
chmod 755 "$INSTALL_DIR/agent.py"

RESOLVED_MODE="$MODE"
if [ "$MODE" = "auto" ]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    RESOLVED_MODE="docker"
  else
    RESOLVED_MODE="systemd"
  fi
fi

echo "==> Seçilmiş işləmə rejimi: $RESOLVED_MODE"

if [ "$RESOLVED_MODE" = "docker" ]; then
  # Pick an already-cached local Python image first to avoid slow/blocked Docker Hub pulls
  BASE_IMAGE="python:3.12-alpine"
  for cand in python:3.12-alpine python:3.12-slim python:3.11-alpine python:3.11-slim python:3-alpine; do
    if docker image inspect "$cand" >/dev/null 2>&1; then
      BASE_IMAGE="$cand"
      break
    fi
  done

  cat > "$INSTALL_DIR/Dockerfile" << DOCKEREOF
FROM $BASE_IMAGE
WORKDIR /app
COPY agent.py /app/agent.py
ENV PYTHONUNBUFFERED=1
CMD ["python3", "/app/agent.py"]
DOCKEREOF

  echo "==> Docker image hazırlanır (uyol-monitor-agent:latest · base=$BASE_IMAGE)..."
  if docker build -q -t uyol-monitor-agent:latest "$INSTALL_DIR"; then
    # Stop systemd service if previously installed
    if systemctl is-active --quiet uyol-monitor-agent 2>/dev/null; then
      systemctl stop uyol-monitor-agent || true
      systemctl disable uyol-monitor-agent || true
    fi

    docker stop uyol-monitor-agent >/dev/null 2>&1 || true
    docker rm uyol-monitor-agent >/dev/null 2>&1 || true

    DOCKER_SOCK_ARGS=""
    if [ -S /var/run/docker.sock ]; then
      DOCKER_SOCK_ARGS="-v /var/run/docker.sock:/var/run/docker.sock:ro"
    fi

    # All host mounts are strictly READ-ONLY (:ro)
    docker run -d \\
      --name uyol-monitor-agent \\
      --restart unless-stopped \\
      --pid=host \\
      --net=host \\
      --memory="128m" \\
      -v /proc:/host/proc:ro \\
      -v /sys:/host/sys:ro \\
      -v /:/rootfs:ro \\
      $DOCKER_SOCK_ARGS \\
      -e SERVER_ID="$SERVER_ID" \\
      -e SERVER_NAME="$SERVER_NAME" \\
      -e INGEST_URL="$INGEST_URL" \\
      -e MONITOR_TOKEN="$MONITOR_TOKEN" \\
      -e INTERVAL_SECONDS="$INTERVAL_SECONDS" \\
      -e AGENT_MODE="docker" \\
      uyol-monitor-agent:latest

    echo ""
    echo "✓ UYOL Monitorinq Agenti (Docker Read-Only) uğurla işə salındı!"
    docker ps --filter name=uyol-monitor-agent --format "table {{{{.Names}}}}\\t{{{{.Status}}}}"
  elif [ "$MODE" = "auto" ] && command -v python3 >/dev/null 2>&1; then
    echo "⚠ Docker Hub-dan image yüklənə bilmədi — avtomatik native systemd (Python 3) rejiminə keçilir..."
    RESOLVED_MODE="systemd"
  else
    echo "XƏTA: Docker image qurula bilmədi. Alternativ olaraq &mode=systemd ilə quraşdıra bilərsiniz."
    exit 1
  fi
fi

if [ "$RESOLVED_MODE" = "systemd" ]; then
  # Stop docker container if previously installed
  if command -v docker >/dev/null 2>&1; then
    docker stop uyol-monitor-agent >/dev/null 2>&1 || true
    docker rm uyol-monitor-agent >/dev/null 2>&1 || true
  fi

  if ! command -v python3 >/dev/null 2>&1; then
    echo "XƏTA: python3 tapılmadı. Zəhmət olmasa quraşdırın: apt-get install -y python3"
    exit 1
  fi

  cat > "$INSTALL_DIR/.env" << ENVEOF
SERVER_ID=$SERVER_ID
SERVER_NAME=$SERVER_NAME
INGEST_URL=$INGEST_URL
MONITOR_TOKEN=$MONITOR_TOKEN
INTERVAL_SECONDS=$INTERVAL_SECONDS
AGENT_MODE=systemd
ENVEOF
  chmod 600 "$INSTALL_DIR/.env"

  cat > /etc/systemd/system/uyol-monitor-agent.service << 'SVCEOF'
[Unit]
Description=UYOL Real-Time Server Monitoring Agent
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=simple
EnvironmentFile=/opt/uyol-monitor-agent/.env
ExecStart=/usr/bin/python3 /opt/uyol-monitor-agent/agent.py
Restart=always
RestartSec=5
MemoryMax=128M

[Install]
WantedBy=multi-user.target
SVCEOF

  systemctl daemon-reload
  systemctl enable --now uyol-monitor-agent
  systemctl restart uyol-monitor-agent

  echo ""
  echo "✓ UYOL Monitorinq Agenti (systemd) uğurla işə salındı!"
  systemctl --no-pager --full status uyol-monitor-agent | head -n 12
fi

echo ""
echo "İndi https://admin.uyol.app/admin/servers səhifəsini açaraq '$SERVER_NAME' serverini canlı izləyə bilərsiniz."
"""
