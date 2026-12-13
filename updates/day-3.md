# Day 3: 13 Dec 2026

- **Saw the problem:** I sent 3 vehicle-days four ways (`docs/splitting.md`). 30-minute pieces cut every ticket road: Truck 073 dropped from $77.23 to $12.22. My Day 2 trips were right until a truck took a break on a ticket road. Two PA Turnpike trucks lost 67% and 89% of their day. No barrier toll was ever lost.
- **Built toll-aware splitting** (`pipeline/toll_aware.py`): when the API says a ticket was cut (`missing_id_from_pair`), I join the trip with the next one, and keep going until the ticket closes (up to 4 trips). A join is kept only if it helps. The result matches a whole-day request to the cent on all 3 days.
- **Checked against TollTally:** 5 vehicle-days, 28 tolls, all the same plazas and prices: $370.07 tag and $647.19 max on both sides (`docs/accuracy.md`).
- **Tests:** 13 in `tests/test_splitting.py`, using made-up tracks and a fake API (mid-ticket cut, two breaks on one ticket road, barrier-only, the same road twice, budget running out).
- **Also:** `results/daily_summary.csv`, and `scripts/compare_splits.py` to reproduce the comparison. Every response is cached, so reruns are free.
- **Hard:** a truck that breaks twice on one ticket road. The middle trip passes no plaza, so the API gives no warning for it. My first rule only joined pairs, and my own test caught it. The 9 Nov truck needed a 3-trip join.
- **Calls:** 85 today, inside the ~100 I'd planned. A cut ticket costs 3 to 4 extra calls to join.
- **Open question:** TollTally's "Min" is the lowest price; mine is tag, as the team said. They differ by 5 cents on 1 of 28 tolls. Which do they want?
- **Next (Day 4):** the serverless API and the dashboard.
