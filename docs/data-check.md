# Data check

I got every number here from `python -m scripts.data_check`, which reads the raw monthly Parquet files.

## How big is it?

| | |
|---|---|
| GPS points | **21,905,118** |
| Vehicles | **71**: 39 × `3AxlesTruck` and 32 × `5AxlesTruck`. All 71 appear in both the GPS data and `vehicles.csv` |
| Calendar days | **92**: 2026-09-03 00:00 to 2026-12-03 00:43 UTC. The December file runs 43 minutes past 2 Dec |
| Vehicle-days (vehicle + UTC date with at least 1 point) | **5,420** |
| Active vehicles per month | Sep 71, Oct 66, Nov 63, Dec (1–2) 52 |
| Points per file | Sep 7.06M, Oct 7.85M, Nov 6.48M, Dec 0.51M |
| Where | Continental US only: lat 25.78 to 48.99, lon -123.39 to -67.78. So costs are in USD |
| Points per vehicle-day | p10 37, median 4,248, p90 8,410, max 13,157 |
| Distance per vehicle-day (straight lines between points) | p10 0 km, median 485 km, p90 1,125 km, max 1,832 km |

## How often does a vehicle send a point?

| Time between consecutive points (same vehicle) | Count |
|---|---|
| ≤ 15 s | 20,545,346 (94%) |
| 15–60 s | 375,884 |
| 1–5 min | 485,968 |
| 5–30 min | 482,495 |
| 30 min–2 h | 14,935 |
| > 2 h | 419 |

- **While driving** (implied speed > 5 km/h), a point arrives every **6 s** (p50 6 s, p90 6 s, p99 8 s).
- **While parked**, the device sends a heartbeat about every **5 minutes**. Of the 789,113 intervals between 290 and 310 s, **100%** are points where the truck didn't move (less than 100 m). So I read a 5-minute interval as "parked", not as data loss.
- **3 vehicles always report every ~5 minutes**, even while driving: `933684378535734` (17,797 points), `990460064481434` (869) and `963487750855433` (469). On a 5-minute track the API has to guess the road between points about 8 km apart, so I expect it to miss some tolls.

## Strange points

| Check | What I found |
|---|---|
| Empty values (latitude, longitude or timestamp) | 0 |
| Points at latitude 0 / longitude 0 | 0 |
| Latitude or longitude out of range | 0 |
| Exact duplicates (same vehicle, time and position) | 0 |
| Same vehicle and time, different position | 0 |
| Times out of order inside a file, per vehicle | 0 |
| Jumps faster than 150 km/h | **1,365**, across 58 vehicles. Median jump 181 m (in 4–5 s), p99 550 m, largest 29.9 km |
| Silent while driving (gap > 2 min and moved > 2 km) | **67**. Median gap 7.7 h, median distance 9.3 km; the p90 distance is about 535 km |
| Driving across UTC midnight (> 30 km/h between 23:55 and 00:05) | **2,195 vehicle-days** |

## What I decided to do

| Issue | My decision | Why |
|---|---|---|
| Duplicates, (0,0) points, out-of-range values, times out of order | My loader (`scripts/load_data.py`) removes or sorts them **anyway** | None are in this file, but a real ELD feed has them, and the cleanup costs nothing |
| Heartbeat every 5 min while parked | **I split trips on movement, not on time gaps.** A trip ends when the truck stays within a small radius for N minutes | With "gap > X min" the rule would almost never fire, because parked trucks keep sending points |
| Small jumps (about 200 m) | I keep them for now | The API snaps points to roads, so jitter of a few hundred metres shouldn't change the tolls. I'll check this on Day 3 |
| Big jumps (up to 30 km) | On Day 3, I'll drop any point that's far from **both** its neighbours (a spike) before sending to the API | A spike could make the API route over a toll road the truck never used |
| The 3 vehicles that report every 5 minutes | I process them, but mark them as **low-resolution** in the accuracy results | They're real fleet data, but I expect lower accuracy |
| Silent while driving | I treat a long silence (for example > 30 min) as the end of a trip, and record the gap on the trip | If I send a 500 km jump, the API has to guess a route, and guessed routes give guessed tolls |
| Days in UTC | I store everything in UTC and file the GPS by **UTC date**. I **don't** cut a trip at midnight: it belongs to the day it starts | UTC is one clock for trucks that cross US time zones. 2,195 vehicle-days have trucks driving at midnight UTC, so cutting there would split live trips (and ticket roads) |
| `height`, `weight` and `length` are all 0 | I send only `vehicle.type` to the API | 0 means "unknown". Sending zeros might be read as real dimensions |

## Where I keep the data

- **GPS points** stay in Parquet, in a small "data lake" split by vehicle and UTC day: `data/lake/gps/vehicle_id=<id>/date=<YYYY-MM-DD>/`. One vehicle-day reads in milliseconds. GPS stays in the lake; MongoDB holds metadata and results.
- **MongoDB** `vehicles` holds the 71 vehicles with their type and GPS coverage. `vehicle_days` holds 5,420 summaries (points, first and last time, km driven, bounding box), which I use to choose what to process.
- I can run `scripts/load_data.py` any number of times. When I ran it twice in a row, I got exactly 21,905,118 points in the lake, 71 vehicles and 5,420 vehicle-days both times.
