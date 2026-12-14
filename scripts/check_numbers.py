"""Check that the database, the API and the results files show the same numbers.

For a few date ranges, three numbers come from three places:
  - MongoDB: the queries in docs/api.md ("The numbers agree"), run here with pymongo
  - the API: GET /summary, which is what the dashboard's Overview shows
  - results/daily_summary.csv
It prints one row per range and number, and exits with an error if anything differs.

Usage:  python -m scripts.check_numbers [--api http://localhost:8080/api]
"""
import argparse
import csv
import sys

import requests
from pymongo import MongoClient

from pipeline.config import MONGO_DB, MONGO_URL, ROOT

RANGES = [("2026-09-03", "2026-12-03"), ("2026-10-01", "2026-10-31"), ("2026-10-16", "2026-10-16")]


def from_mongo(db, start: str, end: str) -> dict:
    day = {"date": {"$gte": start, "$lte": end}}
    # 1. total toll cost (tag): the sum of the trips' toll_cost
    cost = next(db.trips.aggregate([{"$match": day}, {"$group": {"_id": None, "c": {"$sum": "$toll_cost"}}}]), {"c": 0})
    # 2. tolls: the paid tolls (express lanes aren't counted)
    tolls = db.tolls.count_documents({**day, "express_lane": {"$ne": True}})
    # 3. trips
    trips = db.trips.count_documents(day)
    return {"total_cost": round(cost["c"], 2), "toll_count": tolls, "trips": trips}


def from_api(api: str, start: str, end: str) -> dict:
    s = requests.get(f"{api}/summary", params={"from": start, "to": end}, timeout=120).json()
    return {"total_cost": s["total_cost"], "toll_count": s["toll_count"], "trips": s["trips"]}


def from_csv(start: str, end: str) -> dict:
    with open(ROOT / "results" / "daily_summary.csv", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if start <= r["date"] <= end]
    return {"total_cost": round(sum(float(r["total_cost"]) for r in rows), 2),
            "toll_count": sum(int(r["toll_count"]) for r in rows), "trips": sum(int(r["trips"]) for r in rows)}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://localhost:8080/api")
    args = ap.parse_args()
    db = MongoClient(MONGO_URL)[MONGO_DB]
    bad = 0
    print(f"{'range':<25} {'number':<11} {'MongoDB':>11} {'API':>11} {'CSV':>11}")
    for start, end in RANGES:
        sources = [from_mongo(db, start, end), from_api(args.api, start, end), from_csv(start, end)]
        for name in ("total_cost", "toll_count", "trips"):
            values = [s[name] for s in sources]
            same = all(abs(v - values[0]) < 0.005 for v in values)
            bad += not same
            print(f"{start + ' to ' + end:<25} {name:<11} " + " ".join(f"{v:>11,}" for v in values) + ("" if same else "  <- differs"))
    print("All the same." if not bad else f"{bad} differ.")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
