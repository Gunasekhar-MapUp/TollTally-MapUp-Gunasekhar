"""What happens to a toll when the GPS is silent around it?

1. Pick 10 tolls at random (fixed seed): 4 barriers, 3 ticket entries, 3 ticket exits, all on different roads and trucks.
2. Delete the GPS points around each one for 1, 3, 5, 10, 30 and 120 minutes, send the trip again, and compare with the
   saved answer for the full trip.

Every answer is cached, so a second run makes no calls. --max-calls is a hard limit on real requests, retries included.

    python -m scripts.gps_gaps                    # plan only, no calls
    python -m scripts.gps_gaps --max-calls 59
"""
import argparse
import json
import random
from datetime import datetime, timedelta, timezone

from pymongo import MongoClient

from pipeline import lake, tollguru
from pipeline.config import MONGO_DB, MONGO_URL
from pipeline.geo import haversine_km
from pipeline.tolls import paid_tolls, parse_tolls

GAPS_MIN = [1, 3, 5, 10, 30, 120]
MARGIN = timedelta(minutes=3)  # GPS kept at both ends of the trip
WANTED = {"barrier": 4, "entry": 3, "exit": 3}
SEED = 5


def utc(text: str) -> datetime:
    return datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def pick_spots(db) -> list[dict]:
    trips = {t["_id"]: t for t in db.trips.find({"status": "ok", "parts": {"$in": [1, None]}, "toll_count": {"$gte": 1}})}
    pool = {kind: [] for kind in WANTED}
    for toll in db.tolls.find({"express_lane": {"$ne": True}, "cost": {"$gt": 0}}).sort("_id", 1):
        trip = trips.get(toll["trip_id"])
        if not trip:
            continue
        times = {"barrier": toll["time"]} if toll["toll_type"] == "barrier" else {"entry": toll["entry_time"], "exit": toll["time"]}
        for kind, at in times.items():
            # 8 minutes from both ends of the trip, so a 10-minute gap always has points on both sides
            if at and utc(at) - trip["start_time"] > timedelta(minutes=8) and trip["end_time"] - utc(at) > timedelta(minutes=8):
                pool[kind].append({"kind": kind, "toll": toll, "trip": trip, "at": utc(at)})
    rng, roads, trucks, spots = random.Random(SEED), set(), set(), []
    for kind, n in WANTED.items():
        rng.shuffle(pool[kind])
        for spot in pool[kind]:
            if n and spot["toll"]["road"] not in roads and spot["trip"]["vehicle_id"] not in trucks:
                spots.append(spot)
                roads.add(spot["toll"]["road"])
                trucks.add(spot["trip"]["vehicle_id"])
                n -= 1
    return spots


def cut(points: list[tuple], at: datetime, minutes: int) -> tuple[list, list] | None:
    """Points before and after a gap centred on the toll, moved if it would reach the end of the trip. None if it can't fit."""
    length = timedelta(minutes=minutes)
    first, last = points[0][0] + MARGIN, points[-1][0] - MARGIN
    if last - first < length:
        return None
    start = min(max(at - length / 2, first), last - length)
    return [p for p in points if p[0] < start], [p for p in points if p[0] > start + length]


def outcome(before: dict, response: dict) -> str:
    rows = paid_tolls(parse_tolls(response))
    if any(r["toll_name"] == before["toll_name"] and r["cost"] == before["cost"] for r in rows):
        return "same"
    others = [r for r in rows if r["road"] == before["road"] and r["toll_type"] == before["toll_type"] == "ticket"]
    return "wrong " + "+".join(f"{r['toll_name']} ${r['cost']}" for r in others) if others else "lost"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-calls", type=int, default=0)
    args = ap.parse_args()
    db, con = MongoClient(MONGO_URL, tz_aware=True)[MONGO_DB], lake.connect()

    posted = 0
    real_post = tollguru.requests.post

    def counted_post(*a, **k):
        nonlocal posted
        if posted >= args.max_calls:
            raise SystemExit(f"Stopped: {posted} calls made, the limit is {args.max_calls}.")
        posted += 1
        return real_post(*a, **k)
    tollguru.requests.post = counted_post

    def send(trip, points, meta):
        try:
            return tollguru.gps_tracks(tollguru.to_csv(points), trip["vehicle_id"], trip["vehicle_type"], meta)[0]
        except tollguru.TollGuruError as e:
            return {"error": str(e)}

    results = []
    for spot in pick_spots(db):
        trip, toll = spot["trip"], spot["toll"]
        points = lake.read_points(con, trip["vehicle_id"], trip["start_time"], trip["end_time"] + timedelta(seconds=1))
        key = tollguru.request_key(tollguru.to_csv(points), tollguru.build_params(trip["vehicle_id"], trip["vehicle_type"]))
        assert key == trip["request_key"], f"{trip['_id']}: not the points of the saved trip"
        print(f"\n{spot['kind']:<8}{toll['road']}: {toll['toll_name']} ${toll['cost']}  ({trip['_id']}, {spot['at']:%H:%M:%S})")
        for minutes in GAPS_MIN:
            parts = cut(points, spot["at"], minutes)
            if not parts:
                print(f"  {minutes:>3} min: the trip is too short")
                continue
            left, right = parts
            a, b = left[-1], right[0]
            row = {"kind": spot["kind"], "road": toll["road"], "toll": toll["toll_name"], "cost": toll["cost"],
                   "trip": trip["_id"], "gap_min": minutes, "removed": len(points) - len(left) - len(right),
                   "km": round(haversine_km(*a[1:], *b[1:]), 1)}
            if not args.max_calls:
                print(f"  {minutes:>3} min: {row['removed']:>3} points removed, {row['km']:>5} km apart")
                continue
            meta = {"test": "gap", "trip_id": trip["_id"], "minutes": minutes}
            response = send(trip, left + right, meta)
            row["gap"] = response.get("error") or outcome(toll, response)
            row["trip_cost"] = [trip["toll_cost"], round(sum(r["cost"] or 0 for r in paid_tolls(parse_tolls(response))), 2)]
            row["warned"] = any(w["type"] == "missing_id_from_pair" for w in response.get("warnings") or [])
            results.append(row)
            print(f"  {minutes:>3} min, {row['km']:>5} km: {row['gap']}{' (ticket warning)' if row['warned'] else ''}, trip ${row['trip_cost'][0]} -> ${row['trip_cost'][1]}", flush=True)
            with open("results/gps_gaps.json", "w", encoding="utf-8") as f:
                json.dump(results, f, indent=1)
    print(f"\n{posted} calls made.")


if __name__ == "__main__":
    main()
