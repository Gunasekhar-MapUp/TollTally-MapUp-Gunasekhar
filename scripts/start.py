"""What `docker compose up` runs in the pipeline container.

1. If MongoDB is empty, load my snapshot of the full run (data/snapshot/, see scripts/snapshot.py), so the
   dashboard shows the whole fleet without 11,600 API calls.
2. Load the GPS data into the lake, if it isn't there yet (about 1 minute; needs the raw data pack).
3. Run the pipeline on the 5 vehicle-days I checked against TollTally (docs/accuracy.md). Their API responses
   are in the repo, so this makes no API calls and needs no key. It writes results/ at the end.

To run more, set PIPELINE_ARGS (and put an API key in .env), for example the whole fleet:
  PIPELINE_ARGS="--vehicles all --from 2026-09-03 --to 2026-12-04 --max-calls 12000" docker compose up pipeline
"""
import os
import shlex
import subprocess
import sys

from pymongo import MongoClient

from pipeline.config import LAKE_DIR, MONGO_DB, MONGO_URL, RAW_DATA_DIR

CHECKED_DAYS = [  # vehicle, first day, day after the last
    ("911519658998044", "2026-10-16", "2026-10-17"),
    ("912185636015850", "2026-10-22", "2026-10-23"),
    ("912774373085976", "2026-11-09", "2026-11-10"),
    ("920518519499038", "2026-09-13", "2026-09-14"),
    ("901286213253844", "2026-12-02", "2026-12-03"),
]


def run(*args: str) -> None:
    print("$ python -m " + " ".join(args), flush=True)
    subprocess.run([sys.executable, "-m", *args], check=True)


def main() -> None:
    db = MongoClient(MONGO_URL)[MONGO_DB]
    # Tolls saved before they had a local time are out of date: the dashboard needs it.
    if db.trips.estimated_document_count() == 0 or db.tolls.find_one({"time_local": {"$exists": False}}):
        run("scripts.snapshot", "import")
    else:
        print("MongoDB already has trips: not loading the snapshot.", flush=True)

    if not LAKE_DIR.exists():
        if not any(RAW_DATA_DIR.glob("gps_*.parquet")):
            print(f"No raw GPS data in {RAW_DATA_DIR}, so the pipeline can't run. The dashboard still has the "
                  "snapshot. Set RAW_DATA_DIR in .env to the data pack's folder to run it.", flush=True)
            return
        run("scripts.load_data")
    else:
        print("GPS data already in the lake.", flush=True)

    if os.getenv("PIPELINE_ARGS"):
        run("scripts.run_pipeline", *shlex.split(os.environ["PIPELINE_ARGS"]))
        return
    for i, (vehicle, start, end) in enumerate(CHECKED_DAYS):
        last = i == len(CHECKED_DAYS) - 1
        run("scripts.run_pipeline", "--vehicles", vehicle, "--from", start, "--to", end, "--max-calls", "0",
            *([] if last else ["--no-results"]))


if __name__ == "__main__":
    main()
