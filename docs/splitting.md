# Where to cut a trip (Day 3)

The API prices whatever GPS I send it, so **where I cut changes the answer**. I sent three vehicle-days four ways and compared them:

- **(a)** the whole UTC day in one request
- **(b)** my Day 2 trips (a 30-minute stop within 200 m, or 30 minutes of silence)
- **(c)** 30-minute pieces (every half hour on the clock; pieces under 1 km left out, because the API errors on them)
- **(d)** my toll-aware trips: (b), with trips joined so no ticket road is cut (below)

Reproduce any of them with `python -m scripts.compare_splits --vehicle <id> --date <YYYY-MM-DD>`. The responses are cached in the repo, so it costs nothing.

## The results

**Truck 073 (`911519658998044`), 16 Oct:** NY Thruway, Ohio Turnpike, Indiana Toll Road, Illinois Tollway

| Way | Requests | Tolls | Tag | Max | Cut tickets (API warning) |
|---|---:|---:|---:|---:|---|
| (a) whole day | 1 | 14 | $77.23 | $103.36 | 0 |
| (b) Day 2 trips | 2 | 14 | $77.23 | $103.36 | 0 |
| (c) 30-min pieces | 33 | 8 | **$12.22** | $17.15 | 12 |
| (d) toll-aware trips | 2 | 14 | $77.23 | $103.36 | 0 |

**`912774373085976`, 9 Nov:** Pennsylvania Turnpike, three long breaks

| Way | Requests | Tolls | Tag | Max | Cut tickets (API warning) |
|---|---:|---:|---:|---:|---|
| (a) whole day | 1 | 3 | $90.08 | $180.16 | 0 |
| (b) Day 2 trips | 4 | 2 | **$9.70** | $19.40 | 2: T 291; 75 - New Stanton |
| (c) 30-min pieces | 17 | 2 | **$9.70** | $19.40 | 2: T 291; 75 - New Stanton |
| (d) toll-aware trips | 2 | 3 | $90.08 | $180.16 | 0 |

**`920518519499038`, 13 Sep:** Ohio Turnpike, then Pennsylvania Turnpike with a 35-minute break on it

| Way | Requests | Tolls | Tag | Max | Cut tickets (API warning) |
|---|---:|---:|---:|---:|---|
| (a) whole day | 1 | 3 | $64.90 | $128.31 | 0 |
| (b) Day 2 trips | 2 | 2 | **$21.09** | $40.69 | 2: 30 - Warrendale; 226 - Carlisle |
| (c) 30-min pieces | 11 | 2 | **$21.09** | $40.69 | 2: 30 - Warrendale; 226 - Carlisle |
| (d) toll-aware trips | 1 | 3 | $64.90 | $128.31 | 0 |

## Where they differ, and why

**Every toll that went missing was a ticket toll. No barrier toll was ever lost.** A barrier toll is one gantry or plaza, so it's priced in whichever piece passes it. A ticket toll needs the entry **and** the exit in the same request. If a cut falls between them, the API sees only one end. It prices that toll at $0 and adds a `missing_id_from_pair` warning naming the plaza it saw.

- **30-minute pieces are the worst.** Truck 073 spends hours on each ticket road, so every one of its 6 tickets is cut. It loses $65.01 of $77.23 (84%), and also uses 33 requests instead of 1 or 2.
- **My Day 2 trips are fine until a truck takes a break on a ticket road.** Truck 073 didn't, so (b) = (a). The two PA Turnpike trucks did:
  - `920518519499038` stopped for 35 minutes at 16:06 UTC near Somerset, between entering at Warrendale and leaving at Carlisle. The cut cost **$43.81 tag**, two thirds of its day.
  - `912774373085976` stopped three times. It entered the Turnpike at T 291 before its 09:33 break (44 min), took a 192-minute break at 12:05, and left at New Stanton at 16:31. The cut cost **$80.38 tag**, 89% of its day.
  - The 30-minute pieces lose exactly the same tickets on these two days, because the break is in the middle of the ticket either way.
- **A whole day in one request was right on all three days.** It isn't always safe, though: a ticket road crossed at midnight would be cut the same way, and a whole day mixes trips that should be reported separately.

**The middle trip is the tricky part.** `912774373085976`'s second trip (10:17–12:05, 180 km) runs from one break to the next entirely on the Turnpike. It passes **no plaza**, so the API returns no toll **and no warning** for it. Only the trips either side warn: the first saw the entry, the third saw the exit.

## My toll-aware rule

Code: `pipeline/toll_aware.py`, used by `scripts/run_pipeline.py`.

1. Split by my Day 2 rule and price each trip.
2. **Barrier tolls:** do nothing. A cut anywhere is fine.
3. **Ticket tolls:** if a trip has a `missing_id_from_pair` warning, join it with the next trip and send the joined trip. If the joined trip still has the ticket open, add the next trip too, and so on up to 4 trips. This handles the warning-less middle trip above.
4. **Keep a join only if it helps:** the joined trip must have fewer cut tickets than its parts together. Otherwise I keep the original trips. For example, the GPS may start after the truck got on the road, so no neighbour can supply the entry.
5. A trip that couldn't be priced (over the call budget, or an API error) is never joined.
6. A run covers a date range. It may also join with **one trip either side of the range**, so a break at midnight is handled too. That neighbour is only sent if a trip inside the range needs it.

The trip's `parts` field (in MongoDB and `results/trips.csv`) says how many Day 2 trips it was made from. Its id stays the first part's start time.

**What it cost:** joining needs the parts' answers first, so a cut ticket costs extra calls (3 to 4 in my runs). Across my 5 vehicle-days, 2 needed joins. `912774373085976` took 8 calls for 4 trips: 4 trips, a 2-trip join that didn't close the ticket, the 3-trip join that did, and 2 for the trip before the range (pricing it, then trying it as the missing entry, which didn't help). That last try was wasted, but the warning doesn't say whether the plaza it saw was an entry or an exit, so I have to try both directions.

**What I checked it against:**
- (d) = (a) to the cent on all three days.
- Tests in `tests/test_splitting.py` use made-up tracks and a fake API (no calls):
  - a trip ending mid-ticket gets joined
  - barrier-only trips aren't joined, and cost no extra calls
  - two breaks on one ticket road join three trips
  - the same ticket road twice in a day stays two trips
  - a join that doesn't help isn't kept
  - unpriced trips aren't joined
  - neighbours outside the range are only priced when needed

## A break on the Ohio Turnpike that didn't need a join

`912185636015850` stopped for 46 minutes at 13:20 UTC on 22 Oct, along the Ohio Turnpike in western Ohio (41.605, -84.406), driving at highway speed before and after. I expected a cut ticket, but there wasn't one. The API closes that truck's ticket at **Swanton** (12:58) and charges **Westgate** separately as a barrier toll (14:21). So the break falls between two separately priced tolls.

It's the same Ohio pattern I saw on Truck 073 on Day 1 (`docs/tolltally-notes.md`). This is how the TollGuru engine models the western end of the Ohio Turnpike.

## Left for later

- Before toll-aware splitting can go on the full run, the extra calls for joins need to fit the call budget. That's 3 to 4 extra calls per cut ticket so far. I don't know yet how often trucks break on ticket roads across the whole fleet.
- I haven't seen a truck enter a ticket road, leave, and re-enter the same road in one trip. The engine pairs entries and exits in order, and my test with two complete tickets passes. I'll look for a real case if the full run happens.
