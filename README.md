# TollTally (mini)

This is a small version of MapUp's TollTally: fleet GPS → trips → TollGuru GPS Tracks API → tolls per vehicle, trip and day.

**What it does.** The pipeline splits GPS into trips, sends each trip to the API, joins trips that would cut a ticket road, and saves trips and tolls in MongoDB and `results/`. I've run it on all the data: 71 trucks, 11,072 trips, 7,151 tolls, $66,747.33 tag (`docs/pipeline.md`). With toll-aware joins my trips match a whole-day request to the cent (`docs/splitting.md`), and 5 vehicle-days match TollTally toll for toll (`docs/accuracy.md`). A Rust serverless API (AWS Lambda functions, run locally by cargo-lambda) serves the results to a TollTally-style dashboard (`docs/api.md`).

**What I'd improve in TollTally:** my top 5 ideas, with proof, are in `docs/tolltally-improvements.md`. The first one: when a truck's height is unknown, tolls in Ohio, Pennsylvania and New York are priced as if it were a low vehicle. For this fleet that's about $7,000 too little, 11% of the bill.

**Bonus:** what happens to a toll when the GPS goes silent is in `docs/bonus-gps-gaps.md`.

## Start everything (one command)

It needs Docker Desktop (or Docker with Compose v2.24+), and nothing else.

```bash
docker compose up --build
```

Then open **http://localhost:8080** (dashboard) or **http://localhost:9000/summary** (API). The first build takes about 5 minutes (compiling the Rust functions). After that, it starts in seconds.

What it starts:

| Service | What it does |
|---|---|
| `mongo` | MongoDB 7 |
| `pipeline` | If MongoDB is empty, it loads my snapshot of the full run (`data/snapshot/`, 15 MB), so the dashboard shows the whole fleet without 11,600 API calls. Then it runs the real pipeline on the 5 vehicle-days I checked against TollTally (GPS → trips → API → toll-aware joins → MongoDB → `results/`), using the responses in the repo: **no API key and no calls**. It stops when done |
| `api` | My 7 Lambda functions (Rust), run by `cargo lambda watch` on port 9000 |
| `dashboard` | nginx: the dashboard on port 8080, and `/api` in front of the functions |

- **Raw data.** The pipeline needs the raw data pack at `../gps-data-monthly-parquet` (or set `RAW_DATA_DIR` in `.env`). Without it, the dashboard and API still work from the snapshot.
- **The full run.** Put the API key in `.env`, then: `PIPELINE_ARGS="--vehicles all --from 2026-09-03 --to 2026-12-04 --max-calls 12000" docker compose up pipeline`.
- **After a change.** For the Rust code, run `docker compose up -d --build api` (2 to 3 minutes). For the dashboard (`dashboard/`), just reload the page.
- **Check that the numbers agree** in MongoDB, the API and `results/`: `python -m scripts.check_numbers` (see `docs/api.md`).
- **Rust tests:** `docker compose run --rm api cargo test --lib`

## Run the pipeline step by step (without Docker for the pipeline)

It needs Docker (for MongoDB) and Python 3.11+.

```bash
# 1. settings: copy and put the API key in .env (I never commit .env)
cp .env.example .env

# 2. MongoDB
docker compose up -d --wait mongo

# 3. Python environment
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt      # Windows
# .venv/bin/pip install -r requirements.txt        # macOS / Linux

# 4. load the data (safe to run again; about 1 minute)
.venv/Scripts/python -m scripts.load_data

# 5. re-run the data check behind docs/data-check.md
.venv/Scripts/python -m scripts.data_check

# 6. one API call for one vehicle-day (cached: a second run costs nothing)
.venv/Scripts/python -m scripts.first_api_call 911519658998044 2026-10-16

# 7. the pipeline: trips -> API -> toll-aware joins -> MongoDB -> results/ (trips, tolls, daily_summary)
#    (the responses for this vehicle-day are in the repo, so it needs no API key)
.venv/Scripts/python -m scripts.run_pipeline --vehicles 911519658998044 --from 2026-10-16 --to 2026-10-17
#    count trips for everything, with no API calls:
.venv/Scripts/python -m scripts.run_pipeline --vehicles all --from 2026-09-03 --to 2026-12-04 --dry-run
#    --max-calls N (default 20) caps the real API calls in one run
#    the whole fleet, several vehicles at a time (about 11,600 calls without the cache):
.venv/Scripts/python -m scripts.run_parallel --workers 5 --from 2026-09-03 --to 2026-12-04

# 8. send one vehicle-day 4 ways (whole day, trips, 30-min pieces, toll-aware) and compare (cached)
.venv/Scripts/python -m scripts.compare_splits --vehicle 912774373085976 --date 2026-11-09

# 9. tests for the splitting rules (made-up tracks, fake API, no calls, no database)
.venv/Scripts/python -m unittest discover tests

# 10. tests for the dashboard's date filter, search, sorting and Compare page (Node 20+, nothing to install)
node --test tests/dashboard.test.js
```

The script expects the raw data pack at `../gps-data-monthly-parquet`. If yours is somewhere else, change `RAW_DATA_DIR` in `.env`.

## Where things are

| Path | What it does |
|---|---|
| `scripts/load_data.py` | Turns the raw monthly Parquet into `data/lake/gps/vehicle_id=…/date=…/` (sorted, de-duplicated), and fills MongoDB `vehicles` and `vehicle_days` |
| `scripts/data_check.py` | Produces every number in `docs/data-check.md` |
| `scripts/first_api_call.py` | Sends one vehicle-day (or a time window of it) to the API |
| `scripts/run_pipeline.py` | The pipeline: trips → API → toll-aware joins → MongoDB → `results/` |
| `scripts/run_parallel.py` | Runs many vehicles at once (one `run_pipeline` process each), then writes `results/` once |
| `scripts/compare_splits.py` | Sends one vehicle-day four ways and prints the comparison in `docs/splitting.md` |
| `pipeline/trips.py` | My trip rule: a trip ends at a 30-minute stop (within 200 m) or a 30-minute silence |
| `pipeline/toll_aware.py` | Joins trips when a cut would split a ticket road (uses the API's `missing_id_from_pair` warning) |
| `pipeline/tolls.py` | Turns an API response into clean toll rows (min = tag, max = highest of tag, cash, plate) |
| `pipeline/tollguru.py` | My API client. It caches every response in `data/api_responses/` by a hash of the request, and retries or slows down when the API has trouble |
| `scripts/start.py` | What `docker compose up` runs in the pipeline container: snapshot (if MongoDB is empty), data load (if needed), pipeline |
| `scripts/snapshot.py` | Exports MongoDB to `data/snapshot/` and imports it again (routes simplified to about 10 m) |
| `scripts/compare_tolltally_dashboard.py` | Compares my tolls with what TollTally's dashboard showed on 14 Dec (`docs/tolltally-dashboard-2026-12-14.json`): fleet, month, day and vehicle. Writes `results/tolltally_dashboard_check.md` |
| `scripts/compare_tolltally_tolls.py` | Compares every toll with TollTally's own toll list (`docs/tolltally-tolls-2026-12-17.json`) and sorts the differences by reason. Writes `results/tolltally_tolls_check.md`, explained in `JUSTIFICATION.md` |
| `scripts/tolltally_check.py` | Compares my results with numbers read from TollTally, toll by toll and day by day, and writes `results/tolltally_check.md` |
| `scripts/check_ohio_prices.py` | Compares my Ohio Turnpike tolls with the Turnpike's own fares (`docs/ohio-turnpike-fares-2026-12-16.json`): vehicle class, and eastbound Eastgate tolls |
| `scripts/height_test.py` | Prices 11 trips with and without a truck height, and estimates the effect on the fleet |
| `scripts/gps_gaps.py`, `scripts/gps_outage.py` | The GPS gap tests in `docs/bonus-gps-gaps.md` |
| `scripts/check_numbers.py` | Checks that MongoDB, the API and `results/daily_summary.csv` give the same totals |
| `api/` | My serverless API: one Rust Lambda function per endpoint (`src/bin/`), shared code in `src/lib.rs`, routes in `Cargo.toml` (`docs/api.md`) |
| `dashboard/` | The web page, with no build step: `index.html` (sidebar, date picker), `app.js` (router, top bar), `pages/` (one file per page, and `shared.js` for what they share), `filters.js` (the chosen dates, sorting), `format.js` (numbers, miles, times), `ui.js` (API call, charts, tables, CSV export), `style.css`, `unit-names.json` (TollTally's names for 67 of the trucks), and `img/` (TollTally's logo and favicon, taken from its dashboard so the two look alike, plus a copy of the logo with light letters for the dark theme) |
| `gateway/nginx.conf` | Serves the dashboard and passes `/api/` to the Lambda emulator |
| `results/` | `trips.csv`, `tolls.csv` and `daily_summary.csv` (one row per vehicle per UTC day) |
| `tests/` | Tests for my trip rule, toll-aware joins and local toll times, and for the dashboard's filters and Compare page (`dashboard.test.js`) |
| `JUSTIFICATION.md` | Why my numbers differ from TollTally's, toll by toll, and which side is right |
| `pipeline/lake.py` | Reads a vehicle's GPS points for a time range |
| `docs/` | My data check, first API call, TollTally notes, how I think TollTally works, my pipeline (`pipeline.md`), database (`database.md`), where to cut a trip (`splitting.md`), the TollTally check (`accuracy.md`), my API (`api.md`) and my dashboard next to TollTally's (`dashboard-vs-tolltally.md`), and my 5 ideas for TollTally (`tolltally-improvements.md`) |
| `updates/day-N.md` | My daily notes |

## How I store the data

I keep the GPS points in Parquet files (the "data lake"). MongoDB holds only metadata and results: `vehicles`, `vehicle_days`, `trips`, `tolls`, `api_responses` and `pipeline_runs` (see `docs/database.md`). This split keeps MongoDB small: 22M points would take about 2 GB in MongoDB, but only 0.47 GB as Parquet.
