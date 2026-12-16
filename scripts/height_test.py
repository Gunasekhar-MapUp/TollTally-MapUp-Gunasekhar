"""Does the truck's height change the price? Send trips again with a height, and compare with the saved responses.

One API call per trip the first time, none after that (cached). At the end it applies what it learned to every
toll on the same roads: same plaza and truck type if tested, otherwise the road's usual ratio.

    python -m scripts.height_test
"""
from collections import defaultdict
from datetime import timedelta
from statistics import median

from pymongo import MongoClient

from pipeline import lake, tollguru
from pipeline.config import MONGO_DB, MONGO_URL
from pipeline.tolls import paid_tolls, parse_tolls

HEIGHT_FT = 13.5  # the usual height of a US highway truck and trailer; 7.5 is where the higher class starts
TRIPS = [
    "911519658998044_20261016T160001Z",  # 3 axles: Ohio, Indiana, Illinois
    "901286213253844_20261202T070349Z",  # 5 axles: Ohio, Pennsylvania
    "993823706155186_20261003T152548Z",  # 3 axles: Pennsylvania east-west, New Jersey
    "954881061108127_20260923T220234Z",  # 5 axles: the same
    "975230710420972_20261103T115708Z",  # 3 axles: Pennsylvania Northeast Extension
    "954881061108127_20260923T073003Z",  # 5 axles: the same
    "911519658998044_20261016T061623Z",  # 3 axles: New York
    "982740901075779_20261125T094838Z",  # 5 axles: New York, Massachusetts, Maine, New Hampshire
    "912185636015850_20260907T183058Z",  # 3 axles: Cuomo Bridge
    "920518519499038_20261108T181454Z",  # 3 axles: Pennsylvania's Gateway plaza
    "905418743926523_20261112T100735Z",  # 5 axles: West Virginia, North Carolina
]


def main() -> None:
    db, con = MongoClient(MONGO_URL, tz_aware=True)[MONGO_DB], lake.connect()
    by_plaza, by_road = {}, defaultdict(list)
    for trip_id in TRIPS:
        trip = db.trips.find_one({"_id": trip_id})
        vehicle, kind = trip["vehicle_id"], trip["vehicle_type"]
        csv = tollguru.to_csv(lake.read_points(con, vehicle, trip["start_time"], trip["end_time"] + timedelta(seconds=1)))
        assert tollguru.request_key(csv, tollguru.build_params(vehicle, kind)) == trip["request_key"], "not the saved trip's points"
        before, _ = tollguru.gps_tracks(csv, vehicle, kind)
        after, cached = tollguru.gps_tracks(csv, vehicle, kind, {"test": "height"}, height_ft=HEIGHT_FT)
        print(f"\n{trip_id} ({kind}){'' if cached else ', 1 call'}")
        for a, b in zip(paid_tolls(parse_tolls(before)), paid_tolls(parse_tolls(after)), strict=True):
            print(f"  {a['toll_name']:<60} {a['cost']:>7} -> {b['cost']:>7}")
            ratio = b["cost"] / a["cost"]
            by_plaza[kind, a["road"], a["toll_name"]] = ratio
            by_road[kind, a["road"]].append(ratio)

    print("\nWhole fleet, on the roads above where height changes the price:")
    rows, types = defaultdict(lambda: [0, 0.0, 0.0]), {v["_id"]: v["vehicle_type"] for v in db.vehicles.find()}
    for t in db.tolls.find({"express_lane": {"$ne": True}, "cost": {"$gt": 0}}):
        key = types[t["vehicle_id"]], t["road"]
        if key in by_road and max(by_road[key]) > 1.01:
            row = rows[key]
            row[0] += 1
            row[1] += t["cost"]
            row[2] += t["cost"] * by_plaza.get((*key, t["toll_name"]), median(by_road[key]))
    for (kind, road), (n, low, high) in sorted(rows.items(), key=lambda r: r[1][1] - r[1][2]):
        print(f"  {road:<30} {kind:<13} {n:>4} tolls  ${low:>9,.2f} -> ${high:>9,.2f}  +${high - low:,.2f}")
    print(f"  Total +${sum(r[2] - r[1] for r in rows.values()):,.2f}")


if __name__ == "__main__":
    main()
