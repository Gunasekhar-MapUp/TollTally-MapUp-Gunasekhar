"""Run the pipeline for many vehicles in parallel, then write results/ once.

Each vehicle runs as its own `scripts.run_pipeline` process with --no-results, N at a time; when all
are done, one cache-only run (0 API calls) writes results/*.csv. Every response is cached, so stopping
and running again continues where it stopped, and never pays twice.

Usage:
  python -m scripts.run_parallel --workers 5 --from 2026-09-03 --to 2026-12-04
  python -m scripts.run_parallel --workers 5 --from 2026-09-03 --to 2026-12-04 --vehicles 911519658998044,912774373085976

I ran the full fleet (11,072 trips) this way on 13 Dec. Each worker sends one request at a time, so
--workers is the number of requests open at once. The API is shared, so I keep it modest.
"""
import argparse
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

from pymongo import MongoClient

from pipeline.config import MONGO_DB, MONGO_URL, ROOT


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=5)
    ap.add_argument("--from", dest="start", required=True)
    ap.add_argument("--to", dest="end", required=True)
    ap.add_argument("--vehicles", default="all")
    ap.add_argument("--max-calls", type=int, default=1500, help="per vehicle")
    args = ap.parse_args()

    if args.vehicles == "all":
        vids = [v["_id"] for v in MongoClient(MONGO_URL)[MONGO_DB].vehicles.find({}, {"_id": 1}).sort("_id", 1)]
    else:
        vids = args.vehicles.split(",")
    base = [sys.executable, "-m", "scripts.run_pipeline", "--from", args.start, "--to", args.end]

    def run(vid):
        p = subprocess.run(base + ["--vehicles", vid, "--max-calls", str(args.max_calls), "--no-results"],
                           cwd=ROOT, capture_output=True, text=True)
        summary = next((line for line in p.stdout.splitlines() if line.startswith("Trips:")), None)
        print(f"{vid}: {summary or 'FAILED ' + (p.stdout + p.stderr)[-500:]}", flush=True)
        return summary is not None and "stopped at" not in p.stdout

    with ThreadPoolExecutor(args.workers) as pool:
        ok = list(pool.map(run, vids))
    print(f"\n{sum(ok)}/{len(vids)} vehicles finished. Writing results (cache only, 0 calls)...", flush=True)
    subprocess.run(base + ["--vehicles", args.vehicles, "--max-calls", "0"], cwd=ROOT)


if __name__ == "__main__":
    main()
