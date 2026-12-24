# AI notes

Where AI helped me, and where it was wrong. I used Claude Code in the repo and Claude in Chrome for the TollTally walkthrough.

## Day 1

**Where it helped**
- I used it to profile 22M points with DuckDB SQL: intervals, jumps, gaps, and the UTC-midnight check.
- It spotted that the 5-minute intervals are parked heartbeats (100% stationary). That ruled out a "time gap" trip rule for me.
- It helped me pick a vehicle-day for the first call that's heavy on ticket toll roads and parked at both midnights.
- It scaffolded the loader and the API client with a cache.
- I used Claude in Chrome for a 20-minute pass through TollTally on my own login, and reviewed its notes. Then I had Claude Code cross-check them against the GPS: every toll time matches the truck's position, and the Swanton "exit" never happened.

**Where it was wrong, and how I caught it**
- The first loader used `OVERWRITE_OR_IGNORE`, which left old files behind on a re-run, so I had 22.13M rows instead of 21.91M. I caught it by comparing row counts after two runs, and fixed it with `OVERWRITE`.
- The first data check ran out of memory (`count(DISTINCT (tuple))` on 22M rows, with about 1.5 GB of free RAM). I rewrote it with `DISTINCT` subqueries and an on-disk database.
- My first questions doc said the median silent gap was 535 km. That was the 90th percentile; the real median is 9.3 km. I corrected it.
- It trusted the API doc that `mapProvider` is optional. It isn't, so I wasted one call on a 400.
- Its first guess for the 500 was a trailing newline at the end of the CSV, read as a "nil" point. That was wrong: I tested it in one call and nothing changed. What settled it was a **control test**: I sent MapUp's own sample file from their examples repo, and it failed the same way. That proved the problem was on the server.
- The browser notes listed per-road tag amounts that add up to $76.29, while TollTally's total is $77.23. I've flagged the $0.94 gap instead of explaining it away. The API later showed the NY Thruway is $22.15, not $21.21, so the browser notes had mis-added the Thruway; the totals agree.
- It mistyped an end time once, so one test sent 59 points instead of 100. The test was still valid, but less precise than I wanted.

## Day 2

**Where it helped**
- It drafted the stop-detection loop in `pipeline/trips.py` from my rule (200 m, 30 min, 1 km), and the retry loop in `pipeline/tollguru.py`.
- It suggested a `--dry-run` that splits every vehicle without calling the API. That's how I got the 11,259-trip count before spending anything.
- It tested my retry rules with fake responses, so I could check every case (503, timeout, 429, 500, 400) without spending a single call.

**Where it was wrong, and how I caught it**
- An example toll document it gave me had an `entry_time` that wasn't from my data. I checked it against MongoDB and used the real value.
- My README's step 6 still used the old time window. Since I added `vehicleName`, that request is no longer cached, so it would have spent a call. I switched it to the whole day, which is cached, and checked that it says "from cache".
- It first set my client to never retry a 500. Then a trip failed with `"error while getting map matching response"` and worked on the next try, so I retry that one error once.

## Day 3

**Where it helped**
- It wrote the fake API in `tests/test_splitting.py`, which prices a made-up trip from where it starts and ends. With it I could test every joining case without a single real call.
- It helped me search all 71 trucks for long stops at highway speed on the Ohio and Pennsylvania turnpikes. That's how I found the vehicle-days where a ticket gets cut, instead of picking days at random.

**Where it was wrong, and how I caught it**
- Its first joining rule only ever joined two trips. My own test with two breaks on one ticket road failed: the middle trip passes no plaza, so the API gives it no warning. I changed the rule so a cut trip grows forward until the ticket closes. The real PA Turnpike truck on 9 Nov needed exactly that, a 3-trip join.
- That change briefly had a loop that never ended when a joined trip couldn't be priced. I added a test where the budget runs out at the join, and fixed it.
- It told me a stop was "near the Indiana line" when it's about 40 km away, and got the extra calls per join wrong. I checked both against the data.

## The full run (13 Dec)

**Where it helped**
- It wrote the batch and parallel runners and watched the run, so the full fleet took about 2 hours instead of 7.

**Where it was wrong, and how I caught it**
- Its first chunking plan re-read all 71 trucks for every chunk: 8 minutes of overhead each time, 0 calls. I switched to batches of trucks.
- It didn't notice that failed trips were sent again on every run, because only successful responses were cached. I spotted it when planning the chunks, and failed trips are now skipped unless I ask for a retry.
- Its parser crashed on the first express-lane toll, which has no `timestamp_formatted`. No calls were lost, because everything is cached. I checked what the API does with express lanes (it leaves them out of the route cost) and did the same.
- Going to 20 parallel workers, it used bash scripts. Git Bash on Windows ran out of process resources and the session crashed. The workers kept running, and nothing was lost or doubled. I moved the parallel runner to Python (`scripts/run_parallel.py`), which starts processes without bash.

## Day 4

**Where it helped**
- It set up the Rust crate: cargo-lambda, `lambda_http` and the MongoDB driver, the shared code in `api/src/lib.rs`, and the 7 functions. It also wrote the dashboard (plain HTML/JS with Leaflet) and the Docker Compose stack.
- It suggested writing each endpoint as **one MongoDB aggregation**, so the query in the code is also the query I show in "The numbers agree".

**Where it was wrong, and how I caught it**
- **Route syntax.** It wrote the cargo-lambda routes as `/trips/:id`, which never matched (404). The router wants `/trips/{id}`. I found it by calling each route.
- **Midnight.** Its first `/tolls` filtered by the toll's own time. A trip that crosses midnight would then put some tolls on a different day than `/summary` puts the trip, so the numbers wouldn't agree. I asked for the trip's day to be stored on each toll (`date`), and filter on that.
- **Compile error.** Its first shared `serve()` function didn't compile (a future wasn't `Send`).
- **Restart.** It restarted the emulator without stopping the old one, so the old code kept answering.
- **Slow first try.** Its first route simplifier for the snapshot was plain Python, and took 10 minutes on a 2.5% sample. With numpy, the whole export takes about 5 minutes.
- **Stale image.** It said the Rust tests ran, but the image was older than the tests: "0 passed". It rebuilt the image: 6 passed. It had also guessed "about a minute" to rebuild the API after a change. I timed it: 3 minutes, and fixed the README.

## Day 5

**Where it helped**
- It read the Ohio Turnpike's public fare calculator for all 91 plaza and truck-type combinations in my data, and compared them with my prices. Every one uses the low-vehicle class.
- It worked out the direction of travel at every Eastgate toll from the GPS, and checked other one-way plazas the same way, to see if the problem was general. It wasn't.
- It wrote the height test and the two GPS gap tests, each with a hard limit on API calls (81 used).
- It redesigned the dashboard and extended the Rust API for it, then tested every page, filter and export in a browser.

**Where it was wrong, and what caught it**
- **Swanton.** Since Day 1, its notes (and mine) treated "exit at Swanton" as a likely TollTally mistake. Checking the Ohio Turnpike's site before using it as an improvement idea showed that Swanton is a real plaza on the main road, so TollTally is right. The docs that questioned it are corrected.
- **Stale results.** Its first reads of the fare calculator were wrong: some zeros came from never pressing Calculate, and some fares were left over from the previous query. It re-read each one after a known fare, so a stale answer would show.
- **A fix for a problem that wasn't there.** It first wrote code to fill short GPS gaps with another truck's route. The test showed the API already handles up to 30 minutes, so that code was deleted before it was ever used.
- **Height estimate, $110 too high.** The script raised the price at Pennsylvania's Gateway plaza for 3-axle trucks, though only a 5-axle truck had been tested there and its price didn't change. One more call showed that Gateway doesn't price by height, so $7,137 became $7,027.
- **A crash on quiet dates.** `/insights` failed with a 500 when the chosen dates had no eastbound Eastgate toll, which is most single-truck views. The totals check didn't catch it, because it only uses the whole fleet. Opening a truck's page for a few dates did. After the fix it called the API for all 71 trucks and for every single day: 734 requests, no errors.
- **Trip map without its route.** A style rule for the new sidebar icons also shrank the map's drawing layer. The map loaded with no error, so only looking at the page showed it.
- **GPS outage, two wrong readings.** It first said the whole fleet went silent on 7 and 14 October. Counting points per day showed it was 23 trucks. It also said my 14 October total was $570 under TollTally's, but it had grouped my tolls by the day the trip started. By the toll's own day, the gap is $48.
- **Old text in the docs.** They said express lanes had no price (130 of 181 do), that 68 vehicles paid tolls (67 did), and gave the wrong breaks for Truck 068 on 9 Nov (44 and 192 minutes are right). A final check of the docs against the database found all three, and they're fixed.

## After Day 5: local times, the Compare page, and TollTally toll by toll

**Where it helped**
- It added the plaza's local time to every toll, from the API to the screen, and checked that no price or total changed.
- It built the Compare page and the paging on the Units page.
- It read all 37 pages of TollTally's toll list, matched the tolls with mine, and wrote `scripts/compare_tolltally_tolls.py`.

**Where it was wrong, and what caught it**
- **Guesses I had written as reasons.** The docs said Truck 042's and 037's gaps came from refused trips. The toll lists show they're Missing GPS tolls, and two Florida tolls at $0. The docs are corrected.
- **"TollTally misses 39 tolls."** That was its first reading of the list. TollTally's daily totals already included them, and searching for one truck showed them: only the table hides them.
- **Old price, new price.** It first put a 5.8% gap on Texas SH 130 down to TollTally's older price data. The road's own price page showed that my price is the new one, so TollTally is right for trips before November.

## After the review (24 Dec)

**Where it helped**
- It moved the pages out of `app.js` with a script that compares every line before and after, so nothing was lost.
- It wrote the dashboard's tests, then broke the code in 8 places to see if they notice.
- It ran axe on every page, at phone and at wide-screen width, and compared the text of 15 pages with the old version.

**Where it was wrong, and what caught it**
- **A test that proved too little.** One of the 8 broken versions still passed: the date filter's check of the last day in the data. The missing case is added.
- **Mistakes from its first dashboard.** The bars without a role, the overlap on a phone and the 902-line file were all in the code it wrote on Days 4 and 5. Its checks then looked at numbers and errors, not at a 390 px screen or a screen reader.
