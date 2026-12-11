# TollTally (mini)

I'm building a small version of MapUp's TollTally: fleet GPS → trips → TollGuru GPS Tracks API → tolls per vehicle, trip and day.

**Where I am: Day 1.** I've loaded and checked the data. My first full vehicle-day API call matches TollTally exactly: 14 tolls, $77.23 tag, $103.36 max (see `docs/first-api-call.md`).

## How to run it

You need Docker and Python 3.11+.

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
.venv/Scripts/python -m scripts.first_api_call 911519658998044 2026-10-16 15:58:00 22:46:00
```

The script expects the raw data pack at `../gps-data-monthly-parquet`. If yours is somewhere else, change `RAW_DATA_DIR` in `.env`.

## Where things are

| Path | What it does |
|---|---|
| `scripts/load_data.py` | Turns the raw monthly Parquet into `data/lake/gps/vehicle_id=…/date=…/` (sorted, de-duplicated), and fills MongoDB `vehicles` and `vehicle_days` |
| `scripts/data_check.py` | Produces every number in `docs/data-check.md` |
| `scripts/first_api_call.py` | Sends one vehicle-day (or a time window of it) to the API |
| `pipeline/tollguru.py` | My API client. It caches every response in `data/api_responses/` by a hash of the request |
| `pipeline/lake.py` | Reads a vehicle's GPS points for a time range |
| `docs/` | My data check, first API call, TollTally notes, and how I think TollTally works (`docs/tolltally-how-it-works.md`) |
| `updates/day-N.md` | My daily notes |

## How I store the data

I keep the GPS points in Parquet files (the "data lake"). MongoDB holds only metadata and results: `vehicles`, `vehicle_days`, and later `trips`, `tolls` and `api_responses`. The team asked for this split, and it keeps MongoDB small: 22M points would take about 2 GB in MongoDB, but only 0.47 GB as Parquet.
