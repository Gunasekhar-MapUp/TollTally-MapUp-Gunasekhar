# My results vs TollTally (Day 3)

I compared 5 vehicle-days with the TollTally dashboard, toll by toll. In TollTally I set the date filter to a single day in **UTC**, the same days as mine, and read the Transactions page. My numbers come from my pipeline with toll-aware trips (`results/daily_summary.csv`, `results/tolls.csv`).

I picked the days to be hard. Four of them have a long stop on or near a ticket road (the Ohio and Pennsylvania turnpikes), and two of those cut a ticket under my Day 2 rule (`docs/splitting.md`).

## Summary

| Vehicle-day | TollTally unit | Tolls (mine / TollTally) | Tag (mine / TollTally) | Max (mine / TollTally) | Joined trips? |
|---|---|---|---|---|---|
| `911519658998044`, 16 Oct | Truck 073 | 14 / 14 | $77.23 / $77.23 | $103.36 / $103.36 | no |
| `912185636015850`, 22 Oct | Truck 047 | 5 / 5 | $48.50 / $48.50 | $59.75 / $59.75 | no |
| `912774373085976`, 9 Nov | Truck 068 | 3 / 3 | $90.08 / $90.08 | $180.16 / $180.16 | yes, 3 trips → 1 |
| `920518519499038`, 13 Sep | Truck 058 | 3 / 3 | $64.90 / $64.90 | $128.31 / $128.31 | yes, 2 trips → 1 |
| `901286213253844`, 2 Dec | Truck 033 | 3 / 3 | $89.36 / $89.36 | $175.61 / $175.61 | no |
| **Total** | | **28 / 28** | **$370.07 / $370.07** | **$647.19 / $647.19** | |

**All 28 tolls match:** the same plazas, the same entry and exit, the same tag and max price. TollTally's totals are its rows added up. Its pages show totals rounded to the nearest dollar (for example $175.61 shows as $176), so I compared the rows, not the rounded totals.

**Without toll-aware joins, two of these days would be badly wrong.** My Day 2 trips give $9.70 instead of $90.08 for Truck 068, and $21.09 instead of $64.90 for Truck 058. Both trucks took a break on the Pennsylvania Turnpike between getting on and getting off.

## The differences, and my best explanation for each

| What differs | Where | Why, as far as I can tell |
|---|---|---|
| **TollTally's "Min" is 5 cents lower than my tag cost** | Truck 047, 22 Oct: Eastpoint → South Bend West (Indiana Toll Road) has tag **$16.95**, cash **$16.90** | My `toll_cost` is the **tag** price (`ASSUMPTIONS.md` #4), and it matches TollTally's **Tag** column exactly. TollTally's **Min** column takes the **lowest** price, which here is cash. Of my 28 tolls, it's the only one where something is cheaper than tag. My response has the $16.90 too (`cost_cash` in `results/tolls.csv`), so switching min to mean "lowest" is a one-line change |
| **Trip counts don't match** | Truck 073: 2 (mine) vs 7. Truck 047: 6 vs 3. Truck 068: 2 vs 2. Truck 058: 1 vs 2. Truck 033: 3 vs 2 | Different definitions. TollTally's trip is a run of toll events: it starts 2 minutes before the first toll and ends 2 minutes after the last, and a new one starts when the truck leaves a toll road and gets back on (`docs/tolltally-notes.md`). Mine is a drive between 30-minute stops, and it counts trips with no tolls. Truck 058 shows the difference best: TollTally has 2 trips, Gateway and then Warrendale → Carlisle. I have 1, because I joined my two trips to keep the ticket whole. So I compare per vehicle-day and per toll, not per trip (`ASSUMPTIONS.md` #7) |
| **TollTally's times are a little later than the API's** | All 28 tolls: TollTally minus mine is a median of **7 s** for barrier tolls, **18 s** for ticket entries and **29 s** for ticket exits (range −1 s to 64 s). The one outlier: Truck 073's exit at Portage, **3 min 37 s** later in TollTally (21:20:21 vs 21:16:44 UTC) | Both come from GPS points near the plaza, and TollTally is never more than a second earlier, so it seems to take a point after the plaza rather than the closest one. At Portage the truck stopped at the exit plaza for about 3 minutes (21:17–21:20, `docs/tolltally-notes.md`), and TollTally's time is the end of that stop. No price changes |
| **TollTally shows local times, even with the filter set to UTC** | All rows. Truck 073's Indiana Toll Road row enters at −04:00 and exits at −05:00 | The filter decides which day the tolls belong to. Each row is shown in the time zone of the plaza. I converted to UTC to compare |

## Things that matched but surprised me

- **Ohio Turnpike, Swanton then Westgate.** Trucks 073 and 047 both get a ticket that ends at **Swanton**, then a separate **Westgate** toll 38 and 82 minutes later, although Truck 073's GPS never leaves the road near Swanton. This is right. Since April 2024 the Turnpike has a plaza on the main road at Swanton (milepost 49), where the ticket section ends, then a flat toll at Westgate ([source](https://www.ohioturnpike.org/about-us/toll-collection-system-modernization)). It also means Truck 047's 46-minute break between Swanton and Westgate didn't cut any ticket.
- **Eastgate with no Ohio Turnpike entry.** Trucks 058 and 033 pay at **Eastgate** with no entry before it. The API prices Eastgate as a **barrier** toll (`toll_type` = barrier in `results/tolls.csv`), so no entry is needed. It isn't a cut ticket, and there's no `missing_id_from_pair` warning. **But both trucks were driving east, and the Turnpike only charges Eastgate westbound.** So TollTally and I agree on these two tolls ($5.25 and $8.00), and both are wrong (`docs/tolltally-improvements.md`, idea 4).
- **A 7.5-hour ticket.** Truck 068's T 291 → New Stanton runs from 09:02 to 16:32 UTC for $80.38 tag, because the truck took breaks of 44 and 192 minutes on the Turnpike. This is exactly the case my Day 2 rule got wrong and my toll-aware joins fix.

## What I take from this

1. On these 5 days my pipeline gives the **same tolls and the same costs** as TollTally. The only exception is the meaning of "min": 5 cents on one toll.
2. The thing that matters most for accuracy is **not cutting a ticket road**. A break on the Pennsylvania Turnpike cost two of these days 67% and 89% of their tolls until I joined the trips.
3. 5 days isn't the fleet. After the full run I checked the rest: only 2 of 11,072 trips still have a cut ticket after joining, and the three-month total is within 0.3% of TollTally's Units page (`docs/dashboard-vs-tolltally.md`).
4. **Matching TollTally isn't the same as being right**, because both use the same engine. Against the Ohio Turnpike's own fare calculator, all 428 of my Ohio tolls use a class that's too low for a tall truck, and 43 Eastgate tolls shouldn't exist (`python -m scripts.check_ohio_prices`). Pennsylvania and New York have the same height problem (`python -m scripts.height_test`).
5. **Some tolls are missing on 7 and 14 October**, when 23 trucks have no GPS for 16.5 hours. I left them out instead of guessing (`docs/bonus-gps-gaps.md`).
