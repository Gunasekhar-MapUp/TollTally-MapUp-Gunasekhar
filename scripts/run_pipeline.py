"""Pipeline: GPS (lake) -> trips -> TollGuru API -> toll-aware joins -> MongoDB -> results/ (3 CSV files)

Usage:
  python -m scripts.run_pipeline --vehicles 911519658998044 --from 2026-10-16 --to 2026-10-17
  python -m scripts.run_pipeline --vehicles all --from 2026-09-03 --to 2026-12-04 --dry-run
  --vehicles   comma-separated vehicle ids, or "all"
  --from/--to  UTC dates; a trip belongs to the range if it STARTS in [from, to)
  --dry-run    split into trips and count them, without calling the API or writing to MongoDB
               (the count is before toll-aware joins, which need the API's answers)
  --max-calls  stop calling the API after this many real calls (default 20). Cached trips are free.
  --no-results update MongoDB but don't rewrite results/*.csv (for several runs in parallel; run once without it at the end)
  --retry-errors  send again the trips that failed in an earlier run (by default they are skipped,
               so a trip that always fails costs one call, not one per run)

Safe to run again: trip and toll ids come from the data, so a re-run updates the same documents,
and every API response is cached, so a re-run makes 0 new calls for trips it has already sent.
"""
import argparse
import csv
from datetime import date, datetime, time, timedelta, timezone

from pymongo import ASCENDING, MongoClient

from pipeline import lake, tollguru
from pipeline.config import API_RESPONSES_DIR, MONGO_DB, MONGO_URL, ROOT
from pipeline.toll_aware import join_cut_tickets, open_tickets
from pipeline.tolls import paid_tolls, parse_tolls
from pipeline.trips import split_trips

MARGIN = timedelta(days=1)  # read a day either side, so a trip is never cut at the edge of the range
RESULTS_DIR = ROOT / "results"


def utc_day(text: str) -> datetime:
    return datetime.combine(date.fromisoformat(text), time(0), tzinfo=timezone.utc)


def iso(ts) -> str:
    return ts.strftime("%Y-%m-%dT%H:%M:%SZ") if ts else ""


def process_vehicle(db, con, vehicle, start, end, args, stats) -> None:
    vid, vtype = vehicle["_id"], vehicle["vehicle_type"]
    points = lake.read_points(con, vid, start - MARGIN, end + MARGIN)
    all_trips = split_trips(points)
    in_range = [k for k, t in enumerate(all_trips) if start <= t.start < end]
    if args.dry_run:
        stats["trips"] += len(in_range)
        return

    # One trip either side of the range, so a ticket cut at the edge of the range can still be joined.
    # They are only sent to the API if a trip inside the range needs them.
    window = all_trips[max(in_range[0] - 1, 0):in_range[-1] + 2] if in_range else []
    priced = {}  # request key -> (response, status, error); a trip is sent at most once per run

    def price(t):
        csv_body = tollguru.to_csv(t.points)
        key = tollguru.request_key(csv_body, tollguru.build_params(vid, vtype))
        if key not in priced:
            cached = (API_RESPONSES_DIR / f"{key}.json").exists()
            failed_before = (API_RESPONSES_DIR / f"{key}.error.json").exists()
            if not cached and failed_before and not args.retry_errors:
                priced[key] = (None, "api_error", f"failed in an earlier run: data/api_responses/{key}.error.json")
                stats["known_errors"] += 1
            elif not cached and stats["calls"] >= args.max_calls:
                priced[key] = (None, "pending", None)  # over the call budget: send it next run
            else:
                try:
                    response, cached = tollguru.gps_tracks(csv_body, vid, vtype, meta={"vehicle_id": vid})
                except tollguru.RateLimited:
                    raise
                except tollguru.TollGuruError as e:
                    stats["calls"] += 1
                    stats["errors"] += 1
                    priced[key] = (None, "api_error", str(e)[:300])
                    print(f"    {vid} {t.start:%Y-%m-%d %H:%M}: {e}")
                else:
                    stats["cache_hits" if cached else "calls"] += 1
                    priced[key] = (response, "ok", None)
        return priced[key][0]

    for t, inside in zip(window, [start <= t.start < end for t in window]):
        if inside:
            price(t)
    trips, inside = join_cut_tickets(window, price, [start <= t.start < end for t in window])
    trips = [t for t, ins in zip(trips, inside) if ins]
    stats["trips"] += len(trips)

    trip_ids = []
    for t in trips:
        tid = f"{vid}_{t.start.astimezone(timezone.utc):%Y%m%dT%H%M%SZ}"
        trip_ids.append(tid)
        csv_body = tollguru.to_csv(t.points)
        key = tollguru.request_key(csv_body, tollguru.build_params(vid, vtype))
        response, status, error = priced[key]
        doc = {
            "vehicle_id": vid, "vehicle_type": vtype, "date": t.start.astimezone(timezone.utc).date().isoformat(),
            "start_time": t.start, "end_time": t.end, "points": len(t.points), "gps_km": t.gps_km,
            "starts_after_gap": t.starts_after_gap, "parts": t.parts, "status": status, "request_key": key,
            "updated_at": datetime.now(timezone.utc),
        }
        if t.parts > 1:
            stats["joined"] += 1
        if status == "pending":
            stats["pending"] += 1
        elif status == "api_error":
            doc["error"] = error
        else:
            tolls = parse_tolls(response)
            paid = paid_tolls(tolls)  # optional express lanes are kept as rows but not counted
            doc.update(
                distance_km=round(response["route"]["distance"]["value"] / 1000, 3),
                toll_count=len(paid),
                toll_cost=round(sum(r["cost"] or 0 for r in paid), 2),
                toll_cost_max=round(sum(r["cost_max"] or 0 for r in paid), 2),
                express_lane_count=len(tolls) - len(paid),
                currency=response["summary"].get("currency", "USD"),
                warnings=[w.get("type") for w in response.get("warnings") or []],
                open_tickets=[w.get("meta", {}).get("toll_loc_name") for w in open_tickets(response)],
            )
            db.tolls.delete_many({"trip_id": tid})
            if tolls:
                db.tolls.insert_many([
                    # date = the trip's day, so a date filter on tolls matches the same filter on trips
                    {"_id": f"{tid}_{i:02d}", "trip_id": tid, "vehicle_id": vid, "date": doc["date"], "seq": i, **row}
                    for i, row in enumerate(tolls, 1)
                ])
            db.api_responses.replace_one({"_id": key}, {
                "trip_id": tid, "vehicle_id": vid, "file": f"data/api_responses/{key}.json",
                "toll_count": len(tolls), "warnings": doc["warnings"],
                "polyline": response["route"].get("polyline"),  # the road driven, for the trip map
            }, upsert=True)
        if status != "ok":
            db.tolls.delete_many({"trip_id": tid})
        db.trips.replace_one({"_id": tid}, doc, upsert=True)

    # If the trip rule changed since the last run, old trips in this range are gone: remove them.
    first = min([start] + [t.start for t in trips])  # a joined trip can start just before the range
    stale = {"vehicle_id": vid, "start_time": {"$gte": first, "$lt": end}, "_id": {"$nin": trip_ids}}
    old_ids = [d["_id"] for d in db.trips.find(stale, {"_id": 1})]
    if old_ids:
        db.tolls.delete_many({"trip_id": {"$in": old_ids}})
        db.trips.delete_many({"_id": {"$in": old_ids}})


def write_results(db) -> None:
    RESULTS_DIR.mkdir(exist_ok=True)
    trip_cols = ["trip_id", "vehicle_id", "start_time", "end_time", "distance_km", "toll_count", "toll_cost",
                 "currency", "toll_cost_max", "gps_km", "parts", "status"]
    with open(RESULTS_DIR / "trips.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(trip_cols)
        for t in db.trips.find().sort([("vehicle_id", ASCENDING), ("start_time", ASCENDING)]):
            w.writerow([t["_id"], t["vehicle_id"], iso(t["start_time"]), iso(t["end_time"]), t.get("distance_km", ""),
                        t.get("toll_count", ""), t.get("toll_cost", ""), t.get("currency", ""),
                        t.get("toll_cost_max", ""), t["gps_km"], t.get("parts", 1), t["status"]])
    toll_cols = ["vehicle_id", "trip_id", "toll_name", "road", "toll_type", "entry_name", "exit_name", "time",
                 "time_local", "cost", "currency", "cost_max", "entry_time", "entry_time_local", "state", "agency", "express_lane"]
    with open(RESULTS_DIR / "tolls.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(toll_cols)
        for r in db.tolls.find().sort([("vehicle_id", ASCENDING), ("time", ASCENDING)]):
            w.writerow(["" if r.get(c) is None else r[c] for c in toll_cols])
    day_cols = ["vehicle_id", "date", "trips", "toll_count", "total_cost", "currency",  # the daily summary's columns
                "total_cost_max", "trips_not_priced", "distance_km"]
    with open(RESULTS_DIR / "daily_summary.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(day_cols)
        rows = db.trips.aggregate([
            {"$group": {
                "_id": {"date": "$date", "vehicle_id": "$vehicle_id"},
                "trips": {"$sum": 1},
                "trips_not_priced": {"$sum": {"$cond": [{"$eq": ["$status", "ok"]}, 0, 1]}},
                "toll_count": {"$sum": {"$ifNull": ["$toll_count", 0]}},
                "toll_cost": {"$sum": {"$ifNull": ["$toll_cost", 0]}},
                "toll_cost_max": {"$sum": {"$ifNull": ["$toll_cost_max", 0]}},
                "currency": {"$max": "$currency"},
                "distance_km": {"$sum": {"$ifNull": ["$distance_km", 0]}},
            }},
            {"$sort": {"_id.vehicle_id": 1, "_id.date": 1}},
        ])
        for r in rows:
            w.writerow([r["_id"]["vehicle_id"], r["_id"]["date"], r["trips"], r["toll_count"], round(r["toll_cost"], 2),
                        r["currency"] or "", round(r["toll_cost_max"], 2), r["trips_not_priced"],
                        round(r["distance_km"], 3)])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--vehicles", required=True)
    ap.add_argument("--from", dest="start", required=True)
    ap.add_argument("--to", dest="end", required=True)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--max-calls", type=int, default=20)
    ap.add_argument("--retry-errors", action="store_true")
    ap.add_argument("--no-results", action="store_true")
    args = ap.parse_args()
    start, end = utc_day(args.start), utc_day(args.end)

    db = MongoClient(MONGO_URL)[MONGO_DB]
    db.trips.create_index([("vehicle_id", ASCENDING), ("start_time", ASCENDING)])
    db.trips.create_index("date")
    db.tolls.create_index("trip_id")
    db.tolls.create_index([("vehicle_id", ASCENDING), ("time", ASCENDING)])

    query = {} if args.vehicles == "all" else {"_id": {"$in": args.vehicles.split(",")}}
    vehicles = list(db.vehicles.find(query).sort("_id", ASCENDING))
    con = lake.connect()
    stats = dict(trips=0, calls=0, cache_hits=0, errors=0, known_errors=0, pending=0, joined=0)
    started = datetime.now(timezone.utc)
    stopped = None
    for n, vehicle in enumerate(vehicles, 1):
        try:
            process_vehicle(db, con, vehicle, start, end, args, stats)
        except tollguru.RateLimited as e:
            stopped = f"stopped at vehicle {n}/{len(vehicles)}: {e}. Run again later to continue."
            break
        print(f"[{n}/{len(vehicles)}] {vehicle['_id']} ({vehicle['vehicle_type']}) | trips so far {stats['trips']} | "
              f"API calls {stats['calls']}, from cache {stats['cache_hits']}, errors {stats['errors']}, "
              f"joined for tickets {stats['joined']}, "
              f"waiting for budget {stats['pending']}")

    print(f"\nTrips: {stats['trips']}. API calls used: {stats['calls']}. "
          f"Calls saved by the cache: {stats['cache_hits']}. Errors: {stats['errors']} "
          f"(plus {stats['known_errors']} that failed before, not sent again). "
          f"Not sent (over --max-calls): {stats['pending']}. Trips joined so a ticket road isn't cut: {stats['joined']}.")
    if stopped:
        print(stopped)
    if not args.dry_run:
        db.pipeline_runs.insert_one({"started_at": started, "finished_at": datetime.now(timezone.utc),
                                     "args": vars(args), **stats, "stopped": stopped})
        if args.no_results:
            return
        write_results(db)
        print(f"Wrote trips.csv, tolls.csv and daily_summary.csv in {RESULTS_DIR}")


if __name__ == "__main__":
    main()
