# Why my numbers differ from TollTally's, and which one is right

I compared my dashboard with TollTally's for the same 67 trucks, 3 September to 2 December 2026, down to the single toll. I don't assume TollTally is right: for each difference I say which side is right and how I know. Where I'm wrong, I say that too.

## In short

- **On normal tolls we agree to 0.24%**: $66,744 in mine, $66,583 in TollTally.
- **1,576 of 1,646 truck-days with tolls agree to the cent.** 70 don't, and each one is listed in `results/tolltally_tolls_check.md`.
- **My total looks $1,288 lower than TollTally's dashboard only because its total adds two things mine leaves out**: express lanes ($1,045) and Missing GPS tolls ($404).
- **I'm wrong in 4 places.** They partly cancel out: corrected, my total would go up by about $6.
- **TollTally is wrong in 2 places** on prices and counts, and two of its screens show wrong or missing numbers.

## The same numbers, side by side

Cost here is TollTally's **Min**: the lowest of tag, cash and plate for each toll. My dashboard totals the tag price, which is $3.14 more ($66,747).

| | Tolls | Cost |
|---|---|---|
| TollTally's dashboard | 7,284 | $68,031.78 |
| minus express lanes | −131 | −$1,045.04 |
| minus Missing GPS tolls | −29 | −$403.52 |
| **TollTally, normal tolls** | **7,124** | **$66,583.22** |
| **Mine, normal tolls** | **7,151** | **$66,744.19** |
| Difference | +27 | +$160.97 (+0.24%) |

## Why I leave those two out

**Express lanes.** They run next to free lanes, a few metres apart. GPS can't tell which lane the truck used, so the toll may never have been charged. I show them apart, with a switch at the top of every page that adds them. TollTally's dashboard adds them without saying so, while its Units page leaves them out. That is why its own two screens differ by $1,055.

**Missing GPS.** These are tolls TollTally fills in where the truck sent no position for hours, 22 of them on 14 October. That's a reasonable estimate, and TollTally keeps them in their own tab. I only price the GPS I have. Four of the 29, worth $136.80 in TollTally, are in my normal tolls too, because those gaps fell inside one of my trips.

## Every reason the normal tolls differ

| | Reason | Mine minus TollTally | Who is right | How I know |
|---|---|---|---|---|
| A | TollTally lists the toll under Missing GPS | +$132.60 | **Both** | The same tolls, counted in another tab (Trucks 088 and 050) |
| B | Only mine has a toll the truck had to pass | +$67.77 | **Mine** | Truck 073 is at Eastgate at 17:54 and at Warrendale at 18:25. Gateway is between them, and TollTally has no Gateway toll. The same on Illinois 390, the New York Thruway and E-470 |
| C | TollTally charges one crossing 2 or 3 times | −$22.95 | **Mine** | Truck 005 pays the Fort McHenry Tunnel at 20:17, 20:18 and 20:19. Truck 031 pays the Kennedy Bridge twice in 2 minutes |
| D | Maine: I have one price for the whole ride, TollTally has one per plaza | +$17.25 | **Not proven** | The Turnpike prices by entry and exit, which fits mine, but I couldn't open its fare chart to check the amounts |
| E | Maine: my trip ended at a stop in the middle | −$21.00 | **Probably TollTally** | It sees the whole ride (New Gloucester to York, $16.20). I have two separate plazas ($2.85 each) |
| F | Texas SH 130, September and October | +$21.01 | **TollTally** | See below |
| G | Florida, Truck 037 | −$12.00 | **TollTally** | The API gave me $0. The bridge publishes $8 and $4 for 3 axles ([rates](https://mid-bay.com/toll-information/)) |
| H | One plaza charged 5 times in 20 seconds, Truck 039 | +$6.00 | **TollTally** | No truck can do that. The API repeated the toll, and I kept the repeats |
| I | Illinois night price | −$3.80 | **Not provable** | The discount ends at 6:00. My time is 5:59, TollTally's is 6:00: a few seconds decide |
| J | The same money, split differently | −$0.01 | **Both** | One ride cut at a stop, or a toll just before or after midnight |
| K | 19 days with a small toll on one side only | −$20.78 | **Not proven** | Ramps and side roads, mostly under $5, with no pattern |
| | One toll I couldn't name, and rounding | −$3.12 | | |
| | **Total** | **+$160.97** | | |

### SH 130: the API uses today's price, not the price on the day

My $13.88 and $30.32 are exactly the 3-axle prices SH 130 publishes now ([rates](https://mysh130.com/traveler-info/toll-rates/)). Every trip before November costs 5.8% less in TollTally ($13.12 and $28.66), and from 13 November we agree. So the price went up in November. TollTally priced each trip when it happened; I priced all three months in December.

This matters beyond $21: **pricing old GPS again gives today's prices.** To check old bills, trips must be priced close to the day they happened, or the old price kept.

## Where I was wrong

| | Effect on my total | Why it isn't changed yet |
|---|---|---|
| Repeated toll at Kennebunk (H) | $6.00 too high | A small rule can fix it: the same plaza again within seconds counts once |
| SH 130 price (F) | $21.01 too high | The API has no setting for the price on a past date |
| Florida at $0 (G) | $12.00 too low | Needs a new API call, to see if it still says $0 |
| Maine rides cut at a stop (E) | $21.00 too low | Needs new API calls with the trips joined |
| **Together** | **about $6 too low** | 0.01% of the total |

I had also explained three trucks wrongly, and this check corrected that:

| Truck | Gap | What I had written | What it really is |
|---|---|---|---|
| 042 | −$60 | A trip of 452 km the API refuses | 8 Missing GPS tolls on 14 October ($59.03). The refused trip cost nothing: TollTally has no toll there either |
| 037 | −$30 | A refused trip on 2 December | 4 Missing GPS tolls ($17.95) and the Florida $0 ($12.00) |
| 076 and 029 | −$75 and −$44 | Not explained | Missing GPS tolls on 14 October ($72.56 and $50.24), less a few small ones |

## Where TollTally's screens are wrong

| What | Proof |
|---|---|
| **The Transactions table hides 39 tolls ($442) and repeats others in their place** | Its counter says 7,255 rows. Reading every page twice, with 200 and with 100 rows a page, gives 7,216 different tolls. Searching for one truck shows the missing ones: Truck 075 at Pax on 9 October, for example. The other trucks' missing tolls fit its own daily chart |
| **Sorting makes it much worse** | Sorted by transaction ID, the same 37 pages show only 822 different tolls |
| **The Units page shows too little for express lanes** | $587 there, $1,045 in its own Transactions. Truck 008 shows $0.00 but has 7 express tolls worth $89.89 |
| **The search keeps the old page number** | Search for a truck from page 2, and a truck with one page of tolls looks empty |

I first thought the 39 hidden tolls were missing from TollTally. They aren't: its totals include them. Only the table doesn't show them.

## Express lanes

121 tolls have the same truck, day and price on both sides. I have 9 that TollTally doesn't, and it has 10 that I don't. The only big one is **Truck 045 on I-66, $127.98**. I don't trust that price: these lanes change price all day, the API's range for the ride is $16.50 to $398.80, and the truck drove at 4:44 in the morning. It only counts when the express switch is on.

## What we may both get wrong

Both use the same TollGuru engine, so agreeing doesn't prove a price is right.

- **Truck height.** In Ohio, Pennsylvania and New York, both use the price for low trucks when no height is given. With normal height, three months would cost about $7,000 more (`docs/tolltally-improvements.md`).
- **Eastgate, Ohio.** Both charge trucks going east, where the Turnpike charges nothing: 43 tolls, $280.75 in mine.
- **The same plaza twice within 3 minutes.** It happens 28 times in mine, mostly at I-57/147th St in Illinois, and TollTally has nearly all of them too. I haven't proven whether the truck really pays twice.

Only a real toll bill can settle these.

## Run it again

```
python -m scripts.compare_tolltally_tolls
```

It makes no API calls. It compares my database with what I read from TollTally on 17 December, saved in `docs/tolltally-tolls-2026-12-17.json`, and prints `results/tolltally_tolls_check.md`. The comparison by day and by truck is in `docs/dashboard-vs-tolltally.md`.
