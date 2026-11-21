import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from psycopg2.extras import RealDictCursor

from .cache import stats_cache
from .db import get_conn

logger = logging.getLogger("uyol-stats")

BAKU_TZ = ZoneInfo(os.getenv("ANALYTICS_TIMEZONE", "Asia/Baku"))
CACHE_TTL = int(os.getenv("STATS_CACHE_TTL", "60"))

# Recursive CTE mapping every location_id (district/city/metro/region) to its top-level REGION row.
LOC_ROOT_CTE = """
WITH RECURSIVE loc_root AS (
    SELECT id, id AS root_id, name AS root_name, type, parent_id
    FROM locations
    WHERE parent_id IS NULL OR type = 'REGION'
    UNION ALL
    SELECT l.id, r.root_id, r.root_name, l.type, l.parent_id
    FROM locations l
    JOIN loc_root r ON l.parent_id = r.id
    WHERE l.type <> 'REGION'
)
"""

AZ_MONTHS = ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"]
AZ_WEEKDAYS = ["B.e", "Ç.a", "Çər", "C.a", "Cüm", "Şən", "Baz"]


def parse_date_range(
    from_str: Optional[str], to_str: Optional[str]
) -> Tuple[datetime, datetime, datetime, datetime]:
    """
    Parse ISO date/datetime strings in Asia/Baku timezone.
    Returns (start_naive_baku, end_naive_baku, prev_start_naive_baku, prev_end_naive_baku).
    Note: Most uyol_db timestamp columns are `timestamp without time zone` stored in UTC/server time;
    we normalize range boundaries cleanly in Asia/Baku and convert consistently.
    """
    now_baku = datetime.now(BAKU_TZ)
    if to_str:
        try:
            dt_to = datetime.fromisoformat(to_str.replace("Z", "+00:00"))
            if dt_to.tzinfo is None:
                dt_to = dt_to.replace(hour=23, minute=59, second=59, tzinfo=BAKU_TZ)
            else:
                dt_to = dt_to.astimezone(BAKU_TZ)
        except ValueError:
            dt_to = now_baku
    else:
        dt_to = now_baku

    if from_str:
        try:
            dt_from = datetime.fromisoformat(from_str.replace("Z", "+00:00"))
            if dt_from.tzinfo is None:
                dt_from = dt_from.replace(hour=0, minute=0, second=0, tzinfo=BAKU_TZ)
            else:
                dt_from = dt_from.astimezone(BAKU_TZ)
        except ValueError:
            dt_from = dt_to - timedelta(days=365)
    else:
        dt_from = dt_to - timedelta(days=365)

    if dt_from > dt_to:
        dt_from, dt_to = dt_to - timedelta(days=30), dt_to

    delta = dt_to - dt_from
    prev_end = dt_from
    prev_start = prev_end - delta

    # Convert to UTC-naive to match PostgreSQL `timestamp without time zone` (UTC)
    def to_utc_naive(dt: datetime) -> datetime:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)

    return (
        to_utc_naive(dt_from),
        to_utc_naive(dt_to),
        to_utc_naive(prev_start),
        to_utc_naive(prev_end),
    )


def parse_region_ids(regions: Optional[str]) -> List[int]:
    if not regions:
        return []
    out: List[int] = []
    for part in regions.split(","):
        p = part.strip()
        if p.isdigit():
            out.append(int(p))
    return sorted(set(out))


def calc_delta_pct(current: float, previous: float) -> Optional[float]:
    if previous == 0:
        if current == 0:
            return 0.0
        return 100.0
    return round(((current - previous) / abs(previous)) * 100.0, 1)


def format_bucket_label(dt: datetime, group_by: str) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc).astimezone(BAKU_TZ)
    else:
        dt = dt.astimezone(BAKU_TZ)
    m = AZ_MONTHS[dt.month - 1]
    if group_by == "day":
        return f"{dt.day:02d} {m}"
    if group_by == "week":
        return f"{dt.day:02d} {m}"
    return f"{m} {dt.year}"


def trunc_unit(group_by: str) -> str:
    return group_by if group_by in ("day", "week", "month") else "month"


def normalize_region_name(name: Optional[str]) -> str:
    if not name or not str(name).strip():
        return "Naməlum"
    cleaned = str(name).strip()
    # Normalize minor suffix inconsistencies from locations table
    if cleaned == "Gəncə (Nizami ray)":
        return "Gəncə"
    if cleaned == "Babək Rayonu":
        return "Babək"
    return cleaned


def generate_buckets(start_utc: datetime, end_utc: datetime, group_by: str) -> List[datetime]:
    """Generate continuous time buckets in Asia/Baku so charts never have missing gaps."""
    s_baku = start_utc.replace(tzinfo=timezone.utc).astimezone(BAKU_TZ)
    e_baku = end_utc.replace(tzinfo=timezone.utc).astimezone(BAKU_TZ)
    buckets: List[datetime] = []

    if group_by == "day":
        cur = s_baku.replace(hour=0, minute=0, second=0, microsecond=0)
        end_cap = e_baku.replace(hour=0, minute=0, second=0, microsecond=0)
        while cur <= end_cap and len(buckets) < 400:
            buckets.append(cur)
            cur += timedelta(days=1)
    elif group_by == "week":
        cur = (s_baku - timedelta(days=s_baku.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
        end_cap = e_baku.replace(hour=0, minute=0, second=0, microsecond=0)
        while cur <= end_cap and len(buckets) < 200:
            buckets.append(cur)
            cur += timedelta(weeks=1)
    else:
        cur = s_baku.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        end_cap = e_baku.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        while cur <= end_cap and len(buckets) < 60:
            buckets.append(cur)
            if cur.month == 12:
                cur = cur.replace(year=cur.year + 1, month=1)
            else:
                cur = cur.replace(month=cur.month + 1)
    return buckets


def bucket_key_str(dt: Any, group_by: str) -> str:
    if isinstance(dt, datetime):
        if dt.tzinfo is not None:
            dt = dt.astimezone(BAKU_TZ)
        if group_by == "month":
            return dt.strftime("%Y-%m")
        return dt.strftime("%Y-%m-%d")
    return str(dt)[:10]


def sql_bucket_expr(col: str, group_by: str) -> str:
    unit = trunc_unit(group_by)
    # Convert UTC timestamp (naive or timestamptz) to Asia/Baku local time before date_trunc
    return f"date_trunc('{unit}', ({col} AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Baku')"


def sql_bucket_expr_tz(col: str, group_by: str) -> str:
    unit = trunc_unit(group_by)
    return f"date_trunc('{unit}', {col} AT TIME ZONE 'Asia/Baku')"


def _region_trip_filter(region_ids: List[int], trip_alias: str = "t") -> Tuple[str, List[Any]]:
    if not region_ids:
        return "", []
    sql = f"""
      AND (
        EXISTS (SELECT 1 FROM loc_root lr WHERE lr.id = {trip_alias}.departure_location_id AND lr.root_id = ANY(%s))
        OR EXISTS (SELECT 1 FROM loc_root lr WHERE lr.id = {trip_alias}.destination_location_id AND lr.root_id = ANY(%s))
      )
    """
    return sql, [region_ids, region_ids]


def compute_summary(
    start_utc: datetime,
    end_utc: datetime,
    prev_start: datetime,
    prev_end: datetime,
    region_ids: List[int],
) -> Dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            def period_counts(p_start: datetime, p_end: datetime) -> Dict[str, int]:
                # 1-3: Users, Drivers, Entrepreneurs (cumulative active up to p_end or created in range?
                # User/Driver/Entrepreneur cards show totals as of period end, with delta vs previous period end!)
                cur.execute(
                    """
                    SELECT
                        COUNT(DISTINCT u.id) FILTER (WHERE r.name = 'USER') AS users_cnt,
                        COUNT(DISTINCT u.id) FILTER (WHERE r.name = 'DRIVER' OR u.is_driver = true) AS drivers_cnt,
                        COUNT(DISTINCT u.id) FILTER (WHERE r.name IN ('OWNER', 'LEGAL_ENTITY', 'INDIVIDUAL')) AS owners_cnt
                    FROM users u
                    LEFT JOIN users_roles ur ON u.id = ur.user_id
                    LEFT JOIN roles r ON r.id = ur.role_id
                    WHERE u.deleted = false AND (u.created_at IS NULL OR u.created_at <= %s)
                    """,
                    (p_end,),
                )
                u_row = cur.fetchone() or {}

                # 4-5: Trips (completed in range, active right now / in range)
                reg_sql, reg_params = _region_trip_filter(region_ids, "t")
                cur.execute(
                    f"""
                    {LOC_ROOT_CTE}
                    SELECT
                        COUNT(*) FILTER (WHERE t.status = 'COMPLETED' AND t.created_at BETWEEN %s AND %s) AS completed_trips,
                        COUNT(*) FILTER (WHERE t.status IN ('PUBLISHED', 'ACTIVE', 'IN_PROGRESS', 'STARTED')) AS active_trips_live,
                        COUNT(*) FILTER (WHERE t.status IN ('PUBLISHED', 'ACTIVE', 'IN_PROGRESS', 'STARTED') AND t.created_at BETWEEN %s AND %s) AS active_trips_period
                    FROM trips t
                    WHERE 1=1 {reg_sql}
                    """,
                    [p_start, p_end, p_start, p_end] + reg_params,
                )
                t_row = cur.fetchone() or {}

                # 6-7: Parcels (package_booking_items + u_send_packages + driver_trip_parcels)
                cur.execute(
                    f"""
                    {LOC_ROOT_CTE}
                    SELECT
                        COUNT(*) FILTER (WHERE pbi.status IN ('COMPLETED', 'DELIVERED')) AS delivered_pbi,
                        COUNT(*) FILTER (WHERE pbi.status NOT IN ('COMPLETED', 'DELIVERED', 'CANCELLED', 'EXPIRED')) AS undelivered_pbi
                    FROM package_booking_items pbi
                    JOIN bookings b ON b.id = pbi.booking_id
                    JOIN trips t ON t.id = b.trip_id
                    WHERE pbi.created_at BETWEEN %s AND %s {reg_sql}
                    """,
                    [p_start, p_end] + reg_params,
                )
                pbi_row = cur.fetchone() or {}

                cur.execute(
                    f"""
                    {LOC_ROOT_CTE}
                    SELECT
                        COUNT(*) FILTER (WHERE dtp.status IN ('DROPPED_OFF', 'COMPLETED', 'DELIVERED')) AS delivered_dtp,
                        COUNT(*) FILTER (WHERE dtp.status NOT IN ('DROPPED_OFF', 'COMPLETED', 'DELIVERED', 'CANCELLED')) AS undelivered_dtp
                    FROM driver_trip_parcels dtp
                    JOIN trips t ON t.id = dtp.trip_id
                    WHERE (dtp.created_at AT TIME ZONE 'UTC') BETWEEN %s AND %s {reg_sql}
                    """,
                    [p_start, p_end] + reg_params,
                )
                dtp_row = cur.fetchone() or {}

                usend_del = 0
                usend_undel = 0
                if not region_ids:
                    cur.execute(
                        """
                        SELECT
                            COUNT(*) FILTER (WHERE status IN ('COMPLETED', 'DELIVERED')) AS d,
                            COUNT(*) FILTER (WHERE status NOT IN ('COMPLETED', 'DELIVERED', 'CANCELLED', 'DRAFT')) AS u
                        FROM u_send_packages
                        WHERE (created_at AT TIME ZONE 'UTC') BETWEEN %s AND %s
                        """,
                        (p_start, p_end),
                    )
                    us_row = cur.fetchone() or {}
                    usend_del = int(us_row.get("d") or 0)
                    usend_undel = int(us_row.get("u") or 0)

                # 8-9: Passengers delivered vs undelivered
                cur.execute(
                    f"""
                    {LOC_ROOT_CTE}
                    SELECT
                        COUNT(*) FILTER (
                            WHERE b.status IN ('PAID', 'COMPLETED', 'CONFIRMED')
                              AND (t.status = 'COMPLETED' OR bp.pickup_status = 'DROPPED_OFF')
                        ) AS delivered_pax,
                        COUNT(*) FILTER (
                            WHERE b.status IN ('PAID', 'CONFIRMED', 'PENDING')
                              AND t.status NOT IN ('COMPLETED', 'CANCELLED')
                              AND COALESCE(bp.pickup_status, 'WAITING') <> 'DROPPED_OFF'
                        ) AS undelivered_pax
                    FROM booking_passengers bp
                    JOIN bookings b ON b.id = bp.booking_id
                    JOIN trips t ON t.id = b.trip_id
                    WHERE bp.created_at BETWEEN %s AND %s {reg_sql}
                    """,
                    [p_start, p_end] + reg_params,
                )
                pax_row = cur.fetchone() or {}

                return {
                    "users": int(u_row.get("users_cnt") or 0),
                    "drivers": int(u_row.get("drivers_cnt") or 0),
                    "entrepreneurs": int(u_row.get("owners_cnt") or 0),
                    "completedTrips": int(t_row.get("completed_trips") or 0),
                    "activeTrips": int(t_row.get("active_trips_live") or 0),
                    "activeTripsPeriod": int(t_row.get("active_trips_period") or 0),
                    "deliveredParcels": int(pbi_row.get("delivered_pbi") or 0)
                    + int(dtp_row.get("delivered_dtp") or 0)
                    + usend_del,
                    "undeliveredParcels": int(pbi_row.get("undelivered_pbi") or 0)
                    + int(dtp_row.get("undelivered_dtp") or 0)
                    + usend_undel,
                    "deliveredPassengers": int(pax_row.get("delivered_pax") or 0),
                    "undeliveredPassengers": int(pax_row.get("undelivered_pax") or 0),
                }

            curr = period_counts(start_utc, end_utc)
            prev = period_counts(prev_start, prev_end)

            def card(key: str, prev_key: Optional[str] = None) -> Dict[str, Any]:
                pk = prev_key or key
                return {
                    "value": curr[key],
                    "previousValue": prev[pk],
                    "changePct": calc_delta_pct(curr[key], prev[pk]),
                }

            return {
                "cards": {
                    "users": card("users"),
                    "drivers": card("drivers"),
                    "entrepreneurs": card("entrepreneurs"),
                    "completedTrips": card("completedTrips"),
                    "activeTrips": {
                        "value": curr["activeTrips"],
                        "previousValue": prev["activeTripsPeriod"],
                        "changePct": calc_delta_pct(curr["activeTripsPeriod"], prev["activeTripsPeriod"]),
                    },
                    "deliveredParcels": card("deliveredParcels"),
                    "undeliveredParcels": card("undeliveredParcels"),
                    "deliveredPassengers": card("deliveredPassengers"),
                    "undeliveredPassengers": card("undeliveredPassengers"),
                },
                "total": sum(
                    curr[k]
                    for k in (
                        "users",
                        "drivers",
                        "entrepreneurs",
                        "completedTrips",
                        "activeTrips",
                        "deliveredParcels",
                        "undeliveredParcels",
                        "deliveredPassengers",
                        "undeliveredPassengers",
                    )
                ),
                "previousPeriodTotal": sum(
                    prev[k]
                    for k in (
                        "users",
                        "drivers",
                        "entrepreneurs",
                        "completedTrips",
                        "activeTripsPeriod",
                        "deliveredParcels",
                        "undeliveredParcels",
                        "deliveredPassengers",
                        "undeliveredPassengers",
                    )
                ),
                "updatedAt": datetime.now(BAKU_TZ).isoformat(),
            }


def compute_timeseries(
    metric: str,
    start_utc: datetime,
    end_utc: datetime,
    prev_start: datetime,
    prev_end: datetime,
    group_by: str,
    region_ids: List[int],
    compare: bool = False,
) -> Dict[str, Any]:
    buckets = generate_buckets(start_utc, end_utc, group_by)
    labels = [format_bucket_label(b, group_by) for b in buckets]
    keys = [bucket_key_str(b, group_by) for b in buckets]
    reg_sql, reg_params = _region_trip_filter(region_ids, "t")

    def run_metric_window(p_start: datetime, p_end: datetime, win_keys: List[str]) -> Tuple[List[Dict[str, Any]], float]:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                if metric == "registrations":
                    b_expr = sql_bucket_expr("u.created_at", group_by)
                    cur.execute(
                        f"""
                        SELECT {b_expr} AS bucket,
                               COUNT(DISTINCT u.id) FILTER (WHERE r.name = 'USER') AS users,
                               COUNT(DISTINCT u.id) FILTER (WHERE r.name = 'DRIVER' OR u.is_driver = true) AS drivers,
                               COUNT(DISTINCT u.id) FILTER (WHERE r.name IN ('OWNER', 'LEGAL_ENTITY', 'INDIVIDUAL')) AS owners
                        FROM users u
                        LEFT JOIN users_roles ur ON u.id = ur.user_id
                        LEFT JOIN roles r ON r.id = ur.role_id
                        WHERE u.deleted = false AND u.created_at BETWEEN %s AND %s
                        GROUP BY 1 ORDER BY 1
                        """,
                        (p_start, p_end),
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
                    points = [
                        {
                            "key": k,
                            "users": int(by_k.get(k, {}).get("users") or 0),
                            "drivers": int(by_k.get(k, {}).get("drivers") or 0),
                            "entrepreneurs": int(by_k.get(k, {}).get("owners") or 0),
                        }
                        for k in win_keys
                    ]
                    total = sum(p["users"] + p["drivers"] + p["entrepreneurs"] for p in points)
                    return points, float(total)

                if metric == "trips":
                    b_expr = sql_bucket_expr("t.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr} AS bucket,
                               COUNT(*) FILTER (WHERE t.status = 'COMPLETED') AS completed,
                               COUNT(*) FILTER (WHERE t.status = 'CANCELLED') AS cancelled,
                               COUNT(*) FILTER (WHERE t.status IN ('PUBLISHED', 'ACTIVE', 'IN_PROGRESS', 'STARTED')) AS active
                        FROM trips t
                        WHERE t.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
                    points = [
                        {
                            "key": k,
                            "completed": int(by_k.get(k, {}).get("completed") or 0),
                            "cancelled": int(by_k.get(k, {}).get("cancelled") or 0),
                            "active": int(by_k.get(k, {}).get("active") or 0),
                        }
                        for k in win_keys
                    ]
                    total = sum(p["completed"] + p["cancelled"] + p["active"] for p in points)
                    return points, float(total)

                if metric == "parcels":
                    b_expr = sql_bucket_expr("pbi.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr} AS bucket,
                               COUNT(*) FILTER (WHERE pbi.status IN ('COMPLETED', 'DELIVERED')) AS delivered,
                               COUNT(*) FILTER (WHERE pbi.status NOT IN ('COMPLETED', 'DELIVERED', 'CANCELLED', 'EXPIRED')) AS undelivered
                        FROM package_booking_items pbi
                        JOIN bookings b ON b.id = pbi.booking_id
                        JOIN trips t ON t.id = b.trip_id
                        WHERE pbi.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
                    points = [
                        {
                            "key": k,
                            "delivered": int(by_k.get(k, {}).get("delivered") or 0),
                            "undelivered": int(by_k.get(k, {}).get("undelivered") or 0),
                        }
                        for k in win_keys
                    ]
                    total = sum(p["delivered"] + p["undelivered"] for p in points)
                    return points, float(total)

                if metric == "passengers":
                    b_expr = sql_bucket_expr("bp.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr} AS bucket,
                               COUNT(*) FILTER (
                                   WHERE b.status IN ('PAID', 'COMPLETED', 'CONFIRMED')
                                     AND (t.status = 'COMPLETED' OR bp.pickup_status = 'DROPPED_OFF')
                               ) AS carried,
                               COUNT(*) AS total_booked
                        FROM booking_passengers bp
                        JOIN bookings b ON b.id = bp.booking_id
                        JOIN trips t ON t.id = b.trip_id
                        WHERE bp.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
                    points = [
                        {
                            "key": k,
                            "carried": int(by_k.get(k, {}).get("carried") or 0),
                            "booked": int(by_k.get(k, {}).get("total_booked") or 0),
                        }
                        for k in win_keys
                    ]
                    total = sum(p["carried"] for p in points)
                    return points, float(total)

                if metric == "trip_rates":
                    b_expr = sql_bucket_expr("t.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr} AS bucket,
                               COUNT(*) AS total,
                               COUNT(*) FILTER (WHERE t.status = 'COMPLETED') AS completed,
                               COUNT(*) FILTER (WHERE t.status = 'CANCELLED') AS cancelled
                        FROM trips t
                        WHERE t.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
                    points = []
                    tot_all, tot_comp = 0, 0
                    for k in win_keys:
                        row = by_k.get(k, {})
                        tot = int(row.get("total") or 0)
                        comp = int(row.get("completed") or 0)
                        canc = int(row.get("cancelled") or 0)
                        tot_all += tot
                        tot_comp += comp
                        points.append(
                            {
                                "key": k,
                                "completionRate": round((comp / tot) * 100, 1) if tot else 0.0,
                                "cancelRate": round((canc / tot) * 100, 1) if tot else 0.0,
                            }
                        )
                    avg_rate = round((tot_comp / tot_all) * 100, 1) if tot_all else 0.0
                    return points, avg_rate

                if metric == "parcel_reassignment":
                    b_expr = sql_bucket_expr("pbi.created_at", group_by)
                    # Parcels affected by driver trip cancellation and reassigned to another driver
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr} AS bucket,
                               COUNT(*) FILTER (
                                   WHERE t.status = 'CANCELLED' OR b.transferred_from_driver_id IS NOT NULL
                               ) AS cancelled_affected,
                               COUNT(*) FILTER (
                                   WHERE (t.status = 'CANCELLED' OR b.transferred_from_driver_id IS NOT NULL)
                                     AND pbi.accepted_driver_id IS NOT NULL
                                     AND pbi.accepted_driver_id <> t.driver_id
                               ) AS reassigned
                        FROM package_booking_items pbi
                        JOIN bookings b ON b.id = pbi.booking_id
                        JOIN trips t ON t.id = b.trip_id
                        WHERE pbi.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
                    points = []
                    tot_aff, tot_reas = 0, 0
                    for k in win_keys:
                        row = by_k.get(k, {})
                        aff = int(row.get("cancelled_affected") or 0)
                        reas = int(row.get("reassigned") or 0)
                        tot_aff += aff
                        tot_reas += reas
                        points.append(
                            {
                                "key": k,
                                "reassigned": reas,
                                "affected": aff,
                                "successRate": round((reas / aff) * 100, 1) if aff else 0.0,
                            }
                        )
                    return points, float(tot_reas)

                if metric == "passenger_transfers":
                    b_expr = sql_bucket_expr("COALESCE(b.transferred_at, b.created_at)", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr} AS bucket,
                               COUNT(*) AS booking_transfers
                        FROM bookings b
                        JOIN trips t ON t.id = b.trip_id
                        WHERE b.transferred_from_driver_id IS NOT NULL
                          AND COALESCE(b.transferred_at, b.created_at) BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): int(r["booking_transfers"] or 0) for r in cur.fetchall() if r["bucket"]}
                    points = [{"key": k, "transfers": by_k.get(k, 0)} for k in win_keys]
                    return points, float(sum(p["transfers"] for p in points))

                if metric == "active_driver_ratio":
                    b_expr = sql_bucket_expr("t.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr} AS bucket,
                               COUNT(DISTINCT t.driver_id) AS active_drivers
                        FROM trips t
                        WHERE t.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    act_map = {bucket_key_str(r["bucket"], group_by): int(r["active_drivers"] or 0) for r in cur.fetchall() if r["bucket"]}

                    cur.execute(
                        """
                        SELECT COUNT(DISTINCT u.id) AS cnt
                        FROM users u
                        LEFT JOIN users_roles ur ON u.id = ur.user_id
                        LEFT JOIN roles r ON r.id = ur.role_id
                        WHERE u.deleted = false AND (r.name = 'DRIVER' OR u.is_driver = true)
                        """
                    )
                    total_registered = int((cur.fetchone() or {}).get("cnt") or 0)
                    points = []
                    for k in win_keys:
                        act = act_map.get(k, 0)
                        ratio = round((act / total_registered) * 100, 1) if total_registered else 0.0
                        points.append(
                            {
                                "key": k,
                                "activeDrivers": act,
                                "registeredDrivers": total_registered,
                                "ratioPct": min(100.0, ratio),
                            }
                        )
                    avg_act = max((p["activeDrivers"] for p in points), default=0)
                    return points, float(avg_act)

                if metric == "new_vs_returning":
                    b_expr = sql_bucket_expr("b.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE},
                        first_b AS (
                            SELECT user_id, MIN(created_at) AS first_at
                            FROM bookings
                            GROUP BY user_id
                        )
                        SELECT {b_expr} AS bucket,
                               COUNT(DISTINCT b.user_id) FILTER (
                                   WHERE date_trunc('{trunc_unit(group_by)}', (fb.first_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Baku') = {b_expr}
                               ) AS new_users,
                               COUNT(DISTINCT b.user_id) FILTER (
                                   WHERE date_trunc('{trunc_unit(group_by)}', (fb.first_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Baku') < {b_expr}
                               ) AS returning_users
                        FROM bookings b
                        JOIN first_b fb ON fb.user_id = b.user_id
                        JOIN trips t ON t.id = b.trip_id
                        WHERE b.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
                    points = [
                        {
                            "key": k,
                            "newUsers": int(by_k.get(k, {}).get("new_users") or 0),
                            "returningUsers": int(by_k.get(k, {}).get("returning_users") or 0),
                        }
                        for k in win_keys
                    ]
                    return points, float(sum(p["newUsers"] + p["returningUsers"] for p in points))

                if metric == "occupancy":
                    b_expr = sql_bucket_expr("t.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE},
                        seat_agg AS (
                            SELECT trip_id,
                                   COUNT(*) AS total_seats,
                                   COUNT(*) FILTER (WHERE is_occupied = true) AS occupied_seats
                            FROM trip_seats
                            WHERE is_active = true
                            GROUP BY trip_id
                        )
                        SELECT {b_expr} AS bucket,
                               AVG(
                                   CASE
                                       WHEN COALESCE(sa.total_seats, t.seats, 0) > 0
                                       THEN (COALESCE(sa.occupied_seats, 0)::float / COALESCE(sa.total_seats, t.seats)::float) * 100.0
                                       ELSE 0
                                   END
                               ) AS avg_occupancy
                        FROM trips t
                        LEFT JOIN seat_agg sa ON sa.trip_id = t.id
                        WHERE t.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): round(float(r["avg_occupancy"] or 0), 1) for r in cur.fetchall() if r["bucket"]}
                    points = [{"key": k, "occupancyPct": by_k.get(k, 0.0)} for k in win_keys]
                    non_zero = [p["occupancyPct"] for p in points if p["occupancyPct"] > 0]
                    avg_val = round(sum(non_zero) / len(non_zero), 1) if non_zero else 0.0
                    return points, avg_val

                if metric == "durations":
                    b_expr_t = sql_bucket_expr("t.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr_t} AS bucket,
                               AVG(EXTRACT(EPOCH FROM (t.arrival_time - t.departure_time)) / 60.0) AS avg_trip_min
                        FROM trips t
                        WHERE t.departure_time IS NOT NULL AND t.arrival_time IS NOT NULL
                          AND t.arrival_time > t.departure_time
                          AND t.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    trip_dur = {bucket_key_str(r["bucket"], group_by): round(float(r["avg_trip_min"] or 0), 1) for r in cur.fetchall() if r["bucket"]}

                    b_expr_p = sql_bucket_expr("pbi.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr_p} AS bucket,
                               AVG(EXTRACT(EPOCH FROM (pbi.updated_at - COALESCE(pbi.accepted_at, pbi.created_at))) / 60.0) AS avg_parcel_min
                        FROM package_booking_items pbi
                        JOIN bookings b ON b.id = pbi.booking_id
                        JOIN trips t ON t.id = b.trip_id
                        WHERE pbi.status IN ('COMPLETED', 'DELIVERED')
                          AND pbi.updated_at > COALESCE(pbi.accepted_at, pbi.created_at)
                          AND pbi.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    parcel_dur = {bucket_key_str(r["bucket"], group_by): round(float(r["avg_parcel_min"] or 0), 1) for r in cur.fetchall() if r["bucket"]}

                    points = [
                        {
                            "key": k,
                            "tripMinutes": trip_dur.get(k, 0.0),
                            "parcelMinutes": parcel_dur.get(k, 0.0),
                        }
                        for k in win_keys
                    ]
                    vals = [p["tripMinutes"] for p in points if p["tripMinutes"] > 0]
                    return points, (round(sum(vals) / len(vals), 1) if vals else 0.0)

                if metric == "reservations":
                    b_expr = sql_bucket_expr("b.created_at", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr} AS bucket,
                               COUNT(*) FILTER (WHERE b.booking_type = 'PASSENGER') AS passenger_res,
                               COUNT(*) FILTER (WHERE b.booking_type = 'PACKAGE') AS parcel_res
                        FROM bookings b
                        JOIN trips t ON t.id = b.trip_id
                        WHERE b.created_at BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
                    points = [
                        {
                            "key": k,
                            "passenger": int(by_k.get(k, {}).get("passenger_res") or 0),
                            "parcel": int(by_k.get(k, {}).get("parcel_res") or 0),
                        }
                        for k in win_keys
                    ]
                    return points, float(sum(p["passenger"] + p["parcel"] for p in points))

                if metric == "revenue":
                    b_expr = sql_bucket_expr("COALESCE(p.processed_at, p.created_at)", group_by)
                    cur.execute(
                        f"""
                        {LOC_ROOT_CTE}
                        SELECT {b_expr} AS bucket,
                               COALESCE(SUM(p.amount), 0) AS revenue
                        FROM payments p
                        LEFT JOIN bookings b ON b.id = p.booking_id
                        LEFT JOIN trips t ON t.id = b.trip_id
                        WHERE p.status = 'PAID'
                          AND COALESCE(p.processed_at, p.created_at) BETWEEN %s AND %s {reg_sql}
                        GROUP BY 1 ORDER BY 1
                        """,
                        [p_start, p_end] + reg_params,
                    )
                    by_k = {bucket_key_str(r["bucket"], group_by): round(float(r["revenue"] or 0), 2) for r in cur.fetchall() if r["bucket"]}
                    points = [{"key": k, "revenue": by_k.get(k, 0.0)} for k in win_keys]
                    return points, round(sum(p["revenue"] for p in points), 2)

                raise HTTPException(status_code=400, detail=f"Naməlum metrika: {metric}")

    points, total = run_metric_window(start_utc, end_utc, keys)
    for idx, pt in enumerate(points):
        pt["label"] = labels[idx]

    prev_total = 0.0
    prev_points: List[Dict[str, Any]] = []
    if compare:
        prev_buckets = generate_buckets(prev_start, prev_end, group_by)
        prev_keys = [bucket_key_str(b, group_by) for b in prev_buckets]
        prev_points, prev_total = run_metric_window(prev_start, prev_end, prev_keys)

    return {
        "metric": metric,
        "groupBy": group_by,
        "labels": labels,
        "points": points,
        "previousPoints": prev_points if compare else [],
        "series": list(k for k in (points[0].keys() if points else []) if k not in ("key", "label")),
        "total": total,
        "previousPeriodTotal": prev_total,
    }


def compute_distribution(
    dist_type: str,
    start_utc: datetime,
    end_utc: datetime,
    region_ids: List[int],
) -> Dict[str, Any]:
    reg_sql, reg_params = _region_trip_filter(region_ids, "t")
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if dist_type == "trip_status":
                cur.execute(
                    f"""
                    {LOC_ROOT_CTE}
                    SELECT COALESCE(t.status, 'NAMƏLUM') AS status, COUNT(*) AS cnt
                    FROM trips t
                    WHERE t.created_at BETWEEN %s AND %s {reg_sql}
                    GROUP BY 1 ORDER BY cnt DESC
                    """,
                    [start_utc, end_utc] + reg_params,
                )
                label_map = {
                    "COMPLETED": "Bitmiş",
                    "CANCELLED": "Ləğv edilmiş",
                    "PUBLISHED": "Aktiv / Dərc edilmiş",
                    "IN_PROGRESS": "Yolda",
                    "ACTIVE": "Aktiv",
                }
                rows = cur.fetchall()
                points = [
                    {"key": r["status"], "label": label_map.get(r["status"], r["status"]), "value": int(r["cnt"])}
                    for r in rows
                ]
                return {"type": dist_type, "labels": [p["label"] for p in points], "points": points, "series": ["value"], "total": sum(p["value"] for p in points), "previousPeriodTotal": 0}

            if dist_type == "parcel_status":
                cur.execute(
                    f"""
                    {LOC_ROOT_CTE}
                    SELECT COALESCE(pbi.status, 'NAMƏLUM') AS status, COUNT(*) AS cnt
                    FROM package_booking_items pbi
                    JOIN bookings b ON b.id = pbi.booking_id
                    JOIN trips t ON t.id = b.trip_id
                    WHERE pbi.created_at BETWEEN %s AND %s {reg_sql}
                    GROUP BY 1 ORDER BY cnt DESC
                    """,
                    [start_utc, end_utc] + reg_params,
                )
                label_map = {
                    "COMPLETED": "Çatdırılıb",
                    "DELIVERED": "Çatdırılıb",
                    "WAITING_ACCEPT": "Sürücü təsdiqi gözləyir",
                    "ACCEPTED_BY_DRIVER": "Sürücü qəbul edib",
                    "IN_TRANSIT": "Yoldadır",
                    "CANCELLED": "Ləğv edilib",
                }
                rows = cur.fetchall()
                points = [
                    {"key": r["status"], "label": label_map.get(r["status"], r["status"]), "value": int(r["cnt"])}
                    for r in rows
                ]
                return {"type": dist_type, "labels": [p["label"] for p in points], "points": points, "series": ["value"], "total": sum(p["value"] for p in points), "previousPeriodTotal": 0}

            if dist_type == "platform":
                cur.execute(
                    """
                    SELECT UPPER(COALESCE(platform, 'OTHER')) AS platform,
                           UPPER(COALESCE(app_type, 'USER')) AS app_type,
                           COUNT(*) AS cnt
                    FROM app_installs
                    WHERE (created_at AT TIME ZONE 'UTC') BETWEEN %s AND %s
                    GROUP BY 1, 2
                    ORDER BY 2, 1
                    """,
                    (start_utc, end_utc),
                )
                rows = cur.fetchall()
                by_pair = {(r["app_type"], r["platform"]): int(r["cnt"]) for r in rows}
                points = [
                    {"label": "İstifadəçi (iOS)", "appType": "USER", "platform": "IOS", "value": by_pair.get(("USER", "IOS"), 0)},
                    {"label": "İstifadəçi (Android)", "appType": "USER", "platform": "ANDROID", "value": by_pair.get(("USER", "ANDROID"), 0)},
                    {"label": "Sürücü (iOS)", "appType": "DRIVER", "platform": "IOS", "value": by_pair.get(("DRIVER", "IOS"), 0)},
                    {"label": "Sürücü (Android)", "appType": "DRIVER", "platform": "ANDROID", "value": by_pair.get(("DRIVER", "ANDROID"), 0)},
                ]
                return {"type": dist_type, "labels": [p["label"] for p in points], "points": points, "series": ["value"], "total": sum(p["value"] for p in points), "previousPeriodTotal": 0}

            if dist_type == "parcel_size":
                cur.execute(
                    f"""
                    {LOC_ROOT_CTE}
                    SELECT COALESCE(NULLIF(TRIM(pbi.package_size), ''), 'UNKNOWN') AS sz, COUNT(*) AS cnt
                    FROM package_booking_items pbi
                    JOIN bookings b ON b.id = pbi.booking_id
                    JOIN trips t ON t.id = b.trip_id
                    WHERE pbi.created_at BETWEEN %s AND %s {reg_sql}
                    GROUP BY 1 ORDER BY cnt DESC
                    """,
                    [start_utc, end_utc] + reg_params,
                )
                size_map = {"SMALL": "Kiçik", "MEDIUM": "Orta", "LARGE": "Böyük", "UNKNOWN": "Göstərilməyib"}
                points = [
                    {"key": r["sz"], "label": size_map.get(r["sz"], r["sz"]), "value": int(r["cnt"])}
                    for r in cur.fetchall()
                ]
                return {"type": dist_type, "labels": [p["label"] for p in points], "points": points, "series": ["value"], "total": sum(p["value"] for p in points), "previousPeriodTotal": 0}

            if dist_type == "funnel":
                cur.execute(
                    "SELECT COUNT(*) AS cnt FROM app_installs WHERE (created_at AT TIME ZONE 'UTC') BETWEEN %s AND %s",
                    (start_utc, end_utc),
                )
                installs = int((cur.fetchone() or {}).get("cnt") or 0)
                cur.execute(
                    "SELECT COUNT(DISTINCT user_id) AS cnt FROM search_history WHERE searched_at BETWEEN %s AND %s",
                    (start_utc, end_utc),
                )
                searchers = int((cur.fetchone() or {}).get("cnt") or 0)
                cur.execute(
                    "SELECT COUNT(*) AS cnt FROM users WHERE deleted = false AND created_at BETWEEN %s AND %s",
                    (start_utc, end_utc),
                )
                registered = int((cur.fetchone() or {}).get("cnt") or 0)
                cur.execute(
                    f"""
                    {LOC_ROOT_CTE}
                    SELECT COUNT(DISTINCT b.user_id) AS bookers,
                           COUNT(DISTINCT b.user_id) FILTER (WHERE t.status = 'COMPLETED' AND b.status IN ('PAID', 'COMPLETED')) AS completed_users
                    FROM bookings b
                    JOIN trips t ON t.id = b.trip_id
                    WHERE b.created_at BETWEEN %s AND %s {reg_sql}
                    """,
                    [start_utc, end_utc] + reg_params,
                )
                br = cur.fetchone() or {}
                bookers = int(br.get("bookers") or 0)
                completers = int(br.get("completed_users") or 0)

                stages = [
                    {"stage": "installs", "label": "Tətbiqi quraşdıran", "value": installs},
                    {"stage": "search", "label": "Gediş/sürücü axtaran", "value": searchers},
                    {"stage": "register", "label": "Qeydiyyatdan keçən", "value": registered},
                    {"stage": "booking", "label": "Rezervasiya edən", "value": bookers},
                    {"stage": "completed", "label": "Tamamlanmış gediş", "value": completers},
                ]
                base = max((s["value"] for s in stages), default=1) or 1
                for s in stages:
                    s["pct"] = round((s["value"] / base) * 100, 1)
                return {"type": dist_type, "labels": [s["label"] for s in stages], "points": stages, "series": ["value"], "total": registered, "previousPeriodTotal": 0}

            if dist_type == "heatmap":
                # Day of week (ISO 1=Mon..7=Sun) x Hour (0..23) in Asia/Baku
                cur.execute(
                    f"""
                    {LOC_ROOT_CTE}
                    SELECT EXTRACT(ISODOW FROM (COALESCE(t.departure_time, t.created_at) AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Baku')::int AS dow,
                           EXTRACT(HOUR FROM (COALESCE(t.departure_time, t.created_at) AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Baku')::int AS hr,
                           COUNT(*) AS cnt
                    FROM trips t
                    WHERE t.created_at BETWEEN %s AND %s {reg_sql}
                    GROUP BY 1, 2
                    """,
                    [start_utc, end_utc] + reg_params,
                )
                grid: Dict[Tuple[int, int], int] = {(int(r["dow"]), int(r["hr"])): int(r["cnt"]) for r in cur.fetchall()}
                points = []
                max_val = 0
                for dow in range(1, 8):
                    for hr in range(24):
                        v = grid.get((dow, hr), 0)
                        if v > max_val:
                            max_val = v
                        points.append({"dayIndex": dow - 1, "dayLabel": AZ_WEEKDAYS[dow - 1], "hour": hr, "value": v})
                return {"type": dist_type, "labels": AZ_WEEKDAYS, "points": points, "series": ["value"], "total": sum(p["value"] for p in points), "maxValue": max_val, "previousPeriodTotal": 0}

            if dist_type == "ratings":
                cur.execute(
                    """
                    SELECT rating, COUNT(*) AS cnt FROM (
                        SELECT rating FROM booking_reviews WHERE is_active = true AND (created_at AT TIME ZONE 'UTC') BETWEEN %s AND %s
                        UNION ALL
                        SELECT rating FROM app_reviews WHERE is_active = true AND (created_at AT TIME ZONE 'UTC') BETWEEN %s AND %s
                    ) sub
                    WHERE rating BETWEEN 1 AND 5
                    GROUP BY rating ORDER BY rating
                    """,
                    (start_utc, end_utc, start_utc, end_utc),
                )
                by_r = {int(r["rating"]): int(r["cnt"]) for r in cur.fetchall()}
                points = [{"rating": i, "label": f"{i} ★", "value": by_r.get(i, 0)} for i in range(1, 6)]
                total = sum(p["value"] for p in points)
                avg_rating = round(sum(p["rating"] * p["value"] for p in points) / total, 2) if total else 0.0
                return {"type": dist_type, "labels": [p["label"] for p in points], "points": points, "series": ["value"], "total": total, "averageRating": avg_rating, "previousPeriodTotal": 0}

            if dist_type == "notifications":
                cur.execute(
                    """
                    SELECT COUNT(*) AS total,
                           COUNT(*) FILTER (WHERE is_read = true) AS read_cnt,
                           COUNT(*) FILTER (WHERE is_read = false) AS unread_cnt
                    FROM notifications
                    WHERE is_deleted = false AND create_at BETWEEN %s AND %s
                    """,
                    (start_utc, end_utc),
                )
                r = cur.fetchone() or {}
                tot = int(r.get("total") or 0)
                rd = int(r.get("read_cnt") or 0)
                unr = int(r.get("unread_cnt") or 0)
                points = [
                    {"label": "Oxunub", "value": rd},
                    {"label": "Oxunmayıb", "value": unr},
                ]
                return {"type": dist_type, "labels": ["Oxunub", "Oxunmayıb"], "points": points, "series": ["value"], "total": tot, "readRatePct": round((rd / tot) * 100, 1) if tot else 0.0, "previousPeriodTotal": 0}

            if dist_type == "retention":
                # Monthly retention cohort table for users with bookings
                cur.execute(
                    """
                    WITH cohorts AS (
                        SELECT u.id AS user_id,
                               date_trunc('month', (u.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Baku') AS cohort_month
                        FROM users u
                        WHERE u.deleted = false AND u.created_at BETWEEN %s AND %s
                    ),
                    activity AS (
                        SELECT DISTINCT b.user_id,
                               date_trunc('month', (b.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Baku') AS act_month
                        FROM bookings b
                    )
                    SELECT c.cohort_month,
                           COUNT(DISTINCT c.user_id) AS cohort_size,
                           ((EXTRACT(YEAR FROM a.act_month) - EXTRACT(YEAR FROM c.cohort_month)) * 12
                            + (EXTRACT(MONTH FROM a.act_month) - EXTRACT(MONTH FROM c.cohort_month)))::int AS month_offset,
                           COUNT(DISTINCT a.user_id) AS active_users
                    FROM cohorts c
                    LEFT JOIN activity a ON a.user_id = c.user_id AND a.act_month >= c.cohort_month
                    GROUP BY c.cohort_month, month_offset
                    ORDER BY c.cohort_month DESC, month_offset ASC
                    """,
                    (start_utc, end_utc),
                )
                rows = cur.fetchall()
                cohort_map: Dict[str, Dict[str, Any]] = {}
                for r in rows:
                    if not r["cohort_month"]:
                        continue
                    key = r["cohort_month"].strftime("%Y-%m")
                    entry = cohort_map.setdefault(
                        key,
                        {
                            "cohort": format_bucket_label(r["cohort_month"], "month"),
                            "cohortKey": key,
                            "size": int(r["cohort_size"] or 0),
                            "months": {},
                        },
                    )
                    off = r["month_offset"]
                    if off is not None and 0 <= int(off) <= 5:
                        size = entry["size"] or 1
                        entry["months"][f"m{int(off)}"] = round((int(r["active_users"] or 0) / size) * 100, 1)
                cohorts_list = list(cohort_map.values())[:6]
                return {"type": dist_type, "labels": ["Ay 0", "Ay 1", "Ay 2", "Ay 3", "Ay 4", "Ay 5"], "points": cohorts_list, "series": ["m0", "m1", "m2", "m3", "m4", "m5"], "total": len(cohorts_list), "previousPeriodTotal": 0}

            raise HTTPException(status_code=400, detail=f"Naməlum paylanma növü: {dist_type}")


def compute_top_drivers(
    start_utc: datetime, end_utc: datetime, region_ids: List[int], limit: int = 10
) -> Dict[str, Any]:
    reg_sql, reg_params = _region_trip_filter(region_ids, "t")
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT u.id,
                       COALESCE(NULLIF(TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')), ''), u.email) AS driver_name,
                       COUNT(t.id) FILTER (WHERE t.status = 'COMPLETED') AS completed_trips,
                       COUNT(t.id) AS total_trips,
                       COALESCE(ROUND(AVG(br.rating)::numeric, 2), 0) AS avg_rating
                FROM trips t
                JOIN users u ON u.id = t.driver_id
                LEFT JOIN booking_reviews br ON br.trip_id = t.id AND br.is_active = true
                WHERE t.created_at BETWEEN %s AND %s {reg_sql}
                GROUP BY u.id, driver_name
                ORDER BY completed_trips DESC, total_trips DESC
                LIMIT %s
                """,
                [start_utc, end_utc] + reg_params + [limit],
            )
            points = [
                {
                    "id": int(r["id"]),
                    "label": r["driver_name"],
                    "completedTrips": int(r["completed_trips"] or 0),
                    "totalTrips": int(r["total_trips"] or 0),
                    "avgRating": float(r["avg_rating"] or 0),
                }
                for r in cur.fetchall()
            ]
            return {
                "labels": [p["label"] for p in points],
                "points": points,
                "series": ["completedTrips"],
                "total": sum(p["completedTrips"] for p in points),
                "previousPeriodTotal": 0,
            }


def compute_top_routes(
    start_utc: datetime, end_utc: datetime, region_ids: List[int], limit: int = 10
) -> Dict[str, Any]:
    reg_sql, reg_params = _region_trip_filter(region_ids, "t")
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT COALESCE(dep.root_name, 'Naməlum') AS from_region,
                       COALESCE(dst.root_name, 'Naməlum') AS to_region,
                       COUNT(t.id) AS trips_count,
                       COUNT(t.id) FILTER (WHERE t.status = 'COMPLETED') AS completed_count
                FROM trips t
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                LEFT JOIN loc_root dst ON dst.id = t.destination_location_id
                WHERE t.created_at BETWEEN %s AND %s {reg_sql}
                GROUP BY 1, 2
                ORDER BY trips_count DESC
                LIMIT %s
                """,
                [start_utc, end_utc] + reg_params + [limit],
            )
            points = []
            for r in cur.fetchall():
                f_name = normalize_region_name(r["from_region"])
                t_name = normalize_region_name(r["to_region"])
                points.append(
                    {
                        "fromRegion": f_name,
                        "toRegion": t_name,
                        "label": f"{f_name} → {t_name}",
                        "trips": int(r["trips_count"] or 0),
                        "completed": int(r["completed_count"] or 0),
                    }
                )
            return {
                "labels": [p["label"] for p in points],
                "points": points,
                "series": ["trips"],
                "total": sum(p["trips"] for p in points),
                "previousPeriodTotal": 0,
            }


def compute_regions_overview(start_utc: datetime, end_utc: datetime) -> Dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # 1. All 71 canonical regions
            cur.execute("SELECT id, name FROM locations WHERE type = 'REGION' ORDER BY name")
            regions_map: Dict[int, Dict[str, Any]] = {}
            for r in cur.fetchall():
                rid = int(r["id"])
                regions_map[rid] = {
                    "id": rid,
                    "name": normalize_region_name(r["name"]),
                    "users": 0,
                    "drivers": 0,
                    "outgoingTrips": 0,
                    "incomingTrips": 0,
                    "parcelsSent": 0,
                    "parcelsReceived": 0,
                    "parcelsTotal": 0,
                    "passengers": 0,
                }
            # Special bucket id=0 for unmapped/empty ("Naməlum")
            unknown_bucket = {
                "id": 0,
                "name": "Naməlum",
                "users": 0,
                "drivers": 0,
                "outgoingTrips": 0,
                "incomingTrips": 0,
                "parcelsSent": 0,
                "parcelsReceived": 0,
                "parcelsTotal": 0,
                "passengers": 0,
            }

            def get_bucket(rid: Optional[int]) -> Dict[str, Any]:
                if rid is not None and int(rid) in regions_map:
                    return regions_map[int(rid)]
                return unknown_bucket

            # 2. Trips outgoing & incoming + distinct drivers per departure region
            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT COALESCE(dep.root_id, 0) AS dep_rid,
                       COUNT(*) AS out_trips,
                       COUNT(DISTINCT t.driver_id) AS drivers_cnt
                FROM trips t
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                WHERE t.created_at BETWEEN %s AND %s
                GROUP BY 1
                """,
                (start_utc, end_utc),
            )
            for r in cur.fetchall():
                b = get_bucket(r["dep_rid"])
                b["outgoingTrips"] += int(r["out_trips"] or 0)
                b["drivers"] += int(r["drivers_cnt"] or 0)

            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT COALESCE(dst.root_id, 0) AS dst_rid,
                       COUNT(*) AS in_trips
                FROM trips t
                LEFT JOIN loc_root dst ON dst.id = t.destination_location_id
                WHERE t.created_at BETWEEN %s AND %s
                GROUP BY 1
                """,
                (start_utc, end_utc),
            )
            for r in cur.fetchall():
                b = get_bucket(r["dst_rid"])
                b["incomingTrips"] += int(r["in_trips"] or 0)

            # 3. Users & Passengers per departure region (via bookings -> trips)
            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT COALESCE(dep.root_id, 0) AS dep_rid,
                       COUNT(DISTINCT b.user_id) AS users_cnt
                FROM bookings b
                JOIN trips t ON t.id = b.trip_id
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                WHERE b.created_at BETWEEN %s AND %s
                GROUP BY 1
                """,
                (start_utc, end_utc),
            )
            for r in cur.fetchall():
                b = get_bucket(r["dep_rid"])
                b["users"] += int(r["users_cnt"] or 0)

            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT COALESCE(dep.root_id, 0) AS dep_rid,
                       COUNT(*) AS pax_cnt
                FROM booking_passengers bp
                JOIN bookings b ON b.id = bp.booking_id
                JOIN trips t ON t.id = b.trip_id
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                WHERE bp.created_at BETWEEN %s AND %s
                GROUP BY 1
                """,
                (start_utc, end_utc),
            )
            for r in cur.fetchall():
                b = get_bucket(r["dep_rid"])
                b["passengers"] += int(r["pax_cnt"] or 0)

            # 4. Parcels sent (departure region) and received (destination region)
            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT COALESCE(dep.root_id, 0) AS dep_rid,
                       COALESCE(dst.root_id, 0) AS dst_rid,
                       COUNT(*) AS cnt
                FROM package_booking_items pbi
                JOIN bookings b ON b.id = pbi.booking_id
                JOIN trips t ON t.id = b.trip_id
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                LEFT JOIN loc_root dst ON dst.id = t.destination_location_id
                WHERE pbi.created_at BETWEEN %s AND %s
                GROUP BY 1, 2
                """,
                (start_utc, end_utc),
            )
            for r in cur.fetchall():
                cnt = int(r["cnt"] or 0)
                get_bucket(r["dep_rid"])["parcelsSent"] += cnt
                get_bucket(r["dst_rid"])["parcelsReceived"] += cnt

            # 5. Inter-region flows (Top 25 OD pairs)
            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT COALESCE(dep.root_id, 0) AS from_id,
                       COALESCE(dep.root_name, 'Naməlum') AS from_name,
                       COALESCE(dst.root_id, 0) AS to_id,
                       COALESCE(dst.root_name, 'Naməlum') AS to_name,
                       COUNT(t.id) AS trips
                FROM trips t
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                LEFT JOIN loc_root dst ON dst.id = t.destination_location_id
                WHERE t.created_at BETWEEN %s AND %s
                GROUP BY 1, 2, 3, 4
                ORDER BY trips DESC
                LIMIT 25
                """,
                (start_utc, end_utc),
            )
            flows = [
                {
                    "fromId": int(r["from_id"] or 0),
                    "fromName": normalize_region_name(r["from_name"]),
                    "toId": int(r["to_id"] or 0),
                    "toName": normalize_region_name(r["to_name"]),
                    "trips": int(r["trips"] or 0),
                }
                for r in cur.fetchall()
            ]

            all_regions = list(regions_map.values())
            for reg in all_regions:
                reg["parcelsTotal"] = reg["parcelsSent"] + reg["parcelsReceived"]
            unknown_bucket["parcelsTotal"] = unknown_bucket["parcelsSent"] + unknown_bucket["parcelsReceived"]
            if any(unknown_bucket[k] > 0 for k in ("users", "drivers", "outgoingTrips", "incomingTrips", "parcelsTotal", "passengers")):
                all_regions.append(unknown_bucket)

            all_regions.sort(
                key=lambda x: (x["outgoingTrips"] + x["incomingTrips"] + x["parcelsTotal"] + x["passengers"]),
                reverse=True,
            )

            return {
                "labels": [r["name"] for r in all_regions],
                "points": all_regions,
                "flows": flows,
                "series": ["outgoingTrips", "incomingTrips", "users", "drivers", "parcelsTotal", "passengers"],
                "total": len(all_regions),
                "previousPeriodTotal": 0,
            }


def compute_region_detail(
    region_id: int, start_utc: datetime, end_utc: datetime, group_by: str
) -> Dict[str, Any]:
    buckets = generate_buckets(start_utc, end_utc, group_by)
    labels = [format_bucket_label(b, group_by) for b in buckets]
    keys = [bucket_key_str(b, group_by) for b in buckets]

    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if region_id == 0:
                reg_name = "Naməlum"
                dep_cond = "dep.root_id IS NULL"
                dst_cond = "dst.root_id IS NULL"
                dep_params: List[Any] = []
                dst_params: List[Any] = []
            else:
                cur.execute("SELECT id, name FROM locations WHERE id = %s", (region_id,))
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=404, detail="Region tapılmadı")
                reg_name = normalize_region_name(row["name"])
                dep_cond = "dep.root_id = %s"
                dst_cond = "dst.root_id = %s"
                dep_params = [region_id]
                dst_params = [region_id]

            # Monthly trend for trips (outgoing + incoming)
            b_expr = sql_bucket_expr("t.created_at", group_by)
            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT {b_expr} AS bucket,
                       COUNT(*) FILTER (WHERE {dep_cond}) AS outgoing,
                       COUNT(*) FILTER (WHERE {dst_cond}) AS incoming
                FROM trips t
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                LEFT JOIN loc_root dst ON dst.id = t.destination_location_id
                WHERE t.created_at BETWEEN %s AND %s AND ({dep_cond} OR {dst_cond})
                GROUP BY 1 ORDER BY 1
                """,
                dep_params + dst_params + [start_utc, end_utc] + dep_params + dst_params,
            )
            by_k = {bucket_key_str(r["bucket"], group_by): r for r in cur.fetchall() if r["bucket"]}
            trend = [
                {
                    "key": k,
                    "label": labels[i],
                    "outgoingTrips": int(by_k.get(k, {}).get("outgoing") or 0),
                    "incomingTrips": int(by_k.get(k, {}).get("incoming") or 0),
                }
                for i, k in enumerate(keys)
            ]

            # Connected partner regions
            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT CASE WHEN {dep_cond} THEN COALESCE(dst.root_name, 'Naməlum')
                            ELSE COALESCE(dep.root_name, 'Naməlum') END AS partner_name,
                       CASE WHEN {dep_cond} THEN COALESCE(dst.root_id, 0)
                            ELSE COALESCE(dep.root_id, 0) END AS partner_id,
                       COUNT(*) AS trips
                FROM trips t
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                LEFT JOIN loc_root dst ON dst.id = t.destination_location_id
                WHERE t.created_at BETWEEN %s AND %s AND ({dep_cond} OR {dst_cond})
                GROUP BY 1, 2
                ORDER BY trips DESC
                LIMIT 10
                """,
                dep_params + dep_params + [start_utc, end_utc] + dep_params + dst_params,
            )
            connected = [
                {
                    "id": int(r["partner_id"] or 0),
                    "name": normalize_region_name(r["partner_name"]),
                    "trips": int(r["trips"] or 0),
                }
                for r in cur.fetchall()
            ]

            # Summary KPIs for this region
            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT
                    COUNT(DISTINCT t.id) FILTER (WHERE {dep_cond}) AS out_trips,
                    COUNT(DISTINCT t.id) FILTER (WHERE {dst_cond}) AS in_trips,
                    COUNT(DISTINCT t.driver_id) AS drivers
                FROM trips t
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                LEFT JOIN loc_root dst ON dst.id = t.destination_location_id
                WHERE t.created_at BETWEEN %s AND %s AND ({dep_cond} OR {dst_cond})
                """,
                dep_params + dst_params + [start_utc, end_utc] + dep_params + dst_params,
            )
            kpi_t = cur.fetchone() or {}

            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT COUNT(DISTINCT b.user_id) AS users,
                       COUNT(bp.id) AS passengers
                FROM bookings b
                JOIN trips t ON t.id = b.trip_id
                LEFT JOIN booking_passengers bp ON bp.booking_id = b.id
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                LEFT JOIN loc_root dst ON dst.id = t.destination_location_id
                WHERE b.created_at BETWEEN %s AND %s AND ({dep_cond} OR {dst_cond})
                """,
                [start_utc, end_utc] + dep_params + dst_params,
            )
            kpi_b = cur.fetchone() or {}

            cur.execute(
                f"""
                {LOC_ROOT_CTE}
                SELECT COUNT(pbi.id) AS parcels
                FROM package_booking_items pbi
                JOIN bookings b ON b.id = pbi.booking_id
                JOIN trips t ON t.id = b.trip_id
                LEFT JOIN loc_root dep ON dep.id = t.departure_location_id
                LEFT JOIN loc_root dst ON dst.id = t.destination_location_id
                WHERE pbi.created_at BETWEEN %s AND %s AND ({dep_cond} OR {dst_cond})
                """,
                [start_utc, end_utc] + dep_params + dst_params,
            )
            kpi_p = cur.fetchone() or {}

            return {
                "region": {"id": region_id, "name": reg_name},
                "kpis": {
                    "outgoingTrips": int(kpi_t.get("out_trips") or 0),
                    "incomingTrips": int(kpi_t.get("in_trips") or 0),
                    "drivers": int(kpi_t.get("drivers") or 0),
                    "users": int(kpi_b.get("users") or 0),
                    "passengers": int(kpi_b.get("passengers") or 0),
                    "parcels": int(kpi_p.get("parcels") or 0),
                },
                "labels": labels,
                "points": trend,
                "series": ["outgoingTrips", "incomingTrips"],
                "connectedRegions": connected,
                "total": int(kpi_t.get("out_trips") or 0) + int(kpi_t.get("in_trips") or 0),
                "previousPeriodTotal": 0,
            }


def create_stats_router(get_current_admin_dep) -> APIRouter:
    router = APIRouter(prefix="/admin/stats", tags=["Admin Statistics"])

    @router.get("/summary")
    async def get_summary(
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        regions: Optional[str] = Query(default=None),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, ps, pe = parse_date_range(from_date, to_date)
        rids = parse_region_ids(regions)
        ckey = f"summary:{s.date()}:{e.date()}:{rids}"
        return stats_cache.get_or_compute(
            ckey, lambda: compute_summary(s, e, ps, pe, rids), ttl=CACHE_TTL, bypass=refresh
        )

    @router.get("/timeseries")
    async def get_timeseries(
        metric: str = Query(...),
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        groupBy: str = Query(default="month", pattern="^(day|week|month)$"),
        regions: Optional[str] = Query(default=None),
        compare: bool = Query(default=False),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, ps, pe = parse_date_range(from_date, to_date)
        rids = parse_region_ids(regions)
        ckey = f"ts:{metric}:{s.date()}:{e.date()}:{groupBy}:{rids}:{compare}"
        return stats_cache.get_or_compute(
            ckey,
            lambda: compute_timeseries(metric, s, e, ps, pe, groupBy, rids, compare),
            ttl=CACHE_TTL,
            bypass=refresh,
        )

    @router.get("/distribution")
    async def get_distribution(
        type: str = Query(...),
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        regions: Optional[str] = Query(default=None),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, _ps, _pe = parse_date_range(from_date, to_date)
        rids = parse_region_ids(regions)
        ckey = f"dist:{type}:{s.date()}:{e.date()}:{rids}"
        return stats_cache.get_or_compute(
            ckey, lambda: compute_distribution(type, s, e, rids), ttl=CACHE_TTL, bypass=refresh
        )

    @router.get("/top-drivers")
    async def get_top_drivers(
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        regions: Optional[str] = Query(default=None),
        limit: int = Query(default=10, ge=1, le=50),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, _ps, _pe = parse_date_range(from_date, to_date)
        rids = parse_region_ids(regions)
        ckey = f"top_drivers:{s.date()}:{e.date()}:{rids}:{limit}"
        return stats_cache.get_or_compute(
            ckey, lambda: compute_top_drivers(s, e, rids, limit), ttl=CACHE_TTL, bypass=refresh
        )

    @router.get("/top-routes")
    async def get_top_routes(
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        regions: Optional[str] = Query(default=None),
        limit: int = Query(default=10, ge=1, le=50),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, _ps, _pe = parse_date_range(from_date, to_date)
        rids = parse_region_ids(regions)
        ckey = f"top_routes:{s.date()}:{e.date()}:{rids}:{limit}"
        return stats_cache.get_or_compute(
            ckey, lambda: compute_top_routes(s, e, rids, limit), ttl=CACHE_TTL, bypass=refresh
        )

    @router.get("/regions")
    async def get_regions(
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, _ps, _pe = parse_date_range(from_date, to_date)
        ckey = f"regions:{s.date()}:{e.date()}"
        return stats_cache.get_or_compute(
            ckey, lambda: compute_regions_overview(s, e), ttl=CACHE_TTL, bypass=refresh
        )

    @router.get("/regions/{region_id}")
    async def get_region_detail(
        region_id: int,
        from_date: Optional[str] = Query(default=None, alias="from"),
        to_date: Optional[str] = Query(default=None, alias="to"),
        groupBy: str = Query(default="month", pattern="^(day|week|month)$"),
        refresh: bool = Query(default=False),
        _admin=Depends(get_current_admin_dep),
    ):
        s, e, _ps, _pe = parse_date_range(from_date, to_date)
        ckey = f"region_detail:{region_id}:{s.date()}:{e.date()}:{groupBy}"
        return stats_cache.get_or_compute(
            ckey,
            lambda: compute_region_detail(region_id, s, e, groupBy),
            ttl=CACHE_TTL,
            bypass=refresh,
        )

    return router
