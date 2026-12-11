"""Day 1: send one vehicle's GPS for one UTC day to the GPS Tracks API.

Usage:  python -m scripts.first_api_call <vehicle_id> <YYYY-MM-DD> [HH:MM:SS from] [HH:MM:SS to]
        python -m scripts.first_api_call 911519658998044 2026-10-16 15:58:00 22:46:00
Without from/to the whole UTC day is sent. Running it again reads the saved response
instead of calling the API.
"""
import sys
from datetime import date, datetime, time, timedelta, timezone

from pymongo import MongoClient

from pipeline import lake, tollguru
from pipeline.config import MONGO_DB, MONGO_URL


def main(vehicle_id: str, day: str, t_from: str = "00:00:00", t_to: str | None = None) -> None:
    d = date.fromisoformat(day)
    start = datetime.combine(d, time.fromisoformat(t_from), tzinfo=timezone.utc)
    end = datetime.combine(d, time.fromisoformat(t_to), tzinfo=timezone.utc) if t_to else \
        datetime.combine(d, time(0), tzinfo=timezone.utc) + timedelta(days=1)
    points = lake.read_points(lake.connect(), vehicle_id, start, end)
    vehicle = MongoClient(MONGO_URL)[MONGO_DB].vehicles.find_one({"_id": vehicle_id})
    if not points or not vehicle:
        sys.exit(f"No GPS points or no vehicle record for {vehicle_id} on {day}; run scripts.load_data first")

    csv_body = tollguru.to_csv(points)
    print(f"{vehicle_id} {day} ({vehicle['vehicle_type']}): {len(points)} points, {len(csv_body) / 1e6:.2f} MB of CSV")
    response, cached = tollguru.gps_tracks(
        csv_body, vehicle_id, vehicle["vehicle_type"], meta={"vehicle_id": vehicle_id, "from": start.isoformat(), "to": end.isoformat()}
    )
    print("from cache" if cached else "called the API")
    print("top-level keys:", list(response))


if __name__ == "__main__":
    main(*sys.argv[1:5])
