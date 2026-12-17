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
- **1 km:** shorter tracks return a routing error, and a few hundred metres is a yard move, not a trip.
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

## The full run (13 Dec)

I ran every vehicle on every day: 71 trucks, 3 Sep to 3 Dec.

| | |
|---|---|
| Trips | **11,072** (11,259 before toll-aware joins; **165** trips are joins of 2 to 4 Day 2 trips) |
| Priced | 11,069. **3** refused by the API (`500 ROUTING_ERROR "nil"`), see below |
| Trips with at least one toll | 2,501 |
| Tolls | **7,151**, of which 1,446 ticket tolls (plus 181 express-lane rows, not counted, see below) |
| Total | **$66,747.33 tag**, $92,767.45 max |
| Vehicles | 68 of 71 drove, 67 paid tolls; 3,697 vehicle-days with trips |
| Most expensive road | Pennsylvania Turnpike, $11,065 tag |
| API calls | about 11,600 (every one saved), 0 rate limits |

The three results files agree with each other: the tag total is $66,747.33 in `trips.csv`, `tolls.csv` and `daily_summary.csv`. My 5 checked vehicle-days (`docs/accuracy.md`) came out exactly the same as before.

As a rough check against TollTally's dashboard: its default 3-month view showed about **$63K** and **6.66K** tolls. That's not like for like (its range is 12 Sep to 11 Dec in US Central time, mine is 3 Sep to 3 Dec in UTC, and it rounds), but it's the same size as my **$66.7K** and **7,151**.

**How I ran it.** One call at a time is about 26 calls a minute, so the whole fleet would take 7 hours. So I ran vehicles in parallel, each as its own `run_pipeline` process with `--no-results`, and wrote the results once at the end (`scripts/run_parallel.py`). With 20 requests open at once it did about 300 calls a minute, with no rate limits or slowdowns. Every response is cached, so I could stop and restart at any point without paying twice. The full run's responses stay on my machine (287 MB, not committed); `results/` holds what they produced.

**What the full run found, and what I changed:**
- **Express lanes.** Colorado's I-70 Express Lanes and Virginia's I-95/395 Express Lanes are optional lanes next to a free road. The API returns them as tolls with `isExpressLane`, but leaves them out of the route's toll cost (`costs.tag` is 0; they're priced separately under `costs.expressLanes`), because it can't know whether the truck used them. I do the same: they're in `tolls.csv` with `express_lane = True`, but not in any trip or day total (the dashboard's "Express lanes" switch adds them when you want them). My tag total equals the API's own `route.costs.tag` on every response.
- **Failed trips were sent again on every run.** Now a trip whose last try failed is skipped, so a trip that always fails costs one call, not one per run. `--retry-errors` sends them again.
- **6 trips refused.** All `500 ROUTING_ERROR "nil"`, the same server error the API gave before its fix on 11 Dec. Five have clean GPS (no jumps, no gaps over 8 minutes; 2 km to 452 km). The sixth is 3 points over 1.2 km with one jump. They're saved as `api_error` and stay in `trips.csv` with that status. On 13 Dec I retried them once (`--retry-errors`, 6 calls): 3 went through (all 3 have no tolls), and 3 failed again with the same error: `993823706155186` on 17 Sep (2 km), `954003362843750` on 23 Oct (452 km) and `931925502981210` on 2 Dec (1.2 km). Failing twice, they look like they'll always fail, so they stay recorded as errors. They cost nothing: on those days TollTally has no toll that I'm missing (`JUSTIFICATION.md`).
- **One trip in Canadian dollars**, with no tolls, so no currencies are mixed in any total.
