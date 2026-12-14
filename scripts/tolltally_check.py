"""Compare my results (MongoDB) with numbers read from TollTally's dashboard, and write results/tolltally_check.md.

TollTally's numbers below were read from tolltally.mapup.ai on 13 Dec 2026, with the date filter in UTC. This makes
no API calls: it only reads MongoDB.

Usage:  python -m scripts.tolltally_check
"""
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from pymongo import MongoClient

from pipeline.config import MONGO_DB, MONGO_URL, ROOT

OUT = ROOT / "results" / "tolltally_check.md"
MATCH_WINDOW = timedelta(minutes=10)

# Part A: 5 vehicle-days, toll by toll. (entry, exit, entry time, exit time, tag, min, max); times as TollTally shows them.
PART_A = {
    ("911519658998044", "2026-10-16", "Truck 073"): (14, 7, 77.23, 77.23, 103.36, [
        ("28 Fultonville", "34A Syracuse I-481", "05:03:44-04:00", "06:46:32-04:00", 6.86, 6.86, 12.01),
        (None, "34A Syracuse I-481", None, "06:47:47-04:00", 0.17, 0.17, 0.30),
        (None, "35 Syracuse E.", None, "06:51:21-04:00", 0.29, 0.29, 0.51),
        ("36 Syracuse I-81", "39 Syracuse W. I-690", "06:53:11-04:00", "06:58:07-04:00", 0.48, 0.48, 0.84),
        ("39 Syracuse W. I-690", "44 Canandaigua", "07:03:24-04:00", "07:46:36-04:00", 4.19, 4.19, 7.33),
        (None, "44 Canandaigua", None, "07:53:08-04:00", 0.28, 0.28, 0.49),
        (None, "45 Rochester E. I-490", None, "08:02:35-04:00", 0.83, 0.83, 1.46),
        (None, "46 Rochester I-390", None, "08:12:06-04:00", 1.17, 1.17, 2.05),
        ("47 Leroy I-490", "50 Buffalo I-290", "08:21:25-04:00", "08:57:51-04:00", 3.04, 3.04, 5.31),
        ("55 Lackawanna Toll", "61 Ripley", "09:12:59-04:00", "10:04:34-04:00", 4.84, 4.84, 8.46),
        ("151 N.Ridgeville-Cleveland", "49 Swanton", "13:09:20-04:00", "14:38:32-04:00", 15.50, 15.50, 22.50),
        (None, "4 Westgate", None, "15:16:27-04:00", 4.25, 4.25, 6.75),
        ("153 Eastpoint", "24 Portage", "15:24:30-04:00", "16:20:21-05:00", 30.58, 30.58, 30.60),
        (None, "41 163rd St Mainline", None, "17:37:41-05:00", 4.75, 4.75, 4.75),
    ]),
    ("912185636015850", "2026-10-22", "Truck 047"): (5, 3, 48.50, 48.45, 59.75, [
        ("180 Akron", "49 Swanton", "07:09:58-04:00", "08:59:02-04:00", 19.00, 19.00, 27.75),
        (None, "4 Westgate", None, "10:21:27-04:00", 4.25, 4.25, 6.75),
        ("153 Eastpoint", "72 South Bend West", "10:27:53-04:00", "11:44:56-04:00", 16.95, 16.90, 16.95),
        (None, "41 163rd St Mainline", None, "13:22:16-05:00", 4.75, 4.75, 4.75),
        (None, "38 U.S. 12-20, 95th St", None, "15:13:20-05:00", 3.55, 3.55, 3.55),
    ]),
    ("912774373085976", "2026-11-09", "Truck 068"): (3, 2, 90.08, 90.08, 180.16, [
        (None, "T 313", None, "03:40:31-05:00", 4.30, 4.30, 8.60),
        (None, "T 310", None, "03:43:17-05:00", 5.40, 5.40, 10.80),
        ("T 291", "75 New Stanton", "04:02:03-05:00", "11:32:50-05:00", 80.38, 80.38, 160.76),
    ]),
    ("920518519499038", "2026-09-13", "Truck 058"): (3, 2, 64.90, 64.90, 128.31, [
        (None, "239 Eastgate", None, "10:24:29-04:00", 5.25, 5.25, 8.25),
        (None, "2 Gateway", None, "10:27:23-04:00", 15.84, 15.84, 32.44),
        ("30 Warrendale", "226 Carlisle", "10:52:42-04:00", "14:26:26-04:00", 43.81, 43.81, 87.62),
    ]),
    ("901286213253844", "2026-12-02", "Truck 033"): (3, 2, 89.36, 89.36, 175.61, [
        (None, "239 Eastgate", None, "02:11:10-05:00", 8.00, 8.00, 12.25),
        (None, "2 Gateway", None, "02:14:27-05:00", 31.57, 31.57, 63.78),
        ("30 Warrendale", "161 Breezewood", "02:41:43-05:00", "04:45:05-05:00", 49.79, 49.79, 99.58),
    ]),
}

# Part B: October 2026 (UTC). Daily Min/Tag cost and transactions from the dashboard's charts.
OCT_FLEET = {"vehicles": 59, "txns": 3018, "min": 28608.42, "trips": "about 1.38K"}
OCT_DAILY = {
    "01": (621.78, 92), "02": (815.43, 80), "03": (387.03, 47), "04": (283.98, 40), "05": (708.30, 71),
    "06": (930.10, 103), "07": (765.21, 89), "08": (673.29, 70), "09": (1510.98, 211), "10": (688.92, 75),
    "11": (687.82, 83), "12": (672.20, 73), "13": (1018.46, 145), "14": (972.58, 82), "15": (1812.38, 121),
    "16": (1415.59, 149), "17": (1064.62, 71), "18": (414.86, 51), "19": (840.65, 110), "20": (774.22, 82),
    "21": (1334.07, 117), "22": (1208.07, 139), "23": (1074.88, 135), "24": (1452.72, 127), "25": (511.84, 71),
    "26": (499.88, 70), "27": (1117.09, 98), "28": (1098.26, 96), "29": (843.06, 116), "30": (1705.72, 135),
    "31": (704.43, 69),
}
# vehicle: (unit, trips, tolls, tag, min, max, express $)
OCT_VEHICLES = {
    "911519658998044": ("Truck 073", 11, 36, 210.03, 210.03, 242.16, 0),
    "912185636015850": ("Truck 047", 33, 71, 568.07, 568.02, 772.10, 0),
    "912774373085976": ("Truck 068", 37, 73, 1362.78, 1362.78, 2137.28, 12.89),
    "920518519499038": ("Truck 058", 2, 11, 102.73, 102.73, 141.06, 0),
    "901286213253844": ("Truck 033", 0, 0, 0, 0, 0, 0),
}
# Top units by Min/Tag in October, rounded to the dollar by TollTally: vehicle: (unit, min, max)
OCT_TOP = {
    "924478703646033": ("Truck 088", 2116, 2734), "954003362843750": ("Truck 042", 1464, 2168),
    "931400825880302": ("Truck 076", 1374, 1851), "912774373085976": ("Truck 068", 1363, 2137),
    "975230710420972": ("Truck 087", 1346, 2058),
}


SUMMARY = """## Short version

**The 5 vehicle-days match toll for toll.** All 28 TollTally rows match one of my tolls, at the same plaza and the same tag, Min and Max. TollTally's times are 1 s to 51 s later than mine, apart from Truck 073's Portage exit (+217 s; the truck stood at the plaza). Per vehicle-day the totals are equal to the cent, including Truck 047's Min of $48.45 (tag $48.50). Trip counts differ by design: TollTally's trips are runs of tolls, and mine are drives between stops.

**October is 1.6% lower in mine:** 2,965 tolls and $28,160.86 Min against TollTally's 3,018 and $28,608.42, with the same 59 vehicles. Days go both ways (from -$221 to +$148). What I can explain:

| Difference | Cause | How I know |
|---|---|---|
| Truck 068: 73 tolls in TollTally, 70 in mine; tag -$34.00, max -$46.00 | TollTally's **Missing GPS** tolls: it adds tolls where the GPS has a gap. Mine only has tolls the API finds in the GPS | The difference is exactly TollTally's 3 Missing GPS rows: $24.00 + $10.00 tag, $36.00 + $10.00 max, and the express-only $7.14 isn't counted. My 70 tolls match its 70 GPS transactions to the cent |
| Truck 068 express lanes: TollTally $12.89, mine 2 rows with no price | I keep express-lane tolls separate and don't count them (same as TollTally), but my parser doesn't save their price | The two saved responses price them at $2.73 and $3.02 tag (I-95 Express Toll Lanes, MD). $2.73 + $3.02 + TollTally's Missing GPS $7.14 = $12.89 |
| Truck 042 (`954003362843750`) about -$59 | Likely one of my 3 refused trips: 23 Oct, 452 km, `500 ROUTING_ERROR` | That trip has no tolls in mine. I retried it on 13 Dec and the API refused it again with the same error |
| Other days and trucks (Truck 076 is -$70) | Not known yet | I'd need TollTally's per-truck numbers (or its Missing GPS tab) for the days that differ most: 13 Oct (-$221), 21 Oct (-$156), 10 Oct (+$148), 22 Oct (+$148), 31 Oct (+$115). Days where mine is higher can't be Missing GPS |
| Daily totals by trip day vs toll time | The dashboard and `daily_summary.csv` put a trip's tolls on the day the trip starts; TollTally uses the toll's own time | In October, 13 tolls ($118 tag) are on a different day depending on the rule. This report uses toll time, like TollTally |

**The patterns you asked about are the same in mine**, because both come from the same API:
- **Swanton exit, then Westgate (Trucks 073, 047).** It's in mine on both days. Fleet-wide, 50 of my 57 Ohio Turnpike tickets that exit at Swanton are followed by a Westgate toll within 2 hours. In 45 of those 50, the GPS never drops below 76 km/h within 10 minutes of the "exit", so the truck didn't leave the turnpike. It looks like how the API models the turnpike's west end (a ticket to Swanton, then the Westgate barrier), not a real exit. Whether the two add up to the real fare, I can't check from my data: a question for the team.
- **Eastgate with no Ohio Turnpike entry (Trucks 058, 033).** It's in mine too, and the GPS explains it. Truck 058 was parked near Austintown, OH (41.13, -80.77) from 13:25 to 14:03 UTC, and Truck 033 near North Lima, OH (40.96, -80.66) from 06:15 to 07:03 UTC. Each then drove the few kilometres to the turnpike next to the Pennsylvania line, and paid only the Eastgate barrier. So no ticket is missing. Fleet-wide, 56 of my 91 Eastgate tolls have no Ohio ticket in the 4 hours before.
- **A 7.5-hour T 291 → New Stanton ticket (Truck 068, 9 Nov).** Mine is the same: in 09:01:59, out 16:31:59 UTC (TollTally +4 s and +51 s). The GPS shows three long stops on the turnpike: 108 min (40.19, -76.01), 21 min (40.21, -77.22) and 258 min (40.09, -77.86). My Day 2 rule cut the day into 3 trips there, and my toll-aware join puts them back together (`parts: 3`), which is why I get the one ticket and not three broken ones.

**What my code does (your point 4):**
- **Min ≠ Tag.** I save tag, cash and plate for every toll. My `toll_cost` is **tag**, as the team asked, and this check works out TollTally's Min (the lowest of the three) from the saved prices. It matches everywhere: $48.45 for Truck 047 on 22 Oct, and $568.02 for its October. The dashboard shows tag and max, not min.
- **Express lanes.** They're kept separate (`express_lane: true`) and never counted, like TollTally. But their price isn't saved (see above).
- **UTC days.** All times are UTC. A trip belongs to the UTC day it starts, and its tolls go with it. TollTally puts each toll on its own UTC day, so tolls near midnight can land on different days.

**Vehicle-days not run (your point 3):** none. Every vehicle-day from 3 Sep to 3 Dec has been through the pipeline. 6 trips were refused by the API. I retried them on 13 Dec (6 calls): 3 went through, all with no tolls, so no total changed. 3 are still refused with the same `500 ROUTING_ERROR`: 17 Sep (2 km), 23 Oct (Truck 042, 452 km) and 2 Dec (1.2 km).
"""


def utc(day: str, clock: str) -> datetime:
    return datetime.fromisoformat(f"{day}T{clock}").astimezone(timezone.utc)


def parse(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def low(t: dict) -> float:
    """TollTally's Min: the lowest of tag, cash and plate."""
    prices = [p for p in (t.get("cost_tag"), t.get("cost_cash"), t.get("cost_plate")) if p is not None]
    return min(prices) if prices else 0.0


def name(t: dict) -> str:
    return t["toll_name"] if t["toll_type"] == "barrier" else f"{t['entry_name']} → {t['exit_name']}"


def money(v: float) -> str:
    return f"${v:,.2f}"


def diff(mine: float, theirs: float) -> str:
    d = round(mine - theirs, 2)
    return "same" if abs(d) < 0.005 else f"{d:+,.2f}"


def sums(tolls: list[dict]) -> dict:
    paid = [t for t in tolls if not t.get("express_lane")]
    return {"n": len(paid), "tag": round(sum(t["cost_tag"] or 0 for t in paid), 2),
            "min": round(sum(low(t) for t in paid), 2), "max": round(sum(t["cost_max"] or 0 for t in paid), 2),
            "express": len(tolls) - len(paid)}


def main() -> None:
    db = MongoClient(MONGO_URL)[MONGO_DB]
    md, notes = [], []

    # ---- Part A: toll by toll ----
    md.append("## Part A: 5 vehicle-days, toll by toll\n")
    md.append("I match each TollTally row to my toll nearest in time (the exit time for a ticket), within 10 minutes. "
              "Time = TollTally minus mine.\n")
    day_rows = []
    for (vid, day, unit), (txns, tt_trips, tag, mn, mx, rows) in PART_A.items():
        mine = list(db.tolls.find({"vehicle_id": vid, "time": {"$regex": f"^{day}"}}).sort("time", 1))
        free = list(mine)
        md.append(f"### {unit} (`{vid}`), {day}\n")
        md.append("| TollTally | Mine | Time | Entry time | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) |")
        md.append("|---|---|---|---|---|---|---|")
        for entry, exit_, t_in, t_out, r_tag, r_min, r_max in rows:
            when = utc(day, t_out)
            best = min(free, key=lambda t: abs(parse(t["time"]) - when), default=None)
            if best is None or abs(parse(best["time"]) - when) > MATCH_WINDOW:
                md.append(f"| {entry + ' → ' if entry else ''}{exit_} | **missing in mine** | | | {r_tag} | {r_min} | {r_max} |")
                notes.append(f"{unit} {day}: {exit_} is missing in mine")
                continue
            free.remove(best)
            dt = int((when - parse(best["time"])).total_seconds())
            d_in = ""
            if t_in and best.get("entry_time"):
                d_in = f"{int((utc(day, t_in) - parse(best['entry_time'])).total_seconds()):+d} s"
            cell = lambda r, m: f"{r:.2f} / {m:.2f}" + ("" if abs(r - m) < 0.005 else " **≠**")
            md.append(f"| {entry + ' → ' if entry else ''}{exit_} | {name(best)} | {dt:+d} s | {d_in} | "
                      f"{cell(r_tag, best['cost_tag'] or 0)} | {cell(r_min, low(best))} | {cell(r_max, best['cost_max'] or 0)} |")
            for label, r, m in (("tag", r_tag, best["cost_tag"] or 0), ("min", r_min, low(best)), ("max", r_max, best["cost_max"] or 0)):
                if abs(r - m) >= 0.005:
                    notes.append(f"{unit} {day}: {exit_} {label} {r:.2f} in TollTally vs {m:.2f} in mine")
        for t in free:
            md.append(f"| **extra in mine** | {name(t)} | | | / {t['cost_tag']} | | |")
            notes.append(f"{unit} {day}: {name(t)} is extra in mine")
        md.append(f"\n{len(rows) - sum(1 for n in notes if n.startswith(f'{unit} {day}') and 'missing' in n)} of {len(rows)} "
                  f"TollTally rows matched; {len(free)} extra in mine.\n")
        by_trip = sums(list(db.tolls.find({"trip_id": {"$in": [t["_id"] for t in db.trips.find({"vehicle_id": vid, "date": day}, {"_id": 1})]}})))
        by_time = sums(mine)
        trips = db.trips.count_documents({"vehicle_id": vid, "date": day})
        day_rows.append((unit, vid, day, txns, tt_trips, tag, mn, mx, by_time, by_trip, trips))

    # ---- Part A totals ----
    head = ["## Per vehicle-day totals\n",
            "Mine are summed two ways: by the UTC day of each toll (TollTally's rule) and over my trips that start that "
            "day (my rule: `date`, as in `results/daily_summary.csv`). For these 5 days they're the same.\n",
            "| Vehicle-day | Tolls (TT / mine) | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) | Mine by trip day (tolls, tag) | Trips (TT / mine) |",
            "|---|---|---|---|---|---|---|"]
    for unit, vid, day, txns, tt_trips, tag, mn, mx, a, b, trips in day_rows:
        head.append(f"| {unit}, {day} | {txns} / {a['n']} | {money(tag)} / {money(a['tag'])} ({diff(a['tag'], tag)}) | "
                    f"{money(mn)} / {money(a['min'])} ({diff(a['min'], mn)}) | {money(mx)} / {money(a['max'])} ({diff(a['max'], mx)}) | "
                    f"{b['n']}, {money(b['tag'])} | {tt_trips} / {trips} |")
    tot = lambda k: round(sum(r[8][k] for r in day_rows), 2)
    head.append(f"| **Total** | {sum(r[3] for r in day_rows)} / {tot('n')} | {money(sum(r[5] for r in day_rows))} / {money(tot('tag'))} | "
                f"{money(sum(r[6] for r in day_rows))} / {money(tot('min'))} | {money(sum(r[7] for r in day_rows))} / {money(tot('max'))} | | |")
    md = head + [""] + md

    # ---- Part B: October ----
    oct_tolls = list(db.tolls.find({"time": {"$gte": "2026-10-01", "$lt": "2026-11-01"}}))
    oct_by_trip = list(db.tolls.find({"date": {"$gte": "2026-10-01", "$lte": "2026-10-31"}}))
    fleet, fleet_trip = sums(oct_tolls), sums(oct_by_trip)
    vehicles = len({t["vehicle_id"] for t in oct_tolls if not t.get("express_lane")})
    my_trips = db.trips.count_documents({"date": {"$gte": "2026-10-01", "$lte": "2026-10-31"}})
    tolled_trips = db.trips.count_documents({"date": {"$gte": "2026-10-01", "$lte": "2026-10-31"}, "toll_count": {"$gt": 0}})
    md += ["## Part B: October 2026 (UTC)\n",
           "| | TollTally | Mine, by toll time | Mine, by trip day (dashboard) |", "|---|---|---|---|",
           f"| Vehicles with tolls | {OCT_FLEET['vehicles']} | {vehicles} | |",
           f"| Tolls | {OCT_FLEET['txns']:,} | {fleet['n']:,} ({fleet['n'] - OCT_FLEET['txns']:+,}) | {fleet_trip['n']:,} |",
           f"| Min | {money(OCT_FLEET['min'])} | {money(fleet['min'])} ({diff(fleet['min'], OCT_FLEET['min'])}) | {money(fleet_trip['min'])} |",
           f"| Tag | | {money(fleet['tag'])} ({diff(fleet['tag'], OCT_FLEET['min'])} vs TT's Min/Tag) | {money(fleet_trip['tag'])} |",
           f"| Max | | {money(fleet['max'])} | {money(fleet_trip['max'])} |",
           f"| Trips | {OCT_FLEET['trips']} (runs of tolls) | | {my_trips:,} drives, {tolled_trips:,} with tolls |",
           f"| Express-lane rows (not counted) | | {fleet['express']} | |", ""]

    daily = defaultdict(list)
    for t in oct_tolls:
        daily[t["time"][8:10]].append(t)
    md += ["### October, day by day (by toll time, UTC)\n",
           "| Day | Min (TT / mine) | Diff | Tolls (TT / mine) | Diff |", "|---|---|---|---|---|"]
    for d, (r_min, r_n) in OCT_DAILY.items():
        s = sums(daily[d])
        md.append(f"| 10-{d} | {money(r_min)} / {money(s['min'])} | {diff(s['min'], r_min)} | {r_n} / {s['n']} | {s['n'] - r_n:+d} |")
    md.append("")

    per_vehicle = defaultdict(list)
    for t in oct_tolls:
        per_vehicle[t["vehicle_id"]].append(t)
    md += ["### October, per vehicle (by toll time)\n",
           "| Vehicle | Tolls (TT / mine) | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) | Express (TT $ / my rows) | Trips (TT / mine) |",
           "|---|---|---|---|---|---|---|"]
    for vid, (unit, r_trips, r_n, r_tag, r_min, r_max, r_exp) in OCT_VEHICLES.items():
        s = sums(per_vehicle[vid])
        trips = db.trips.count_documents({"vehicle_id": vid, "date": {"$gte": "2026-10-01", "$lte": "2026-10-31"}})
        md.append(f"| {unit} (`{vid}`) | {r_n} / {s['n']} | {money(r_tag)} / {money(s['tag'])} ({diff(s['tag'], r_tag)}) | "
                  f"{money(r_min)} / {money(s['min'])} ({diff(s['min'], r_min)}) | {money(r_max)} / {money(s['max'])} ({diff(s['max'], r_max)}) | "
                  f"{money(r_exp)} / {s['express']} | {r_trips} / {trips} |")
    md.append("")

    ranked = sorted(per_vehicle, key=lambda v: -sums(per_vehicle[v])["min"])
    md += ["### October, top 5 vehicles by Min\n",
           "| TollTally rank | Unit | TollTally (rounded) min / max | Mine min / max | My rank |", "|---|---|---|---|---|"]
    for i, (vid, (unit, r_min, r_max)) in enumerate(OCT_TOP.items(), 1):
        s = sums(per_vehicle[vid])
        md.append(f"| {i} | {unit} (`{vid}`) | ${r_min:,} / ${r_max:,} | {money(s['min'])} / {money(s['max'])} | {ranked.index(vid) + 1} |")
    md.append("")

    top = ["# My results vs TollTally\n",
           f"Written by `scripts/tolltally_check.py` on {datetime.now(timezone.utc):%d %b %Y} from MongoDB, with no API calls. "
           "TollTally's numbers were read from its dashboard with the date filter in UTC. Its totals of $10 or more are "
           "rounded to the dollar on screen, so I compare against exact sums of its rows.\n",
           "Mismatches found by the script (Part A, toll by toll):\n"]
    top += [f"- {n}" for n in notes] if notes else ["- None: every TollTally row matches one of my tolls, at the same tag, min and max."]
    OUT.write_text("\n".join(top + ["", SUMMARY, "# The details", ""] + md) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
