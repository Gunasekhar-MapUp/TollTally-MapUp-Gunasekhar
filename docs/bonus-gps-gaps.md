# Bonus: what happens to tolls when the GPS goes silent?

**Short answer.** The API copes far better than I expected. With up to **30 minutes** of GPS missing around a toll, it still found every toll at the right price: **50 of 50**. At 2 hours it got 7 of 9. At 16.5 hours it was mostly guessing: 3 of 34 tolls.

That last case is real. On 7 and 14 October, 23 of my trucks have no GPS for 16.5 hours while they kept driving.

## Test 1: delete GPS points around a toll

I picked 10 tolls at random (fixed seed), on 10 different roads and trucks: 4 barrier tolls, 3 ticket entries and 3 ticket exits. I deleted the GPS around each one, sent the trip again, and compared it with the saved answer for the full trip.

| GPS missing | Distance missing | Right toll, right price |
|---|---|---|
| 1 min | 1–3 km | 10 of 10 |
| 3 min | 2–6 km | 10 of 10 |
| 5 min | 4–10 km | 10 of 10 |
| 10 min | 6–19 km | 10 of 10 |
| 30 min | 18–56 km | 10 of 10 |
| 2 hours | 8–219 km | **7 of 9** (one trip was too short to test) |

The API joins the last point before the gap to the first point after it along a likely road, so a toll between them is still found. It fails when the truck didn't take that road:

- **I-78 Bridge:** the API sent the truck over the Delaware Water Gap bridge instead. The price is the same ($32.50), so the total looks right but the toll is wrong.
- **DFW Airport:** the truck went in and came back out. From the two ends, it looks like it barely moved (8 km), so the API found no tolls at all: $0 instead of $21.16.

**The API gave no warning in either case.** Nothing in the response says that part of the route was filled in.

## Test 2: the real gaps

I then looked for gaps like this in the fleet's data:

- **Short gaps hardly exist.** Only 10 gaps of 3 to 30 minutes happened while a truck was moving.
- **Two long ones matter.** On **7 October (5 trucks)** and **14 October (21 trucks)**, the GPS stops at about 07:30 UTC and comes back at midnight, 126 to 844 km away. The points are missing from the source files too, so my pipeline didn't lose them. The other trucks kept sending.

My trip rule starts a new trip after 30 minutes of silence, so the road in between is never priced.

**The fix I tried:** send the 2 hours before the gap and the 2 hours after it as one request, and keep the tolls the API places inside the gap.

**On Truck 068 it looks perfect.** It went silent near Philadelphia and came back south of Baltimore:

| | Tolls in the gap |
|---|---|
| Before the fix | none, $0 |
| After the fix | Baltimore Harbor Tunnel $24.00 + JFK Highway $10.00 = **$34.00** |
| TollTally's "Missing GPS" tolls for this truck | $24.00 + $10.00 = **$34.00** |

So TollTally seems to fill gaps the same way. It also explains the whole $34 difference between us on this truck.

**But matching TollTally doesn't make it right.** To find out, I hid the same 16.5 hours on 10 random normal truck-days where I know the real tolls:

| 10 truck-days | Really paid | Filled in by the fix |
|---|---|---|
| Tolls | 34 | 10, of which **3 are right** |
| Cost | $190.33 | $147.04, of which **$68.79 is right** |

Six of the 10 days had no tolls. It correctly found none on five of them, and added two that weren't paid ($14.70) on the sixth. When it's wrong, it's because it priced the fastest road, not the road driven. One truck used the Kansas Turnpike (21 small tolls, $38.78), and the fix charged it for two Oklahoma turnpikes ($44.24).

## What I decided

**I didn't add the fix to my pipeline.** It isn't needed under 30 minutes, because the API already handles that. Over 16 hours, it would put tolls the truck may never have paid next to real ones. No truck has a gap between 30 minutes and 2 hours where filling would help: there are only two, and they cover 5 and 9 km.

So my totals are missing the tolls from those 26 gaps. On 14 October (UTC) I have 68 tolls and $924, and TollTally has 82 and $973.

**What I'd suggest for TollTally:** keep filling gaps, but say how sure each toll is.
- Up to about 30 minutes: count it as normal.
- Longer: mark it "estimated", show how long the gap was, and keep it out of the confirmed total.
- Alert the customer when many trucks go silent at the same minute. That's a data feed problem, and the points might still be recoverable from the GPS provider.

## Limits

- 10 tolls and 10 truck-days is a small sample. It shows where the problem starts, not an exact error rate.
- The 10 tolls come from trips the API already priced well.
- I know how TollTally fills a gap from one truck only.

## Run it again

Every answer is cached, so this makes no API calls on a machine that has my cache (`data/` isn't in git). `--max-calls` is a hard limit. Without it, a missing answer stops the script.

```
python -m scripts.gps_gaps                     # the plan
python -m scripts.gps_gaps --max-calls 59      # test 1
python -m scripts.gps_outage test --max-calls 10
python -m scripts.gps_outage real --vehicle 912774373085976 --max-calls 1
```

Results: `results/gps_gaps.json`, `results/gps_outage_test.json` and `results/gps_outage_real.json`.
