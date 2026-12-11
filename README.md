# TollTally (mini)

I'm building a small version of MapUp's TollTally: fleet GPS → trips → TollGuru GPS Tracks API → tolls per vehicle, trip and day.

**Where I am: Day 2.** The pipeline splits GPS into trips, sends each trip to the API, and saves trips and tolls in MongoDB and `results/`. For Truck 073 on 16 Oct, my 2 trips give exactly the same 14 tolls, $77.23 tag and $103.36 max as TollTally (see `docs/pipeline.md`).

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

# 7. the pipeline: trips -> API -> MongoDB -> results/trips.csv, results/tolls.csv
#    (cached responses are in the repo, so this one needs no API key)
.venv/Scripts/python -m scripts.run_pipeline --vehicles 911519658998044 --from 2026-10-16 --to 2026-10-17
#    count trips for everything, with no API calls:
.venv/Scripts/python -m scripts.run_pipeline --vehicles all --from 2026-09-03 --to 2026-12-04 --dry-run
#    --max-calls N (default 20) caps the real API calls in one run
```

The script expects the raw data pack at `../gps-data-monthly-parquet`. If yours is somewhere else, change `RAW_DATA_DIR` in `.env`.

## Where things are

| Path | What it does |
|---|---|
| `scripts/load_data.py` | Turns the raw monthly Parquet into `data/lake/gps/vehicle_id=…/date=…/` (sorted, de-duplicated), and fills MongoDB `vehicles` and `vehicle_days` |
| `scripts/data_check.py` | Produces every number in `docs/data-check.md` |
| `scripts/first_api_call.py` | Sends one vehicle-day (or a time window of it) to the API |
| `scripts/run_pipeline.py` | The Day 2 pipeline: trips → API → MongoDB → `results/` |
| `pipeline/trips.py` | My trip rule: a trip ends at a 30-minute stop (within 200 m) or a 30-minute silence |
| `pipeline/tolls.py` | Turns an API response into clean toll rows (min = tag, max = highest of tag, cash, plate) |
| `pipeline/tollguru.py` | My API client. It caches every response in `data/api_responses/` by a hash of the request, and retries or slows down when the API has trouble |
| `results/` | `trips.csv` and `tolls.csv`, in the brief's format (UTC times) |
| `pipeline/lake.py` | Reads a vehicle's GPS points for a time range |
| `docs/` | My data check, first API call, TollTally notes, how I think TollTally works, my pipeline (`pipeline.md`) and database (`database.md`) |
| `updates/day-N.md` | My daily notes |

## How I store the data

I keep the GPS points in Parquet files (the "data lake"). MongoDB holds only metadata and results: `vehicles`, `vehicle_days`, `trips`, `tolls`, `api_responses` and `pipeline_runs` (see `docs/database.md`). The team asked for this split, and it keeps MongoDB small: 22M points would take about 2 GB in MongoDB, but only 0.47 GB as Parquet.
