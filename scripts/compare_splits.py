"""Send one vehicle-day to the API in different ways and compare the tolls.

  (a) the whole UTC day in one request
  (b) my Day 2 trips (stop or silent gap of 30 min)
  (c) 30-minute pieces (every half hour on the clock, pieces under 1 km left out)
  (d) my toll-aware trips: (b) with trips joined so no ticket road is cut

Usage:
  python -m scripts.compare_splits --vehicle 911519658998044 --date 2026-10-16 --dry-run
  python -m scripts.compare_splits --vehicle 911519658998044 --date 2026-10-16 --max-calls 40

It spends nothing unless every request it needs fits in --max-calls, so a comparison is never half done.
Every response is cached: running it again is free. Prints a Markdown table for docs/splitting.md.
"""
import argparse
from datetime import date, datetime, time, timedelta, timezone

from pymongo import MongoClient

from pipeline import lake, tollguru
from pipeline.config import API_RESPONSES_DIR, MONGO_DB, MONGO_URL
from pipeline.geo import haversine_km
from pipeline.toll_aware import join_cut_tickets, open_tickets
from pipeline.tolls import paid_tolls, parse_tolls
from pipeline.trips import MIN_TRIP_KM, split_trips

PIECE = timedelta(minutes=30)


def km(points):
    return sum(haversine_km(a[1], a[2], b[1], b[2]) for a, b in zip(points, points[1:]))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--vehicle", required=True)
    ap.add_argument("--date", required=True)
    ap.add_argument("--max-calls", type=int, default=0)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    vid = args.vehicle
    vtype = MongoClient(MONGO_URL)[MONGO_DB].vehicles.find_one({"_id": vid})["vehicle_type"]
    start = datetime.combine(date.fromisoformat(args.date), time(0), tzinfo=timezone.utc)
    end = start + timedelta(days=1)
    points = lake.read_points(lake.connect(), vid, start - timedelta(days=1), end + timedelta(days=1))
    day = [p for p in points if start <= p[0] < end]

    all_trips = split_trips(points)
    in_day = [k for k, t in enumerate(all_trips) if start <= t.start < end]
    pieces = []
    for k in range(48):
        w = [p for p in day if start + k * PIECE <= p[0] < start + (k + 1) * PIECE]
        if len(w) > 1 and km(w) >= MIN_TRIP_KM:
            pieces.append(w)
    ways = {
        "(a) whole day": [day],
        "(b) Day 2 trips": [all_trips[k].points for k in in_day],
        "(c) 30-min pieces": pieces,
    }

    def key(pts):
        return tollguru.request_key(tollguru.to_csv(pts), tollguru.build_params(vid, vtype))

    needed = {key(p) for reqs in ways.values() for p in reqs if not (API_RESPONSES_DIR / f"{key(p)}.json").exists()}
    print(f"{vid} ({vtype}) on {args.date}: " + ", ".join(f"{w} {len(r)} requests" for w, r in ways.items()))
    print(f"Not in the cache: {len(needed)} requests (plus any joins for (d)).")
    if args.dry_run:
        return
    if len(needed) > args.max_calls:
        raise SystemExit(f"Needs {len(needed)} calls but --max-calls is {args.max_calls}: nothing sent.")

    def price(pts):
        try:
            return tollguru.gps_tracks(tollguru.to_csv(pts), vid, vtype, meta={"vehicle_id": vid, "compare": args.date})[0]
        except tollguru.TollGuruError as e:
            print(f"    request failed: {e}")
            return None

    window = all_trips[max(in_day[0] - 1, 0):in_day[-1] + 2]
    joined, inside = join_cut_tickets(window, lambda t: price(t.points), [start <= t.start < end for t in window])
    ways["(d) toll-aware trips"] = [t.points for t, ins in zip(joined, inside) if ins]

    rows, tolls_by_way = [], {}
    for way, reqs in ways.items():
        responses = [price(p) for p in reqs]
        ok = [r for r in responses if r is not None]
        tolls = [t for r in ok for t in paid_tolls(parse_tolls(r))]
        tolls_by_way[way] = tolls
        cut = [w.get("meta", {}).get("toll_loc_name") for r in ok for w in open_tickets(r)]
        rows.append((way, len(reqs), len(reqs) - len(ok), len(tolls), sum(t["cost"] or 0 for t in tolls),
                     sum(t["cost_max"] or 0 for t in tolls), cut))

    print("\n| Way | Requests | Failed | Tolls | Tag | Max | Cut tickets (API warning) |")
    print("|---|---:|---:|---:|---:|---:|---|")
    for way, n, failed, count, tag, mx, cut in rows:
        print(f"| {way} | {n} | {failed} | {count} | ${tag:.2f} | ${mx:.2f} | {len(cut)}{': ' + '; '.join(cut) if cut else ''} |")

    base = {t["toll_name"] for t in tolls_by_way["(a) whole day"]}
    for way, tolls in tolls_by_way.items():
        names = [t["toll_name"] for t in tolls]
        missing, extra = sorted(base - set(names)), sorted(set(names) - base)
        if missing or extra:
            print(f"\n{way} vs (a):")
            for n in missing:
                print(f"  missing  {n}")
            for t in tolls:
                if t["toll_name"] in extra:
                    print(f"  extra    {t['toll_name']} ({t['toll_type']}) ${t['cost'] or 0:.2f} at {t['time']}")


if __name__ == "__main__":
    main()
