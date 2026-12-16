"""On 7 and 14 October 2026 many trucks have no GPS from 07:30 UTC to midnight, though they kept driving.
My trip rule splits there, so the road in between is never priced. Can the API price it from the two ends?

For each gap, send the 2 hours before it and the 2 hours after it as ONE request, and keep only the tolls
the API places inside the gap.

  test: hide the same hours on 10 random normal truck-days, and compare with the tolls I already have for them
  real: fill the real gaps (trucks that came back more than 100 km away). The test says not to trust the result,
        so I only ran it for Truck 068, where I know what TollTally filled in

Every answer is cached, so a second run makes no calls. --max-calls is a hard limit on real requests.

    python -m scripts.gps_outage test --max-calls 10
    python -m scripts.gps_outage real --vehicle 912774373085976 --max-calls 1
"""
import argparse
import json
import random
from datetime import datetime, time, timedelta, timezone

from pymongo import MongoClient

from pipeline import lake, tollguru
from pipeline.config import MONGO_DB, MONGO_URL
from pipeline.geo import haversine_km
from pipeline.tolls import paid_tolls, parse_tolls

OUTAGES = ["2026-10-07", "2026-10-14"]
START = time(7, 30, tzinfo=timezone.utc)
LENGTH = timedelta(hours=16, minutes=30)
SIDE = timedelta(hours=2)
MIN_KM = 100
TESTS, SEED = 10, 5


def gap_ends(con, vehicle_id: str, day: datetime):
    """(points before, points after, points inside) the 07:30-24:00 window."""
    start = datetime.combine(day, START)
    end = start + LENGTH
    points = lake.read_points(con, vehicle_id, start - SIDE, end + SIDE)
    return ([p for p in points if p[0] < start], [p for p in points if p[0] >= end], [p for p in points if start <= p[0] < end])


def find_gaps(con, db, mode: str) -> list[tuple]:
    vehicles = list(db.vehicles.find().sort("_id", 1))
    gaps = []
    if mode == "real":
        for day in map(datetime.fromisoformat, OUTAGES):
            for v in vehicles:
                before, after, inside = gap_ends(con, v["_id"], day)
                # the last point can be a few seconds after 07:30, and the first a few before midnight
                noon = datetime.combine(day, time(12, tzinfo=timezone.utc))
                before += [p for p in inside if p[0] < noon]
                after = [p for p in inside if p[0] >= noon] + after
                if before and after and after[0][0] - before[-1][0] > timedelta(hours=16) and haversine_km(*before[-1][1:], *after[0][1:]) > MIN_KM:
                    gaps.append((v, day, before, after))
        return gaps
    rng, used = random.Random(SEED), set()
    while len(gaps) < TESTS:
        v, day = rng.choice(vehicles), datetime(2026, 9, 4) + timedelta(days=rng.randrange(88))
        if v["_id"] in used or day.date().isoformat() in OUTAGES:
            continue
        before, after, inside = gap_ends(con, v["_id"], day)
        if before and after and len(inside) > 1000 and haversine_km(*before[-1][1:], *after[0][1:]) > MIN_KM:
            used.add(v["_id"])
            gaps.append((v, day, before, after))
    return gaps


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["test", "real"])
    ap.add_argument("--max-calls", type=int, default=0)
    ap.add_argument("--vehicle", help="only this vehicle")
    args = ap.parse_args()
    db, con = MongoClient(MONGO_URL, tz_aware=True)[MONGO_DB], lake.connect()

    posted, real_post = 0, tollguru.requests.post

    def counted_post(*a, **k):
        nonlocal posted
        if posted >= args.max_calls:
            raise SystemExit(f"Stopped: {posted} calls made, the limit is {args.max_calls}.")
        posted += 1
        return real_post(*a, **k)
    tollguru.requests.post = counted_post

    results = []
    for v, day, before, after in find_gaps(con, db, args.mode):
        if args.vehicle and v["_id"] != args.vehicle:
            continue
        lo, hi = (f"{p[0]:%Y-%m-%dT%H:%M:%SZ}" for p in (before[-1], after[0]))
        known = sorted((t["toll_name"], t["cost"]) for t in db.tolls.find(
            {"vehicle_id": v["_id"], "express_lane": {"$ne": True}, "time": {"$gt": lo, "$lt": hi}}))
        row = {"vehicle_id": v["_id"], "vehicle_type": v["vehicle_type"], "from": lo, "to": hi,
               "km": round(haversine_km(*before[-1][1:], *after[0][1:])), "known": known}
        try:
            response, _ = tollguru.gps_tracks(tollguru.to_csv(before + after), v["_id"], v["vehicle_type"],
                                              {"test": "outage", "mode": args.mode, "day": day.date().isoformat()})
            row["found"] = sorted((t["toll_name"], t["cost"]) for t in paid_tolls(parse_tolls(response)) if lo < t["time"] < hi)
        except tollguru.TollGuruError as e:
            row["error"] = str(e)[:200]
        results.append(row)
        print(f"\n{v['_id']} {v['vehicle_type']} {day:%d %b}, {row['km']} km apart")
        print(f"  known: {len(known)} tolls, ${sum(c for _, c in known):.2f}  {known}")
        print(f"  found: {row.get('error') or '%d tolls, $%.2f  %s' % (len(row['found']), sum(c or 0 for _, c in row['found']), row['found'])}", flush=True)
        with open(f"results/gps_outage_{args.mode}.json", "w", encoding="utf-8") as f:
            json.dump(results, f, indent=1)
    print(f"\n{posted} calls made.")


if __name__ == "__main__":
    main()
