"""Load the raw data. Safe to run again: it rebuilds the lake and upserts MongoDB.

1. Raw monthly Parquet (all vehicles mixed) -> data/lake/gps split by vehicle and UTC day,
   sorted by time, without exact duplicates or impossible coordinates.
2. vehicles.csv + per-vehicle GPS stats -> MongoDB `vehicles`.
3. One summary per vehicle and UTC day -> MongoDB `vehicle_days` (used to pick days to process).

Usage:  python -m scripts.load_data
"""
import time

from pymongo import MongoClient, ReplaceOne

from pipeline import lake
from pipeline.config import LAKE_DIR, MONGO_DB, MONGO_URL, RAW_DATA_DIR
from pipeline.geo import haversine_km_sql


def build_lake(con) -> None:
    raw = (RAW_DATA_DIR / "gps_*.parquet").as_posix()
    LAKE_DIR.mkdir(parents=True, exist_ok=True)
    # DISTINCT ON keeps one point per (vehicle, timestamp); the data check found none repeated,
    # but a production feed can repeat points.
    con.execute(f"""
        COPY (
            SELECT DISTINCT ON (vehicle_id, timestamp)
                   vehicle_id, timestamp, latitude, longitude,
                   CAST(timestamp AS DATE) AS date
            FROM read_parquet('{raw}')
            WHERE latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180
              AND NOT (latitude = 0 AND longitude = 0)
            ORDER BY vehicle_id, timestamp
        ) TO '{LAKE_DIR.as_posix()}'
        (FORMAT parquet, PARTITION_BY (vehicle_id, date), OVERWRITE, FILENAME_PATTERN 'points_{{i}}')
    """)


def vehicle_day_stats(con) -> list[tuple]:
    glob = (LAKE_DIR / "*" / "*" / "*.parquet").as_posix()
    km = haversine_km_sql("prev_lat", "prev_lon", "latitude", "longitude")
    return con.execute(f"""
        WITH p AS (
            SELECT vehicle_id, date, timestamp, latitude, longitude,
                   lag(latitude)  OVER w AS prev_lat,
                   lag(longitude) OVER w AS prev_lon
            FROM read_parquet('{glob}', hive_partitioning = true, hive_types = {{'vehicle_id': VARCHAR, 'date': DATE}})
            WINDOW w AS (PARTITION BY vehicle_id, date ORDER BY timestamp)
        )
        SELECT vehicle_id, date, count(*) AS points, min(timestamp), max(timestamp),
               round(sum(coalesce({km}, 0)), 1) AS km,
               min(latitude), max(latitude), min(longitude), max(longitude)
        FROM p GROUP BY vehicle_id, date ORDER BY vehicle_id, date
    """).fetchall()


def main() -> None:
    t0 = time.time()
    con = lake.connect()
    print(f"Building lake from {RAW_DATA_DIR} ...")
    build_lake(con)
    print(f"  done in {time.time() - t0:.0f}s -> {LAKE_DIR}")

    days = vehicle_day_stats(con)
    vehicles_csv = (RAW_DATA_DIR / "vehicles.csv").as_posix()
    vehicles = con.execute(f"SELECT * FROM read_csv('{vehicles_csv}', all_varchar = true)").fetchall()

    db = MongoClient(MONGO_URL)[MONGO_DB]
    day_ops, per_vehicle = [], {}
    for vid, date, points, first_ts, last_ts, km, lat_min, lat_max, lon_min, lon_max in days:
        day_ops.append(ReplaceOne({"_id": f"{vid}_{date}"}, {
            "vehicle_id": vid, "date": str(date), "points": points,
            "first_ts": first_ts, "last_ts": last_ts, "km": km,
            "bbox": [lon_min, lat_min, lon_max, lat_max],
        }, upsert=True))
        v = per_vehicle.setdefault(vid, {"points": 0, "days": 0, "km": 0.0, "first_ts": first_ts, "last_ts": last_ts})
        v["points"] += points
        v["days"] += 1
        v["km"] = round(v["km"] + km, 1)
        v["first_ts"] = min(v["first_ts"], first_ts)
        v["last_ts"] = max(v["last_ts"], last_ts)

    vehicle_ops = [
        ReplaceOne({"_id": vid}, {
            "vehicle_type": vtype,
            "height": float(height), "weight": float(weight), "length": float(length),
            "gps": per_vehicle.get(vid),
        }, upsert=True)
        for vid, vtype, height, weight, length in vehicles
    ]

    db.vehicle_days.bulk_write(day_ops)
    db.vehicles.bulk_write(vehicle_ops)
    db.vehicle_days.create_index([("vehicle_id", 1), ("date", 1)])
    db.vehicle_days.create_index("date")
    print(f"  MongoDB: {db.vehicles.count_documents({})} vehicles, {db.vehicle_days.count_documents({})} vehicle-days")
    print(f"Total {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
