# My pipeline (Days 2 and 3)

```
GPS lake (Parquet) -> split into trips -> one API request per trip -> join trips that cut a ticket road -> MongoDB (trips, tolls) -> results/*.csv
```

Run it with `python -m scripts.run_pipeline` (options in the README). The code is in `pipeline/trips.py` (the trip rule), `pipeline/tollguru.py` (API client, cache, retries), `pipeline/tolls.py` (turns a response into toll rows), `pipeline/toll_aware.py` (joins trips so a ticket road isn't cut) and `scripts/run_pipeline.py` (puts it together).

## My trip rule

**A trip ends when the truck stops: it stays within 200 m of one spot for 30 minutes or more. It also ends if the truck goes silent for 30 minutes or more. Anything shorter than 1 km isn't a trip.**

Why this rule:
- **Not "a gap of X minutes".** Parked trucks send a point every 5 minutes, so a parked truck has no gaps (`docs/data-check.md`). I have to look at whether the truck **moves**.
- **200 m:** GPS jitter while parked stays well inside it, and a truck driving even slowly leaves it within a few minutes.
- **30 minutes:** longer than traffic lights, queues and a quick fuel stop, which shouldn't split a drive. Shorter than a real delivery or a driver's 30-minute break, which should.
- **Silent for 30 minutes:** I can't see what happened in the gap, so I don't ask the API to guess a route across it. The data has 67 of these gaps while driving (`docs/data-check.md`), so this rule is rare.
- **1 km:** the team said shorter tracks return a routing error, and a few hundred metres is a yard move, not a trip.
- **Cutting:** a trip starts at the stop's last point (when the truck leaves) and ends at the next stop's first point (when it arrives), so what I send is the drive itself, without hours of parked heartbeats.
- **Midnight:** I split each vehicle's whole history, never one day at a time, so a trip is never cut at midnight. A trip belongs to the UTC day it starts.

What it gives:
- **11,259 trips** for the whole fleet (71 trucks, 92 days). Splitting all of them takes about 2.5 minutes and no API calls (`--dry-run`).
- Truck 073 (`911519658998044`): 158 trips in 92 days. On 16 Oct, **2 trips** (806 km and 628 km, split by a 37-minute stop at 15:23 UTC).

How I know it doesn't lose tolls (yet): those 2 trips give **14 tolls, $77.23 tag, $103.36 max**, exactly the same as sending the whole day in one request, and the same as TollTally. Both ticket roads that day fall inside one trip.

**Day 3: toll-aware.** A 30-minute stop **on** a ticket road cuts the ticket in half, and the API prices it at $0 with a `missing_id_from_pair` warning. That happened on 2 of my 5 vehicle-days, both on the Pennsylvania Turnpike. So when a trip has that warning, I join it with the next trip (up to 4 trips) and keep the join if it closes the ticket. The comparison and the rule are in `docs/splitting.md`.

## When the API fails

| What happens | What I do | Why |
|---|---|---|
| Network error, timeout, 502, 503, 504 | Wait and try again: 2, 4, 8, 16, 32 s (6 tries) | These are temporary |
| 429 (too many requests) | Wait as long as the server asks (`Retry-After`), or back off as above. If it's still 429 after 6 tries, **stop the run cleanly** | Slowing down, not crashing. Everything done so far is saved, so running again continues where it stopped |
| 500 `"error while getting map matching response"` | Try **once** more | On 11 Dec a trip failed with this, and the same request worked on the next try |
| Other 500s, 400 | Don't retry. Save the trip with `status: api_error` and the message, and go on | The same request fails the same way, and every try costs a call |

I tested every row with fake responses (no real calls): the right number of tries, and a clean stop on a lasting 429.

## Using as few calls as possible

- **Cache:** every response is saved as `data/api_responses/<hash>.json`, where the hash covers the CSV and the query parameters. The same trip never costs a second call.
- **Budget:** `--max-calls` (default 20) stops calling once that many real calls are made. The trips it didn't send are saved as `pending`, and the next run sends them.
- **Counting:** every run prints, and saves in `pipeline_runs`, how many calls it used and how many the cache saved. A third run of Truck 073 on 16 Oct: **0 calls used, 2 saved**.
- **Progress:** one line per vehicle: trips so far, calls, cache hits, errors, and trips waiting for budget.

## Scope so far

The brief says to run it on all the data. That's **11,259 API calls**, and the team said to start with 1 vehicle and 1 day because the key has a limited number of calls. So far I've run 5 vehicle-days (the ones in `docs/accuracy.md`). I'm asking the team how many calls I can use before running more (`ASSUMPTIONS.md`).
