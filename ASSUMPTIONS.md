# Assumptions

These are questions I'm still waiting on, and what I'm doing until I get an answer.

| # | My assumption | Why | I'll change it if |
|---|---|---|---|
| 1 | Days are **UTC dates**. A trip belongs to the day it **starts**, and I never cut a trip at midnight | The brief asks for UTC. 2,195 vehicle-days have trucks driving at 00:00 UTC. TollTally lets the user **choose** a time zone (default US Central), so a day's totals in TollTally depend on that setting | The team wants the results files in local time |
| 2 | I send only `vehicle.type` to the API and leave out height, weight and length | They're 0 for every vehicle, which means unknown | The team tells me to send them |
| 3 | I always send `mapProvider=osrm` | The API rejects requests without it | — |
| 4 | `toll_cost` = **tag rate (min)**, and I add a `toll_cost_max` column | The team said min = tag (E-ZPass, SunPass). In TollTally, **Max = the higher of cash and plate**, and my max matches it on all 28 tolls I checked. TollTally's **Min** is the *lowest* price, which equals tag on 27 of 28 tolls; the exception is 5 cents (`docs/accuracy.md`) | The team says min should be the lowest price. My responses have every price, so it's a one-line change |
| 5 | I keep GPS in Parquet. MongoDB holds only metadata and API results | The team asked for this in the group chat | — |
| 6 | I don't send tracks shorter than 1 km to the API | The team said these return a 500 routing error | — |
| 7 | I compare with TollTally **per vehicle-day and per toll**, not per trip | TollTally's trips are runs of toll events (±2 min around the tolls), not GPS trips, so the trip counts will never match | — |
| 8 | A trip ends at a **stop of 30+ minutes within 200 m**, or **30+ minutes of silence**; under 1 km isn't a trip | Parked trucks send a heartbeat every 5 min, so I detect stops by movement. 30 min keeps queues and quick fuel stops inside a trip (`docs/pipeline.md`) | The team defines a trip differently. Since Day 3, trips that would cut a ticket road are joined (`docs/splitting.md`) |
| 9 | **Done on 13 Dec:** I ran all the data (about 11,600 calls) | A full run is **11,259 API calls**, and the team said to start with 1 vehicle and 1 day because the key is limited. I hadn't heard a number, so I ran it in chunks, then in parallel, with every response cached and a stop on rate limits or errors | — |
| 10 | A ticket toll is cut when the API returns `missing_id_from_pair`, and a join that doesn't reduce those warnings isn't kept | It's the only signal the API gives, and it named the right plaza in every case I saw | The API gets a clearer signal |
| 11 | Express-lane tolls (`isExpressLane`) are listed in `tolls.csv` but **not counted** in trip or day totals | The API leaves them out of the route's toll cost, because it can't know if the truck used the express lane | The team wants them counted, or shown separately on the dashboard |
| 12 | The dashboard's date filter is in **UTC days**, and a trip (with all its tolls) belongs to the day it **starts** | It's the rule in `results/daily_summary.csv`, so the dashboard, the API and the files agree. A trip that crosses midnight counts once | The team wants a fleet time zone, as TollTally has |
| 13 | "Tolls by hour of day" uses the **main time zone of the toll's state** | The data has no time zone per toll. Most states have one zone, and for the few with two, I use the one most of the state is in | Tolls get a time zone from the API |
| 14 | The snapshot in `data/snapshot/` keeps routes **simplified to about 10 m** | 9 times smaller (14 MB instead of 106 MB compressed), and it looks the same on the map. The pipeline still saves the full route | A reviewer needs the exact route: run the pipeline with an API key |
