# Assumptions

These are questions I'm still waiting on, and what I'm doing until I get an answer.

| # | My assumption | Why | I'll change it if |
|---|---|---|---|
| 1 | Days are **UTC dates**. A trip belongs to the day it **starts**, and I never cut a trip at midnight | The brief asks for UTC. 2,195 vehicle-days have trucks driving at 00:00 UTC. TollTally lets the user **choose** a time zone (default US Central), so a day's totals in TollTally depend on that setting | The team wants the results files in local time |
| 2 | I send only `vehicle.type` to the API and leave out height, weight and length | They're 0 for every vehicle, which means unknown | The team tells me to send them |
| 3 | I always send `mapProvider=osrm` | The API rejects requests without it | — |
| 4 | `toll_cost` = **tag rate (min)**, and I add a `toll_cost_max` column | The team said min = tag (E-ZPass, SunPass). In TollTally, Min = tag in every row I checked, and **Max = the higher of cash and plate** | The team says otherwise |
| 5 | I keep GPS in Parquet. MongoDB holds only metadata and API results | The team asked for this (Pulkit, group chat) | — |
| 6 | I don't send tracks shorter than 1 km to the API | The team said these return a 500 routing error | — |
| 7 | I compare with TollTally **per vehicle-day and per toll**, not per trip | TollTally's trips are runs of toll events (±2 min around the tolls), not GPS trips, so the trip counts will never match | — |
