# My API

The dashboard gets every number from this API. Each endpoint is its own **AWS Lambda function written in Rust** (`api/src/bin/`), and they share a small library (`api/src/lib.rs`). Locally, **cargo-lambda's emulator** (`cargo lambda watch`) runs them, like AWS Lambda would.

```
browser ──> nginx :8080 ──/api/*──> cargo-lambda emulator :9000 ──> one function per route ──> MongoDB
            (dashboard)              (routes in api/Cargo.toml)       summary, vehicles, …
```

- **Routes.** Which path goes to which function is in `api/Cargo.toml` (`[package.metadata.lambda.watch.router]`), the job API Gateway does on AWS. nginx serves the dashboard and passes `/api/...` to the emulator.
- **One connection per function.** A function connects to MongoDB once, when it starts, and reuses the connection for every request, as on AWS. Its first call takes 2 to 6 s (a cold start), and the calls after that take 0.15 to 0.8 s.
- **Start it:** `docker compose up --build` (see `README.md`). The API is at `http://localhost:9000`, and also at `http://localhost:8080/api` behind the dashboard.

## Endpoints

| Endpoint | Function | What it returns |
|---|---|---|
| `GET /summary?from=&to=` | `summary` | Total toll cost, tolls, trips, and cost per vehicle |
| `GET /vehicles?from=&to=` | `vehicles` | Each vehicle with its trips, tolls and cost (all 71, even one with no trips) |
| `GET /vehicles/{id}/trips?from=&to=` | `vehicle_trips` | That vehicle's trips, in time order |
| `GET /trips/{id}` | `trip` | One trip: the road driven, every toll on it, and the costs |
| `GET /tolls?vehicle=&from=&to=&page=&page_size=` | `tolls` | The tolls passed, in time order, a page at a time |
| `GET /trips?vehicle=&from=&to=&tolled=&sort=&order=&page=&page_size=` | `trips` | Not in the brief: every vehicle's trips, sorted and filtered, for the dashboard's Trips page |
| `GET /insights?from=&to=` | `insights` | Not in the brief: the most expensive roads, tolls by hour of day, and cost per day |

## Rules every endpoint follows

- **Dates.** `from` and `to` are UTC days (`2026-10-16`), and both are included. Leave them out for all the data. A trip, and every toll on it, belongs to **the day the trip starts**, which is the same rule `results/daily_summary.csv` uses. So a trip that crosses midnight counts once, on its first day.
- **Money.** `cost` / `toll_cost` is the **tag** price, as the team asked (`ASSUMPTIONS.md` #4). `cost_max` / `toll_cost_max` is the highest of tag, cash and plate. Totals are rounded to the cent. `currencies` lists the currencies the money is in: only USD in this data. The one Canadian trip has no tolls.
- **Express lanes** (optional lanes, `express_lane: true`) appear on their trip, but are never counted in a cost or a toll count (`ASSUMPTIONS.md` #11). `/tolls` leaves them out, so its `total` and `total_cost` match `/summary` for the same dates.
- **Times** are UTC, in ISO 8601 (`2026-10-16T18:38:19Z`). The one exception is the hour in `/insights`, which is the truck's local time.
- **Pages.** `page` starts at 1. `page_size` defaults to 100, and the most is 1,000.
- **Errors** are JSON with a status code:
  - 400 for a bad parameter: `GET /summary?from=16-10-2026` gives `{"error":"from must be a date like 2026-10-16"}`
  - 404 for an unknown id: `GET /trips/nope` gives `{"error":"no trip nope"}`
  - 500 for a database error, which also goes to the function's log

## Examples

The examples are real answers, with long lists cut to one or two items.

### `GET /summary?from=2026-10-16&to=2026-10-16`
```json
{
  "from": "2026-10-16", "to": "2026-10-16",
  "trips": 139, "trips_not_priced": 0, "toll_count": 151, "currencies": ["USD"],
  "total_cost": 1423.28, "total_cost_max": 1772.28, "distance_km": 35720.5, "vehicles": 44,
  "by_vehicle": [
    { "vehicle_id": "924478703646033", "trips": 2, "toll_count": 7, "cost": 192.54, "cost_max": 265.33 },
    { "vehicle_id": "931400825880302", "trips": 4, "toll_count": 13, "cost": 192.05, "cost_max": 207.8 }
  ]
}
```
`vehicles` counts the vehicles with a trip in the range. `trips_not_priced` counts the trips the API couldn't price (3 in all the data). `by_vehicle` is sorted by cost, highest first.

### `GET /vehicles?from=2026-10-01&to=2026-10-31`
```json
{
  "from": "2026-10-01", "to": "2026-10-31", "count": 71,
  "vehicles": [
    { "vehicle_id": "924478703646033", "vehicle_type": "5AxlesTruck", "trips": 92, "toll_count": 112,
      "cost": 2139.93, "cost_max": 2776.81, "distance_km": 25427.7 }
  ]
}
```

### `GET /vehicles/911519658998044/trips?from=2026-10-16&to=2026-10-16`
```json
{
  "vehicle_id": "911519658998044", "from": "2026-10-16", "to": "2026-10-16", "count": 2,
  "trips": [
    { "trip_id": "911519658998044_20261016T061623Z", "vehicle_id": "911519658998044", "date": "2026-10-16",
      "start_time": "2026-10-16T06:16:23Z", "end_time": "2026-10-16T15:23:07Z", "distance_km": 807.386, "gps_km": 806.482,
      "toll_count": 10, "toll_cost": 22.15, "toll_cost_max": 38.76, "currency": "USD", "status": "ok", "parts": 1 },
    { "trip_id": "911519658998044_20261016T160001Z", "…": "…", "toll_count": 4, "toll_cost": 55.08 }
  ]
}
```
`parts` is how many of my Day 2 trips were joined into this one, so that a ticket road isn't cut (`docs/splitting.md`). An unknown vehicle gives 404.

### `GET /trips/911519658998044_20261016T160001Z`
```json
{
  "trip_id": "911519658998044_20261016T160001Z", "vehicle_id": "911519658998044", "vehicle_type": "3AxlesTruck",
  "date": "2026-10-16", "start_time": "2026-10-16T16:00:01Z", "end_time": "2026-10-16T22:49:42Z",
  "distance_km": 628.567, "gps_km": 628.444, "points": 4297, "parts": 1, "status": "ok",
  "toll_count": 4, "toll_cost": 55.08, "toll_cost_max": 64.6, "currency": "USD",
  "express_lane_count": 0, "open_tickets": [], "warnings": [], "starts_after_gap": false,
  "tolls": [
    { "toll_id": "911519658998044_20261016T160001Z_01", "seq": 1,
      "toll_name": "151 - N.Ridgeville-Cleveland -> 49 - Swanton", "road": "Ohio Tpke", "toll_type": "ticket",
      "entry_name": "151 - N.Ridgeville-Cleveland", "exit_name": "49 - Swanton",
      "entry_time": "2026-10-16T17:09:01Z", "time": "2026-10-16T18:38:19Z",
      "cost": 15.5, "cost_max": 22.5, "cost_tag": 15.5, "cost_cash": 21.5, "cost_plate": 22.5, "currency": "USD",
      "state": "OH", "agency": "OTC", "lat": 41.5990466, "lng": -83.8731326, "express_lane": false }
  ],
  "route": { "polyline": "at`~FdbolNBBFHFHHHv@j@????LHt@h@l@`@PP??…", "format": "Google encoded polyline, precision 5 (lat, lng)" }
}
```
- **The road driven** is the route the API matched the GPS to, as an encoded polyline. The dashboard decodes it to draw the map (`decodePolyline` in `dashboard/app.js`).
- **For a ticket toll,** `time` is when the truck got off and `entry_time` when it got on. `lat` and `lng` are the toll's location, which is the exit for a ticket.
- **`open_tickets`** lists the ticket roads the API still saw as cut (`missing_id_from_pair`), and is empty when nothing is cut.

### `GET /tolls?vehicle=911519658998044&from=2026-10-16&to=2026-10-16&page_size=1`
```json
{
  "total": 14, "total_cost": 77.23, "page": 1, "page_size": 1,
  "tolls": [
    { "toll_id": "911519658998044_20261016T061623Z_01", "trip_id": "911519658998044_20261016T061623Z",
      "vehicle_id": "911519658998044", "date": "2026-10-16", "seq": 1,
      "toll_name": "28 - Fultonville -> 34A - Syracuse I-481", "road": "New York State Thruway", "toll_type": "ticket",
      "entry_name": "28 - Fultonville", "exit_name": "34A - Syracuse I-481",
      "entry_time": "2026-10-16T09:03:22Z", "time": "2026-10-16T10:46:17Z",
      "cost": 6.86, "cost_max": 12.01, "cost_tag": 6.86, "cost_cash": null, "cost_plate": 12.01, "currency": "USD",
      "state": "NY", "agency": "NYSTA", "lat": 43.09462, "lng": -76.033974, "express_lane": false }
  ]
}
```
`total` and `total_cost` cover every page. These are Truck 073's 14 tolls and $77.23 on 16 Oct, the same as TollTally (`docs/accuracy.md`). `cost_cash: null` means the road has no cash price.

### `GET /trips?from=2026-10-16&to=2026-10-16&sort=toll_cost&order=desc&page_size=1`
```json
{
  "total": 139, "page": 1, "page_size": 1, "sort": "toll_cost", "order": "desc",
  "trips": [ { "trip_id": "931400825880302_20261016T113101Z", "vehicle_id": "931400825880302", "toll_count": 7, "toll_cost": 133.45, "…": "…" } ]
}
```
- `sort` is one of `start_time` (the default), `vehicle_id`, `distance_km`, `toll_count`, `toll_cost` or `toll_cost_max`.
- `order` is `desc` (the default) or `asc`.
- `tolled=true` keeps only trips with tolls, and `vehicle=` keeps one vehicle.

### `GET /insights?from=2026-10-01&to=2026-10-31`
```json
{
  "from": "2026-10-01", "to": "2026-10-31",
  "by_road": [ { "road": "Pennsylvania Tpke", "tolls": 338, "cost": 4506.17 }, { "road": "Tri-State Tollway (I-94/I-294/I-80)", "tolls": 518, "cost": 3058.2 } ],
  "by_hour": [ { "hour": 0, "tolls": 65, "cost": 479.26 }, { "hour": 1, "tolls": 67, "cost": 642.73 } ],
  "by_day":  [ { "date": "2026-10-01", "trips": 142, "tolls": 83, "cost": 565.37 }, { "date": "2026-10-02", "trips": 131, "tolls": 72, "cost": 799.21 } ]
}
```
- `by_road` is the 10 most expensive roads.
- `by_hour` is in the truck's local time: each toll's state gives the time zone (`TIME_ZONES` in `insights.rs`). A few states have two zones; I use the one most of the state is in, so a toll on Indiana's toll road near Chicago is an hour off.

## The numbers agree

The dashboard, the API and the database show the same numbers. These are 3 numbers from the dashboard's Overview, and the database query behind each one. I ran them in `mongosh` against the `tolltally` database. Each one is what the `summary` function runs, without the other fields. The example is October (`2026-10-01` to `2026-10-31`).

**1. Total toll cost: $28,044.26** (Overview's first tile; also the "in tolls" total on the Vehicles page)
```js
db.trips.aggregate([
  { $match: { date: { $gte: "2026-10-01", $lte: "2026-10-31" } } },
  { $group: { _id: null, total_cost: { $sum: "$toll_cost" } } }
])   // 28044.26
```

**2. Tolls: 2,952**
```js
db.tolls.countDocuments({ date: { $gte: "2026-10-01", $lte: "2026-10-31" }, express_lane: { $ne: true } })   // 2952
```
This counts the toll documents themselves, not the trips' `toll_count`. So it also checks that the two agree.

**3. Trips: 3,906**
```js
db.trips.countDocuments({ date: { $gte: "2026-10-01", $lte: "2026-10-31" } })   // 3906
```

`scripts/check_numbers.py` checks all three automatically, for three date ranges and three sources: MongoDB (the queries above), the API (`/summary`, which the dashboard shows), and `results/daily_summary.csv`:

```
range                     number          MongoDB         API         CSV
2026-09-03 to 2026-12-03  total_cost    66,747.33   66,747.33   66,747.33
2026-09-03 to 2026-12-03  toll_count        7,151       7,151       7,151
2026-09-03 to 2026-12-03  trips            11,072      11,072      11,072
2026-10-01 to 2026-10-31  total_cost    28,044.26   28,044.26   28,044.26
2026-10-01 to 2026-10-31  toll_count        2,952       2,952       2,952
2026-10-01 to 2026-10-31  trips             3,906       3,906       3,906
2026-10-16 to 2026-10-16  total_cost     1,423.28    1,423.28    1,423.28
2026-10-16 to 2026-10-16  toll_count          151         151         151
2026-10-16 to 2026-10-16  trips               139         139         139
All the same.
```
