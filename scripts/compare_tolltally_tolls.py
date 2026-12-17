"""Compare my tolls with TollTally's own toll list, toll by toll (docs/tolltally-tolls-2026-12-17.json).

No API calls. Prints the Markdown in results/tolltally_tolls_check.md; JUSTIFICATION.md explains it.

    python -m scripts.compare_tolltally_tolls
"""
import json
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

from pymongo import MongoClient

from scripts.compare_tolltally_dashboard import low

ROOT = Path(__file__).resolve().parent.parent
TT = json.loads((ROOT / "docs" / "tolltally-tolls-2026-12-17.json").read_text(encoding="utf-8"))
DASHBOARD = json.loads((ROOT / "docs" / "tolltally-dashboard-2026-12-14.json").read_text(encoding="utf-8"))
NAMES = json.loads((ROOT / "dashboard" / "unit-names.json").read_text(encoding="utf-8"))
MARKS = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
DAYS = [(date(2026, 9, 3) + timedelta(d)).isoformat()[5:] for d in range(91)]

# Why a truck's day still differs, after the tolls TollTally's table hides. I decided each one by looking at both lists.
REASONS = {
    "A. TollTally lists these tolls under Missing GPS": "088 10-13, 088 10-14, 050 09-16",
    "B. Only mine has a toll the truck had to pass": "088 10-09, 088 10-10, 073 11-06, 078 09-11, 012 10-07, 022 09-04, 063 09-08, 048 11-11, 076 10-23, 002 09-30, 079 10-15, 059 11-03, 077 10-23",
    "C. TollTally charges one crossing twice or three times": "005 10-21, 031 11-21",
    "D. Maine: one through price in mine, separate plaza prices in TollTally": "083 11-14, 029 11-22, 019 09-29, 041 12-01, 087 11-16, 045 09-12, 039 10-12",
    "E. Maine: my trip ends at a stop, so a through price is missed": "039 11-14, 087 11-09, 087 11-10",
    "F. Texas SH 130 before November: TollTally has the price of the day, I have the new one": "080 10-27, 064 09-04, 064 09-12, 064 09-18, 064 10-09, 057 10-01, 057 10-02, 044 09-11, 022 09-28",
    "G. The API gave me $0 in Florida": "037 09-16",
    "H. The API charged me 5 times at one plaza in 20 seconds": "039 10-13",
    "I. Illinois night price: the two clocks are seconds apart at 6:00 am": "076 11-24, 082 11-21, 008 10-16",
    "J. The same money, cut into other pieces or on the other side of midnight": "005 09-24, 012 10-13, 012 10-19, 012 10-27, 057 11-08, 057 11-09, 068 10-15, 084 12-01, 087 09-21",
}
WHY = {day.strip(): reason for reason, days in REASONS.items() for day in days.split(",")}


def my_tolls():
    """My normal tolls as {(truck, day): [[time, cents, name]]}, on the day the truck entered, as TollTally does."""
    days = defaultdict(list)
    for t in MongoClient()["tolltally"].tolls.find({"express_lane": {"$ne": True}}):
        when = t["entry_time"] or t["time"]
        days[NAMES[t["vehicle_id"]], when[5:10]].append([when[11:16], round(low(t) * 100), t["toll_name"]])
    return days


def only_in(tolls, others):
    """The tolls with no toll of the same price within 4 minutes in the other list."""
    minute = lambda t: int(t[0][:2]) * 60 + int(t[0][3:5])
    others, left = list(others), []
    for t in tolls:
        same = next((o for o in others if o[1] == t[1] and abs(minute(o) - minute(t)) <= 4), None)
        others.remove(same) if same else left.append(t)
    return left


def main():
    mine = my_tolls()
    hidden = Counter(map(tuple, TT["hidden_by_day_totals"]))
    found = defaultdict(list)
    for truck, day, *toll in TT["found_by_search"]:
        found[truck, day].append(toll)

    by_reason, rows = defaultdict(lambda: [0, 0]), []
    for truck, seen in TT["trucks"].items():
        for day, mark in zip(DAYS, seen["days"]):
            tolls = mine.get((truck, day), [])
            if mark == (MARKS[sum(t[1] + 7919 for t in tolls) % 62] if tolls else "."):
                continue
            theirs = TT["days"].get(f"{truck} {day}", []) + found[truck, day]
            extra = only_in(tolls, theirs)
            for t in list(extra):
                if hidden[truck, day, t[1]]:
                    hidden[truck, day, t[1]] -= 1
                    extra.remove(t)
            gone = only_in(theirs, tolls)
            if sum(t[1] for t in extra) or gone:
                reason = WHY.get(f"{truck[6:]} {day}", "K. Single small tolls only one side has, no pattern")
                gap = sum(t[1] for t in extra) - sum(t[1] for t in gone)
                by_reason[reason][0] += 1
                by_reason[reason][1] += gap
                rows.append((reason[0], truck, day, gap, gone, extra))

    table = sum(t["cents"] for t in TT["trucks"].values())
    n_table = sum(t["tolls"] for t in TT["trucks"].values())
    n_hidden = TT["counter"] - TT["listed"]
    express = sum(t[3] for t in TT["express"])
    missing = sum(t[2] for t in TT["missing_gps"])
    total = round(sum(d["cost"] for d in DASHBOARD["daily"].values()) * 100)
    normal = total - express - missing
    my_total = sum(t[1] for day in mine.values() for t in day)
    n_mine = sum(len(day) for day in mine.values())
    usd = lambda cents: f"${cents / 100:,.2f}"
    signed = lambda cents: f"{'−' if cents < 0 else '+'}${abs(cents) / 100:,.2f}"

    print("# My tolls against TollTally's toll list\n\nWritten by `python -m scripts.compare_tolltally_tolls`.\n")
    print("## What is in TollTally's dashboard total\n\n| Part | Tolls | Cost (Min) |\n|---|---|---|")
    print(f"| Normal tolls its Transactions table lists | {n_table:,} | {usd(table)} |")
    print(f"| Normal tolls the table never shows | {n_hidden} | {usd(normal - table)} |")
    print(f"| Express lanes | {len(TT['express'])} | {usd(express)} |")
    print(f"| Missing GPS | {len(TT['missing_gps'])} | {usd(missing)} |")
    print(f"| **Dashboard total** | **{n_table + n_hidden + len(TT['express']) + len(TT['missing_gps']):,}** | **{usd(total)}** |")
    print("\n## Normal tolls, like for like\n\n| | Tolls | Cost (Min) |\n|---|---|---|")
    print(f"| TollTally | {n_table + n_hidden:,} | {usd(normal)} |\n| Mine | {n_mine:,} | {usd(my_total)} |")
    print(f"| Difference | {n_mine - n_table - n_hidden:+} | {signed(my_total - normal)} ({(my_total - normal) / normal:+.2%}) |")
    print("\n## Why the normal tolls differ\n\n| Reason | Truck-days | Mine minus TollTally |\n|---|---|---|")
    for reason, (n, gap) in sorted(by_reason.items()):
        print(f"| {reason} | {n} | {signed(gap)} |")
    explained = sum(gap for _, gap in by_reason.values())
    print(f"| One hidden toll I could not name, and rounding | | {signed(my_total - normal - explained)} |")
    print(f"| **Total** | **{len(rows)}** | **{signed(my_total - normal)}** |")
    driven = sum(1 for truck, seen in TT["trucks"].items() for day, mark in zip(DAYS, seen["days"]) if mark != "." or mine.get((truck, day)))
    print(f"\n{driven - len(rows):,} of {driven:,} truck-days with tolls agree to the cent.")
    print("\n## Every truck-day that differs\n\nTimes are UTC.\n\n| | Truck | Day | Gap | Only TollTally | Only mine |\n|---|---|---|---|---|---|")
    text = lambda tolls: "; ".join(f"{t} {name.replace('|', '/')} {usd(c)}" for t, c, name in tolls)
    for letter, truck, day, gap, gone, extra in sorted(rows):
        print(f"| {letter} | {truck} | {day} | {signed(gap)} | {text(gone)} | {text(extra)} |")


if __name__ == "__main__":
    main()
