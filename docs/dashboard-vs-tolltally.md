# My dashboard next to TollTally's

On 14 Dec 2026 I opened TollTally's dashboard (tolltally.mapup.ai) and my own (`http://localhost:8080`) side by side, for the same 67 vehicles and the whole data period, **3 Sep to 2 Dec 2026**. TollTally's date filter was in the account's time zone, US Central.

I saved what TollTally showed in `docs/tolltally-dashboard-2026-12-14.json`:
- its cost and toll count for every day;
- Min, Max and express-lane cost for every vehicle.

The daily numbers are exact: they add up to TollTally's own tiles to the cent (15 Sep–14 Dec: 6,486 tolls, $61,418.53).

`scripts/compare_tolltally_dashboard.py` compares that file with my MongoDB and writes `results/tolltally_dashboard_check.md`. It needs no API calls. The toll-by-toll check of 5 vehicle-days is in `results/tolltally_check.md`.

**On 17 Dec I compared every toll with TollTally's own toll list.** That explains every gap below, and says which side is right: `JUSTIFICATION.md`.

"Cost" below is TollTally's **Min**, the lowest of tag, cash and plate for each toll, and mine is computed the same way. My dashboard shows tag, which comes to $3.14 more over all the data.

## The numbers, side by side

| | TollTally | Mine | Difference |
|---|---|---|---|
| Vehicles with tolls | 67 | 67 | Same |
| Tolls | 7,284 | 7,151 | −133 (−1.8%) |
| Cost, TollTally's dashboard (tiles and chart) | $68,031.78 | $66,744.19 | −$1,288 (−1.9%) |
| Cost, TollTally's Units page (sum of 67 vehicles) | $66,977 | $66,744.19 | **−$233 (−0.3%)** |
| Max, Units page | $93,145 | $92,767 | −$378 (−0.4%) |
| Trips | 3.21K "toll trips" | 11,072 trips, 2,501 with tolls | Different by design (below) |
| Express lanes | $1,045.04 in its Transactions, $587.14 on its Units page | 181 tolls; 130 have a price, $1,139.67 in all | TollTally's dashboard total counts them, its Units page doesn't. Mine has a switch to count them |
| 5 vehicle-days, toll by toll | 28 tolls, $370.07 | 28 tolls, $370.07 | Same, toll for toll |

### By month

| Month | TollTally tolls | Mine | TollTally cost | Mine | Difference |
|---|---|---|---|---|---|
| September (from 3 Sep) | 1,940 | 1,904 | $16,086.28 | $15,648.33 | −2.7% |
| October | 3,018 | 2,965 | $28,608.42 | $28,160.86 | −1.6% |
| November | 2,136 | 2,095 | $21,791.72 | $21,381.72 | −1.9% |
| December (1–2 Dec) | 190 | 187 | $1,545.36 | $1,553.28 | +0.5% |

Mine is grouped by the UTC day of each toll here, because that matches TollTally's chart best (see "What I found about TollTally" below).

### By vehicle

- **31 of 67 vehicles are within $1** of TollTally, and **52 within $5**. TollTally rounds every vehicle total of $10 or more to whole dollars, so $1 is as close as its screen can show.
- By day, mine is higher on 32 days and lower on 55. The biggest single-day gaps are about $140–220, either way.

The five biggest gaps per vehicle:

| Vehicle | TollTally | Mine | Difference | Why, as far as I can tell |
|---|---|---|---|---|
| Truck 076 | $2,910 | $2,835 | −$75 | TollTally's 4 **Missing GPS** tolls on 14 Oct ($72.56), and a few small ones |
| Truck 042 | $2,952 | $2,892 | −$60 | TollTally's 8 Missing GPS tolls on 14 Oct ($59.03) |
| Truck 029 | $3,120 | $3,076 | −$44 | One Missing GPS toll on 14 Oct ($50.24), less $6.00 of Maine tolls priced another way |
| Truck 068 | $3,481 | $3,447 | −$34 | Exactly TollTally's 3 **Missing GPS** tolls in October ($34.00), tolls it adds where the GPS has a gap. This truck has no GPS for 16.5 hours on 14 Oct, and the API gives the same $34.00 when I send both ends of that gap together (`docs/bonus-gps-gaps.md`) |
| Truck 037 | $489 | $459 | −$30 | 4 Missing GPS tolls ($17.95), and two Florida tolls the API gave me at $0 ($12.00) |

## What I found about TollTally on the way

| Finding | Evidence |
|---|---|
| **The dashboard and the Units page disagree by $1,055** for the same vehicles and dates | Dashboard: $68,031.78 (tiles and daily chart). Units page, summed over all 67 vehicles: $66,977 Min. The reason: the dashboard adds **express lanes** ($1,045.04) and the Units page doesn't. The rest is rounding. Neither screen says so |
| **The daily chart doesn't follow the time-zone setting** | The filter says US Central, but the chart's days match my tolls grouped by **UTC** day far better: 17 of 91 days have the same toll count, against 2 when I group by Central day, and the count gaps add up to 221 tolls against 817 |
| **Paging on the Units page shows some trucks twice and others never** | With 50 rows per page and the default sort, page 2 repeated 14 trucks from page 1, and another 14 trucks never appeared. Sorting by Unit ID fixed it, which suggests the server pages on a sort column with ties |
| **Amounts are rounded but shown as exact** | Every vehicle total of $10 or more is a whole dollar shown with ".00", for example Truck 073 on 16 Oct: $77.00 for $77.23. The tiles round further, to "$68K" and "7.28K" |

## What's the same

- **The same screens.** An overview with a date filter, cost and toll tiles, cost and tolls by day, top vehicles, and a map of the toll plazas with nearby ones grouped; a trip list; a list of vehicles with Min and Max; and every toll with its entry, exit, time and prices.
- **The same tolls and prices.** Both come from the TollGuru API. Where both see the same GPS, they agree to the cent: 28 of 28 tolls on the 5 checked vehicle-days, and 31 of 67 vehicles over three months to the dollar.
- **The same mistakes, because of that shared engine.** In Ohio, Pennsylvania and New York, both price trucks as low vehicles when the height is unknown, and both charge eastbound trucks at Eastgate, where the Turnpike charges nothing (`docs/tolltally-improvements.md`, ideas 1 and 4).

## What's different, and why

| Difference | Why |
|---|---|
| **Trips: 3.21K vs 11,072** | TollTally's trip is a run of tolls (2 minutes before the first to 2 minutes after the last). Mine is a drive between 30-minute stops, with or without tolls, joined where a cut would split a ticket road. So I compare per vehicle and per day, not per trip (`ASSUMPTIONS.md` #7) |
| **Vehicles: 67 vs 71** | Both have 67 vehicles with tolls. My Units page also lists 1 that drove without paying a toll and 3 with no trips |
| **Which day a toll is on** | TollTally's chart puts a toll on its own (UTC) day. My dashboard puts a trip, and all its tolls, on the UTC day the trip starts, so the API, the database and `daily_summary.csv` agree (`ASSUMPTIONS.md` #12). 887 of my 7,151 tolls (12%) are on a trip that started the day before. The moves mostly cancel out: October changes by 13 tolls |
| **Min vs tag** | TollTally totals Min; mine totals tag (`ASSUMPTIONS.md` #4). The difference is $3.14 in three months |
| **Times** | Both show each toll in the plaza's own time. Mine adds the zone ("18:37 CDT") and shows UTC on hover. My trips are in UTC |
| **Express lanes** | TollTally's dashboard total includes them without saying so; its Units page leaves them out and shows $587.14 apart, though its own Transactions add up to $1,045.04. I leave them out, list them in grey with their price when the API gives one (130 of 181, $1,139.67; none for Virginia's I-95/395 and 495 lanes), and have a switch that counts them. Toll by toll, 121 are the same on both sides. The one big difference is a $127.98 toll on Virginia's I-66 that TollTally doesn't have |
| **Missing GPS tolls** | TollTally adds tolls where the GPS has a gap (the account has "include gaps" on): 29 tolls, $403.52. I only price the GPS I have |

## What I have that TollTally doesn't, and the other way round

| Only in mine | Only in TollTally |
|---|---|
| **Most expensive roads** (the Pennsylvania Turnpike: $11,065 of $66,747) | A GPS score for every transaction |
| **Tolls by hour of day**, in the plaza's local time | **Missing GPS** tolls, filled in where the GPS drops |
| **Tag savings**: $92,767 without a tag against $66,747 with one, by road and by truck, so a fleet sees what a missing tag costs | High tolls |
| **Data checks**: prices that assume low trucks, Eastgate tolls that don't exist, trips with no price, and trips after a GPS loss | Choosing which columns a table shows |
| **Cost per 100 miles** for each truck, and the change from the period before | Express-lane cost per truck |
| **Two date ranges side by side** (the Compare page): totals, daily cost, and the roads and trucks that changed most | |
| On a trip's map: a note when a trip was **joined so a ticket road isn't cut**, and when a ticket is still cut | A choice of time zone for the date filter |
| Totals in whole dollars, with the exact amount on hover and in the CSV (a rounded total is never shown as "$77.00"), and one number for each thing on every screen | Makes and models ("International LT625"). My unit names come from TollTally's Units page |
