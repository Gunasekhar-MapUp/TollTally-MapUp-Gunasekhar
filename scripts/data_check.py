"""Reproduce every number in docs/data-check.md from the raw Parquet files.

Usage:  python -m scripts.data_check
"""
from pipeline import lake
from pipeline.config import ROOT, RAW_DATA_DIR
from pipeline.geo import haversine_km_sql

WORK_DB = ROOT / "data" / "tmp" / "data_check.duckdb"
MOVING_KMH = 5  # implied speed above this counts as driving

CHECKS = {
    "Totals": """SELECT count(*) AS points, count(DISTINCT vehicle_id) AS vehicles,
                 (SELECT count(*) FROM (SELECT DISTINCT vehicle_id, CAST(timestamp AS DATE) FROM raw)) AS vehicle_days,
                 count(DISTINCT CAST(timestamp AS DATE)) AS calendar_days,
                 min(timestamp) AS first, max(timestamp) AS last FROM raw""",
    "Points per file": """SELECT regexp_extract(filename, 'gps_[0-9-]+') AS file, count(*) AS points,
                 count(DISTINCT vehicle_id) AS vehicles FROM raw GROUP BY 1 ORDER BY 1""",
    "Bad values": """SELECT count(*) FILTER (WHERE latitude IS NULL OR longitude IS NULL OR timestamp IS NULL) AS nulls,
                 count(*) FILTER (WHERE latitude = 0 AND longitude = 0) AS zero_zero,
                 count(*) FILTER (WHERE abs(latitude) > 90 OR abs(longitude) > 180) AS out_of_range FROM raw""",
    "Duplicates": """SELECT (SELECT count(*) FROM raw) - (SELECT count(*) FROM (SELECT DISTINCT vehicle_id, timestamp, latitude, longitude FROM raw)) AS exact_dupes,
                 (SELECT count(*) FROM raw) - (SELECT count(*) FROM (SELECT DISTINCT vehicle_id, timestamp FROM raw)) AS same_time_dupes""",
    "Out of order (file order, per vehicle)": """SELECT count(*) FILTER (WHERE timestamp < prev) AS out_of_order FROM (
                 SELECT timestamp, lag(timestamp) OVER (PARTITION BY filename, vehicle_id ORDER BY rn) AS prev FROM raw)""",
    "Bounding box": """SELECT min(latitude), max(latitude), min(longitude), max(longitude) FROM raw""",
    "Vehicle types": """SELECT vehicle_type, count(*) AS vehicles, max(height) AS max_h, max(weight) AS max_w,
                 max(length) AS max_l FROM vehicles GROUP BY 1""",
    "Vehicles: GPS vs vehicles.csv": """SELECT
                 (SELECT count(DISTINCT vehicle_id) FROM raw WHERE vehicle_id NOT IN (SELECT vehicle_id FROM vehicles)) AS gps_only,
                 (SELECT count(*) FROM vehicles WHERE vehicle_id NOT IN (SELECT DISTINCT vehicle_id FROM raw)) AS csv_only""",
    "Active vehicles per month": """SELECT strftime(timestamp, '%Y-%m') AS month, count(DISTINCT vehicle_id) AS vehicles
                 FROM raw GROUP BY 1 ORDER BY 1""",
    "Interval between points (all)": """SELECT CASE WHEN dt <= 15 THEN 'a: <=15 s' WHEN dt <= 60 THEN 'b: 15-60 s'
                 WHEN dt <= 300 THEN 'c: 1-5 min' WHEN dt <= 1800 THEN 'd: 5-30 min' WHEN dt <= 7200 THEN 'e: 30 min-2 h'
                 ELSE 'f: > 2 h' END AS bucket, count(*) AS n FROM p WHERE dt > 0 GROUP BY 1 ORDER BY 1""",
    "Interval while driving (s): p50, p90, p99": f"""SELECT quantile_cont(dt, [0.5, 0.9, 0.99]) FROM p
                 WHERE dt > 0 AND kmh > {MOVING_KMH}""",
    "~5 min intervals: share where the truck did not move (< 100 m)": """SELECT count(*) AS n,
                 round(avg(CASE WHEN km < 0.1 THEN 1 ELSE 0 END), 5) AS parked_share FROM p WHERE dt BETWEEN 290 AND 310""",
    "Vehicles whose median interval is > 60 s": """SELECT vehicle_id, median(dt) AS median_s, count(*) AS points
                 FROM p WHERE dt > 0 GROUP BY 1 HAVING median(dt) > 60""",
    "Jumps faster than 150 km/h": """SELECT count(*) AS n, count(DISTINCT vehicle_id) AS vehicles,
                 quantile_cont(km, [0.5, 0.99]) AS km_p50_p99, max(km) AS km_max FROM p WHERE dt > 0 AND kmh > 150""",
    "Silent while driving (gap > 2 min and moved > 2 km)": """SELECT count(*) AS n, median(dt) / 3600 AS median_h,
                 median(km) AS median_km FROM p WHERE dt > 120 AND km > 2""",
    "Vehicle-days driving across UTC midnight (> 30 km/h, 23:55-00:05)": """SELECT count(*) FROM (
                 SELECT DISTINCT vehicle_id, CAST(timestamp AS DATE) FROM p WHERE kmh > 30
                 AND (strftime(timestamp, '%H:%M') >= '23:55' OR strftime(timestamp, '%H:%M') < '00:05'))""",
    "Points and km per vehicle-day: p10, p50, p90, max": """SELECT quantile_cont(n, [0.1, 0.5, 0.9]) AS points,
                 max(n) AS max_points, quantile_cont(km, [0.1, 0.5, 0.9]) AS km, max(km) AS max_km FROM (
                 SELECT vehicle_id, CAST(timestamp AS DATE), count(*) AS n, sum(coalesce(km, 0)) AS km FROM p GROUP BY 1, 2)""",
}


def main() -> None:
    # 22M rows don't fit in RAM on a small laptop: use an on-disk database that can spill.
    WORK_DB.parent.mkdir(parents=True, exist_ok=True)
    WORK_DB.unlink(missing_ok=True)
    con = lake.connect(WORK_DB)
    con.execute("SET memory_limit = '1GB'")
    raw = (RAW_DATA_DIR / "gps_*.parquet").as_posix()
    csv = (RAW_DATA_DIR / "vehicles.csv").as_posix()
    # rn = row position inside its file, for the out-of-order check.
    con.execute(f"""CREATE TABLE raw AS SELECT vehicle_id, timestamp, latitude, longitude,
        regexp_extract(filename, 'gps_[0-9-]+') AS filename, file_row_number AS rn
        FROM read_parquet('{raw}', filename = true, file_row_number = true)""")
    con.execute(f"CREATE TABLE vehicles AS SELECT * FROM read_csv('{csv}', types = {{'vehicle_id': 'VARCHAR'}})")
    km = haversine_km_sql("lag(latitude) OVER w", "lag(longitude) OVER w", "latitude", "longitude")
    con.execute(f"""CREATE TABLE p AS SELECT vehicle_id, timestamp, dt, km, km / (dt / 3600) AS kmh FROM (
        SELECT vehicle_id, timestamp, epoch(timestamp - lag(timestamp) OVER w) AS dt, {km} AS km
        FROM raw WINDOW w AS (PARTITION BY vehicle_id ORDER BY timestamp))""")
    for title, sql in CHECKS.items():
        print(f"\n## {title}")
        rel = con.sql(sql)
        print(" | ".join(rel.columns))
        for row in rel.fetchall():
            print(" | ".join(str(v) for v in row))
    con.close()
    WORK_DB.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
