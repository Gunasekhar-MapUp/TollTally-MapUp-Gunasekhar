# TollTally (mini)

I'm building a small version of MapUp's TollTally: fleet GPS → trips → TollGuru GPS Tracks API → tolls per vehicle, trip and day.

**Where I am: Day 3, plus the full run.** The pipeline splits GPS into trips, sends each trip to the API, joins trips that would cut a ticket road, and saves trips and tolls in MongoDB and `results/`. I've run it on all the data: 71 trucks, 11,072 trips, 7,151 tolls, $66,747.33 tag (`docs/pipeline.md`). Cutting in the wrong place loses ticket tolls: 30-minute pieces lose 84% of Truck 073's cost on 16 Oct, and a break on the PA Turnpike loses up to 89% of a day. With toll-aware joins my trips match a whole-day request to the cent (`docs/splitting.md`). I compared 5 vehicle-days with TollTally in `docs/accuracy.md`.

## How to run it

It needs Docker and Python 3.11+.

```bash
# 1. settings: copy and put the API key in .env (I never commit .env)
cp .env.example .env

# 2. MongoDB
docker compose up -d --wait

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
| `results/` | `trips.csv`, `tolls.csv` and `daily_summary.csv` (one row per vehicle per UTC day), in the brief's format |
| `tests/` | Tests for my trip rule and toll-aware joins |
| `pipeline/lake.py` | Reads a vehicle's GPS points for a time range |
| `docs/` | My data check, first API call, TollTally notes, how I think TollTally works, my pipeline (`pipeline.md`), database (`database.md`), where to cut a trip (`splitting.md`) and the TollTally check (`accuracy.md`) |
| `updates/day-N.md` | My daily notes |

## How I store the data

I keep the GPS points in Parquet files (the "data lake"). MongoDB holds only metadata and results: `vehicles`, `vehicle_days`, `trips`, `tolls`, `api_responses` and `pipeline_runs` (see `docs/database.md`). The team asked for this split, and it keeps MongoDB small: 22M points would take about 2 GB in MongoDB, but only 0.47 GB as Parquet.
