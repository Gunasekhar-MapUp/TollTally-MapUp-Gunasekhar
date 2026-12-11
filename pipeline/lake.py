"""The GPS "data lake": Parquet files split by vehicle and UTC day.

Layout: data/lake/gps/vehicle_id=<id>/date=<YYYY-MM-DD>/*.parquet
GPS points stay here, not in MongoDB (MongoDB only holds metadata and API results).
"""
import duckdb

from pipeline.config import LAKE_DIR


def connect(database=":memory:") -> duckdb.DuckDBPyConnection:
    con = duckdb.connect(str(database))
    con.execute("SET TimeZone = 'UTC'")
    return con


def read_points(con, vehicle_id: str, start, end) -> list[tuple]:
    """GPS points of one vehicle with start <= timestamp < end, oldest first.

    Returns (timestamp, latitude, longitude) tuples. start/end are UTC datetimes.
    """
    glob = (LAKE_DIR / f"vehicle_id={vehicle_id}" / "*" / "*.parquet").as_posix()
    return con.execute(
        f"""SELECT timestamp, latitude, longitude
            FROM read_parquet('{glob}', hive_partitioning = false)
            WHERE timestamp >= ? AND timestamp < ?
            ORDER BY timestamp""",
        [start, end],
    ).fetchall()
