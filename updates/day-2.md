# Day 2: 11 Dec 2026

- **Built:** the pipeline (`scripts/run_pipeline.py`): GPS lake → trips → one API request per trip → MongoDB `trips`, `tolls`, `api_responses`, `pipeline_runs` → `results/trips.csv` and `results/tolls.csv`. Storage explained in `docs/database.md`, the trip rule and retries in `docs/pipeline.md`.
- **Trip rule:** a trip ends at a 30-minute stop within 200 m, or 30 minutes of silence; under 1 km isn't a trip. Movement, not gaps, because parked trucks keep sending a point every 5 min.
- **Checked:** Truck 073 on 16 Oct splits into 2 trips that give exactly the whole day's 14 tolls, $77.23 tag and $103.36 max, the same as TollTally.
- **Real-world problems:** retries with backoff for network errors and 502/503/504; on 429 it waits as asked and stops cleanly if it persists; a re-run makes 0 new calls and saves nothing twice (checked: same files byte for byte).
- **Extra:** progress per vehicle, and every run records calls used vs calls saved by the cache.
- **Hard:** one trip got a new `500 "error while getting map matching response"`, though its data is clean; the same request worked on the next try, so the client now retries that error once.
- **Skipped:** running all the data. It's 11,259 trips, so 11,259 calls, and the team said to start with 1 vehicle, 1 day. I'm asking how many calls I may use.
- **Next (Day 3):** a 30-minute stop on a ticket road would cut the ticket in half ($0 + `missing_id_from_pair`), so I'll make the splitting toll-aware and add tests.
- **TollTally could be better:** it doesn't say how it defines a trip anywhere in the app; I had to work out the ±2-minute rule from the data.
