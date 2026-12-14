"""Compare my tolls with the numbers TollTally's dashboard showed (docs/tolltally-dashboard-2026-12-14.json).

No API calls. Prints Markdown tables for docs/dashboard-vs-tolltally.md.

    python -m scripts.compare_tolltally_dashboard
"""
import json
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path

from pymongo import MongoClient

ROOT = Path(__file__).resolve().parent.parent
TT = json.loads((ROOT / "docs" / "tolltally-dashboard-2026-12-14.json").read_text(encoding="utf-8"))
DST_ENDS = datetime(2026, 11, 1, 7)  # 2:00 CDT on 1 Nov 2026 is 07:00 UTC


def central_day(utc: str) -> str:
    """The US Central day of a UTC time: TollTally's filter uses the account's time zone."""
    t = datetime.strptime(utc, "%Y-%m-%dT%H:%M:%SZ")
    return (t - timedelta(hours=5 if t < DST_ENDS else 6)).strftime("%Y-%m-%d")


def low(t):
    """TollTally's Min: the lowest of tag, cash and plate."""
    prices = [p for p in (t.get("cost_tag"), t.get("cost_cash"), t.get("cost_plate")) if p is not None]
    return min(prices) if prices else 0


def shown(v):
    """How TollTally shows an amount: whole dollars from $10 up."""
    return round(v) if v >= 10 else round(v, 2)


def main():
    db = MongoClient()["tolltally"]
    tolls = list(db.tolls.find({"express_lane": {"$ne": True}}, {"vehicle_id": 1, "time": 1, "date": 1, "cost_tag": 1, "cost_cash": 1, "cost_plate": 1}))
    express = list(db.tolls.find({"express_lane": True}, {"vehicle_id": 1}))
    tt_days = TT["daily"]

    by = {"utc": defaultdict(lambda: [0, 0.0]), "central": defaultdict(lambda: [0, 0.0]), "trip": defaultdict(lambda: [0, 0.0])}
    for t in tolls:
        for key, day in (("utc", t["time"][:10]), ("central", central_day(t["time"])), ("trip", t["date"])):
            by[key][day][0] += 1
            by[key][day][1] += low(t)

    print("## Fleet, 3 Sep to 2 Dec\n")
    print("| | TollTally | Mine | Difference |\n|---|---|---|---|")
    tn = sum(d["tolls"] for d in tt_days.values())
    tc = sum(d["cost"] for d in tt_days.values())
    mc = sum(low(t) for t in tolls)
    print(f"| Tolls | {tn:,} | {len(tolls):,} | {len(tolls) - tn:+,} ({(len(tolls) - tn) / tn:+.1%}) |")
    print(f"| Cost (Min) | ${tc:,.2f} | ${mc:,.2f} | {mc - tc:+,.2f} ({(mc - tc) / tc:+.1%}) |")
    print(f"| Vehicles with tolls | {len(TT['vehicles'])} | {len({t['vehicle_id'] for t in tolls})} | |")
    units = sum(v["min"] for v in TT["vehicles"].values())
    print(f"\nTollTally's Units page adds up to ${units:,.0f} Min for the same dates; its dashboard chart to ${tc:,.2f} ({tc - units:+,.0f}). Mine against the Units page: {mc - units:+,.0f} ({(mc - units) / units:+.1%}).")

    print("\n## Which day a toll is on: TollTally's days against mine, three ways\n")
    print("| My tolls grouped by | Days with the same toll count | Sum of daily count gaps | Sum of daily cost gaps |\n|---|---|---|---|")
    for key, label in (("central", "US Central day of the toll"), ("utc", "UTC day of the toll"), ("trip", "UTC day the trip starts (my dashboard)")):
        same = sum(1 for d, v in tt_days.items() if by[key][d][0] == v["tolls"])
        gap_n = sum(abs(by[key][d][0] - v["tolls"]) for d, v in tt_days.items())
        gap_c = sum(abs(by[key][d][1] - v["cost"]) for d, v in tt_days.items())
        print(f"| {label} | {same} of {len(tt_days)} | {gap_n:,} | ${gap_c:,.2f} |")

    print("\n## By month (UTC day of the toll, which matches TollTally's chart best)\n")
    print("| Month | TollTally tolls | Mine | TollTally cost | Mine | Difference |\n|---|---|---|---|---|---|")
    for m, label in (("2026-09", "September (from 3 Sep)"), ("2026-10", "October"), ("2026-11", "November"), ("2026-12", "December (1–2 Dec)")):
        tn = sum(v["tolls"] for d, v in tt_days.items() if d.startswith(m))
        tc = sum(v["cost"] for d, v in tt_days.items() if d.startswith(m))
        mn = sum(v[0] for d, v in by["utc"].items() if d.startswith(m))
        mc = sum(v[1] for d, v in by["utc"].items() if d.startswith(m))
        print(f"| {label} | {tn:,} | {mn:,} | ${tc:,.2f} | ${mc:,.2f} | {(mc - tc) / tc:+.1%} |")

    print("\n## Days that differ most (UTC day of the toll)\n")
    higher = sum(1 for d, v in tt_days.items() if by["utc"][d][1] > v["cost"] + 0.005)
    lower = sum(1 for d, v in tt_days.items() if by["utc"][d][1] < v["cost"] - 0.005)
    print(f"Mine is higher on {higher} days and lower on {lower}.\n")
    print("| Day | TollTally tolls | Mine | TollTally cost | Mine | Difference |\n|---|---|---|---|---|---|")
    worst = sorted(tt_days, key=lambda d: -abs(by["utc"][d][1] - tt_days[d]["cost"]))[:8]
    for d in sorted(worst):
        mn, mc = by["utc"][d]
        print(f"| {d} | {tt_days[d]['tolls']} | {mn} | ${tt_days[d]['cost']:,.2f} | ${mc:,.2f} | {mc - tt_days[d]['cost']:+,.2f} |")

    mine = defaultdict(lambda: [0.0, 0.0])
    for t in tolls:
        mine[t["vehicle_id"]][0] += low(t)
        mine[t["vehicle_id"]][1] += t["cost_tag"] or 0
    n_express = defaultdict(int)
    for t in express:
        n_express[t["vehicle_id"]] += 1

    rows = []
    for vid, v in TT["vehicles"].items():
        m = shown(mine[vid][0])
        rows.append((v["name"], vid, v["min"], m, m - v["min"], v["express"], n_express[vid]))
    same = sum(1 for r in rows if abs(r[4]) <= 1)
    close = sum(1 for r in rows if abs(r[4]) <= 5)
    print(f"\n## Per vehicle, 3 Sep to 2 Dec: {same} of {len(rows)} within $1 and {close} within $5 (TollTally shows whole dollars)\n")
    print("| Vehicle | TollTally Min | Mine | Difference | TollTally express | My express tolls (not priced) |\n|---|---|---|---|---|---|")
    for r in sorted(rows, key=lambda r: -abs(r[4])):
        if abs(r[4]) > 5:
            print(f"| {r[0]} (`{r[1]}`) | ${r[2]:,.0f} | ${r[3]:,.0f} | {r[4]:+,.0f} | ${r[5]:,.2f} | {r[6]} |")
    print(f"\nTollTally express lanes, all vehicles: ${sum(v['express'] for v in TT['vehicles'].values()):,.2f}; my express tolls: {len(express)}")


if __name__ == "__main__":
    main()
