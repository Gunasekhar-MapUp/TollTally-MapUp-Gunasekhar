# Day 1: 10–11 Dec 2026

- **Built:** repo, MongoDB in Docker, a re-runnable loader (21,905,118 GPS points into a Parquet lake by vehicle and day; `vehicles` and `vehicle_days` in MongoDB), `docs/data-check.md`, `docs/tolltally-notes.md`, and a diagram of how TollTally works (`docs/tolltally-how-it-works.md`).
- **Data:** clean (no duplicates, no 0/0, nothing out of order). Trucks report every 6 s while driving and every 5 min while parked, so I'll split trips on movement, not time gaps.
- **First API call matches TollTally exactly:** Truck 073 on 16 Oct, whole day in one request: 14 tolls, $77.23 tag, $103.36 max (`docs/first-api-call.md`).
- **Hard:** the endpoint returned `500 ROUTING_ERROR "nil"` for every track. I ruled out my side with 10 calls (MapUp's own test file failed too), shared the CSVs, and MapUp fixed it.
- **Hard:** my first loader duplicated data on re-run (22.13M rows); it now overwrites. With about 1.5 GB of free RAM, my data check spills to disk.
- **Learned:** a track that cuts a ticket road after its entry gets $0 and a `missing_id_from_pair` warning, so my trip splitter must never cut a ticket road.
- **TollTally could be better:** totals over $10 are rounded but shown as ".00" ($77.00 instead of $77.23), and "$1K" sits next to a chart saying $1,415.59.
- **TollTally could be better:** a one-day filter shows two days on the charts; the tile says 147 tolls, the chart 149; the time-zone label says UTC-6 when Chicago is UTC-5.
- **To ask:** Truck 073 is charged as exiting the Ohio Turnpike at Swanton, but the GPS never leaves the road. The API prices it the same way, so it's the engine's model of Ohio; does a real bill match?
- **API docs:** `mapProvider` is required, not optional, and `"nil"` errors say nothing. MapUp's own retest already lists the missing API-key check.
