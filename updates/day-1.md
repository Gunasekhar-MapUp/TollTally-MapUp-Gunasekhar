# Day 1: 11 Dec 2026

**What I built**
- I set up the repo, `docker-compose.yml` (MongoDB 7) and a `.env` that I never commit.
- I wrote `scripts/load_data.py`. It turns the raw monthly Parquet into a lake split by vehicle and UTC day (21,905,118 points, 5,420 vehicle-days), and loads `vehicles` and `vehicle_days` into MongoDB. I ran it twice in a row and got the same counts both times.
- I wrote `docs/data-check.md`, and `scripts/data_check.py` reproduces every number in it. The data is clean: no duplicates, no 0/0 points, nothing out of order. A device sends a point every 6 s while driving and every 5 min while parked, so I'll split trips on **movement**, not on time gaps.
- I wrote an API client that caches every response, so I never pay for the same request twice.

**What was hard, or what I skipped**
- I spent about 20 minutes in TollTally, not the full hour, and I don't have screenshots yet. My notes and the Truck 073 reference result are in `docs/tolltally-notes.md`.
- **My first API call works, and matches TollTally exactly.** Truck 073 on 16 Oct (10,321 points, one request): **14 tolls, $77.23 tag, $103.36 max**, the same as TollTally. Before that, the endpoint returned `500 ROUTING_ERROR "nil"` for every multi-point track, including MapUp's own test file. I narrowed it down with 10 calls, shared the failing CSVs, and MapUp fixed it on their side. A window that cuts the Ohio Turnpike after its entry gets $0 and a `missing_id_from_pair` warning, so my trip splitter must never cut a ticket road. Details in `docs/first-api-call.md`.
- I caught a bug in my first loader: a re-run added duplicate files (22.13M rows instead of 21.91M). It now overwrites the lake instead.
- My laptop has only about 1.5 GB of free RAM, so my data check uses an on-disk DuckDB file that can spill to disk.

**What I think TollTally could do better**
- **The Ohio Turnpike may be charging a split ticket.** Truck 073 on 16 Oct is shown exiting at Swanton ($15.50), then paying Westgate ($4.25) 38 min later. The GPS shows it drove past Swanton at 115 km/h and never left the road. I'll ask the team (`docs/tolltally-notes.md`).
- Totals of $10 or more are rounded to whole dollars but shown as ".00" ($77.00 instead of $77.23). The headline "$1K" sits next to a chart that says $1,415.59.
- A one-day filter shows two days on the charts. The tile says 147 tolls; the chart says 149.
- The time-zone label says "US Central (UTC-06:00)" in October, when Chicago is UTC-5.
- "Total Tolls" is a count, but "Total Tolls from GPS" is dollars. "Vehicles" shows 67, but Settings lists 92.
- The API doc says `mapProvider` is optional, but the API rejects requests without it. A wrong doc costs every integrator a failed call.
- `ROUTING_ERROR` with `"value":"nil"` tells the caller nothing. The public docs promise messages like "No route exist". A real message, or a request ID in the body, would have saved me most of today's debugging.
- The `-intermediate` endpoint **doesn't validate the API key**: no key, a made-up key and my real key all get the same 200 OK, with no user attached. I'm reporting this privately.
