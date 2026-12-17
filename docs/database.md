# My database: what's stored where, and why

I split storage in two: **big raw data stays in files** (the "data lake"), and **MongoDB holds metadata and results** that the API and dashboard query.

| Data | Where | Why there |
|---|---|---|
| GPS points (21.9M) | Parquet files: `data/lake/gps/vehicle_id=…/date=…/` | 0.47 GB as Parquet vs about 2 GB in MongoDB. I only ever read one vehicle's time range, which the folder layout makes fast. Nothing queries single points |
| Raw API responses | JSON files: `data/api_responses/<request hash>.json` | They're the cache, so I never pay for the same call twice. The ones behind my docs (Truck 073 and the 5 vehicle-days I checked, 99 files) are committed, so a reviewer can run those **without an API key**. The full run's 11,600 responses (287 MB) aren't, to keep the repo small; `results/` has everything they produced |
| `vehicles`, `vehicle_days` | MongoDB | Small, and the dashboard needs them |
| `trips`, `tolls` | MongoDB | The results: what the API and dashboard read |
| `api_responses` | MongoDB | An index of the response files: which trip each one belongs to, and its warnings |
| `pipeline_runs` | MongoDB | One document per run: calls used, calls saved by the cache, errors |
| Snapshot | `data/snapshot/*.jsonl.gz` (15 MB, committed) | A copy of `vehicles`, `vehicle_days`, `trips`, `tolls` and `api_responses` from my full run, with routes simplified to about 10 m. `docker compose up` loads it into an empty MongoDB, so a reviewer sees the whole fleet without the 287 MB of responses or 11,600 API calls (`scripts/snapshot.py`) |

There's no `gps_points` collection, on purpose: the 21.9M points stay in the Parquet lake, where one vehicle-day reads in milliseconds, and MongoDB stays small.

## Collections

### `vehicles` (71), one per truck
```json
{ "_id": "911519658998044", "vehicle_type": "3AxlesTruck", "height": 0.0, "weight": 0.0, "length": 0.0,
  "gps": { "points": 350835, "days": 92, "km": 45836.3, "first_ts": "2026-09-03T00:00:12Z", "last_ts": "2026-12-03T00:00:00Z" } }
```

### `vehicle_days` (5,420), one per vehicle per UTC day with GPS
`_id` = `<vehicle_id>_<date>`. Points, first and last time, km driven and bounding box. Filled by `scripts/load_data.py`.

### `trips`, one per trip
```json
{ "_id": "911519658998044_20261016T160001Z", "vehicle_id": "911519658998044", "vehicle_type": "3AxlesTruck",
  "date": "2026-10-16", "start_time": "2026-10-16T16:00:01Z", "end_time": "2026-10-16T22:49:42Z",
  "points": 4297, "gps_km": 628.444, "starts_after_gap": false,
  "status": "ok", "request_key": "…", "distance_km": 628.567,
  "toll_count": 4, "toll_cost": 55.08, "toll_cost_max": 64.6, "currency": "USD", "warnings": [] }
```
- `_id` is the vehicle plus the trip's start time, so the same trip always gets the same id.
- `date` is the UTC day the trip **starts** (a trip is never cut at midnight).
- `toll_cost` = tag (min), `toll_cost_max` = highest of tag, cash and plate, both summed over the trip's tolls.
- `status`: `ok`, `api_error` (with `error`), or `pending` (not sent yet because the run hit `--max-calls`).
- `warnings`: the API's warning types, for example `missing_id_from_pair` when a ticket road has no exit.

### `tolls`, one per toll passed
```json
{ "_id": "911519658998044_20261016T160001Z_01", "trip_id": "911519658998044_20261016T160001Z", "vehicle_id": "911519658998044",
  "date": "2026-10-16", "seq": 1, "toll_name": "151 - N.Ridgeville-Cleveland -> 49 - Swanton", "road": "Ohio Tpke", "toll_type": "ticket",
  "entry_name": "151 - N.Ridgeville-Cleveland", "exit_name": "49 - Swanton",
  "entry_time": "2026-10-16T17:09:01Z", "entry_time_local": "2026-10-16T13:09:01-04:00",
  "time": "2026-10-16T18:38:19Z", "time_local": "2026-10-16T14:38:19-04:00",
  "cost": 15.5, "cost_max": 22.5, "cost_tag": 15.5, "cost_cash": 21.5, "cost_plate": 22.5,
  "currency": "USD", "state": "OH", "lat": 41.599, "lng": -83.873, "agency": "OTC" }
```
- `_id` is the trip id plus the toll's position in the trip.
- `toll_type` is `barrier` or `ticket`. For a ticket, `time` is when the truck got off, and `entry_time` when it got on. Both are UTC; `time_local` and `entry_time_local` are the same moments on the plaza's clock.
- `date` is the trip's day (when it starts), not the toll's, so filtering tolls by date gives the same tolls as filtering trips by date (Day 4: the API's `/tolls` and `/summary` agree). `express_lane: true` marks an optional express lane, which is listed but not counted.

### `api_responses`, one per response file
`_id` = the request hash (also the file name), `trip_id`, `vehicle_id`, `file`, `toll_count`, `warnings`, and `polyline`: the road driven, as the API returned it (Google encoded polyline). The trip map draws it. It's about 19 KB per trip (212 MB in all), small next to the full responses, and it saves the API from reading files.

### `pipeline_runs`, one per run
The arguments, start and end time, trips, `calls` (real API calls), `cache_hits` (calls the cache saved), `errors`, `pending`, and why the run stopped early, if it did.

## Running twice saves nothing twice

- **Trips:** the `_id` comes from the data, and I write with `replace_one(..., upsert=True)`, so a re-run overwrites the same document.
- **Tolls:** for each trip I delete its tolls and insert the new ones, so a trip never has tolls from an older run.
- **Rule changes:** if I change the trip rule, the trips in the run's range that no longer exist are deleted, with their tolls.
- **API:** the cache key is a hash of the CSV body and the query parameters, so the same trip never costs a second call.

Checked on 11 Dec: a third run of Truck 073 on 16 Oct made **0 API calls**, MongoDB still had **2 trips and 14 tolls**, and both results files were byte-for-byte the same.

## Indexes
- `trips`: `(vehicle_id, start_time)` for one vehicle's trips in a date range; `date` for daily totals.
- `tolls`: `trip_id` for a trip's tolls; `(vehicle_id, time)` for a vehicle's tolls in a range.
- `vehicle_days`: `(vehicle_id, date)` and `date`.
