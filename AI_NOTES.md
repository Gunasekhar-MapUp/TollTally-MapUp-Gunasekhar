# AI notes

Where AI helped me, and where it was wrong. I used Claude Code in the repo and Claude in Chrome for the TollTally walkthrough.

## Day 1

**Where it helped**
- I used it to profile 22M points with DuckDB SQL: intervals, jumps, gaps, and the UTC-midnight check.
- It spotted that the 5-minute intervals are parked heartbeats (100% stationary). That ruled out a "time gap" trip rule for me.
- It helped me pick a vehicle-day for the first call that's heavy on ticket toll roads and parked at both midnights.
- It scaffolded the loader, the API client with a cache, and the first drafts of my docs.
- I used Claude in Chrome for a 20-minute pass through TollTally on my own login, and reviewed its notes. Then I had Claude Code cross-check them against the GPS: every toll time matches the truck's position, and the Swanton "exit" never happened.

**Where it was wrong, and how I caught it**
- The first loader used `OVERWRITE_OR_IGNORE`, which left old files behind on a re-run, so I had 22.13M rows instead of 21.91M. I caught it by comparing row counts after two runs, and fixed it with `OVERWRITE`.
- The first data check ran out of memory (`count(DISTINCT (tuple))` on 22M rows, with about 1.5 GB of free RAM). I rewrote it with `DISTINCT` subqueries and an on-disk database.
- My first questions doc said the median silent gap was 535 km. That was the 90th percentile; the real median is 9.3 km. I corrected it.
- It trusted the API doc that `mapProvider` is optional. It isn't, so I wasted one call on a 400.
- Its first guess for the 500 was a trailing newline at the end of the CSV, read as a "nil" point. That was wrong: I tested it in one call and nothing changed. What settled it was a **control test**: I sent MapUp's own sample file from their examples repo, and it failed the same way. That proved the problem was on the server.
- The browser notes listed per-road tag amounts that add up to $76.29, while TollTally's total is $77.23. I've flagged the $0.94 gap instead of explaining it away. The API later showed the NY Thruway is $22.15, not $21.21, so the browser notes had mis-added the Thruway; the totals agree.
- It mistyped an end time once, so one test sent 59 points instead of 100. The test was still valid, but less precise than I wanted.
