"""Compare every Ohio Turnpike toll with the Turnpike's own fare calculator (docs/ohio-turnpike-fares-2026-12-16.json).

No API calls. Two checks, for docs/tolltally-improvements.md:
  1. vehicle class: which official class does each price match?
  2. direction: which Eastgate tolls were eastbound, where the Turnpike charges nothing?

    python -m scripts.check_ohio_prices
"""
import json
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

from pymongo import MongoClient

from pipeline import lake
from pipeline.config import MONGO_DB, MONGO_URL

FARES = json.loads((Path(__file__).resolve().parent.parent / "docs" / "ohio-turnpike-fares-2026-12-16.json").read_text(encoding="utf-8"))["fares"]


def heads_east(con, toll) -> bool:
    """From the truck's GPS, 8 minutes either side of the toll."""
    at = datetime.strptime(toll["time"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    points = lake.read_points(con, toll["vehicle_id"], at - timedelta(minutes=8), at + timedelta(minutes=8))
    return points[-1][2] > points[0][2]


def main() -> None:
    db = MongoClient(MONGO_URL)[MONGO_DB]
    con = lake.connect()
    types = {v["_id"]: v["vehicle_type"] for v in db.vehicles.find()}
    tolls = list(db.tolls.find({"agency": "OTC"}))

    east = [t for t in tolls if t["toll_name"] == "239 - Eastgate" and heads_east(con, t)]
    skip = {t["_id"] for t in east}

    match, lower, higher, prices = Counter(), 0.0, 0.0, set()
    for t in tolls:
        plazas = "-".join(re.findall(r"(?:^|-> )(\d+) - ", t["toll_name"]))
        low, high = FARES[types[t["vehicle_id"]]][plazas]
        prices.add((types[t["vehicle_id"]], plazas))
        match["lower class" if t["cost_tag"] == low else "higher class" if t["cost_tag"] == high else "neither"] += 1
        if t["_id"] not in skip:
            lower, higher = lower + t["cost_tag"], higher + high

    print(f"Ohio Turnpike tolls: {len(tolls)}, ${sum(t['cost_tag'] for t in tolls):,.2f} tag, {len(prices)} different prices")
    print(f"Price matches the official fare of: {dict(match)}")
    print(f"Without eastbound Eastgate: ${lower:,.2f} as priced, ${higher:,.2f} at the higher class "
          f"(+${higher - lower:,.2f}, +{(higher - lower) / lower:.1%})")
    print(f"Eastgate tolls: {sum(t['toll_name'] == '239 - Eastgate' for t in tolls)}, eastbound {len(east)} on "
          f"{len({t['vehicle_id'] for t in east})} trucks: ${sum(t['cost_tag'] for t in east):,.2f} tag, "
          f"${sum(t['cost_max'] for t in east):,.2f} max. Official fare eastbound: $0.00")


if __name__ == "__main__":
    main()
