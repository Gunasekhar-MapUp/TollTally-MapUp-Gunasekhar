# TollTally notes

On 11 Dec 2026 I did a focused pass through tolltally.mapup.ai: the dashboard, trips, transactions, units and vehicle settings. I tested everything on **Truck 073** (`911519658998044`) on **16 Oct 2026**, the same vehicle-day I chose for my first API call. I spent over an hour in it in total.

## TollTally in 3 sentences (as I'd explain it to a fleet manager)

1. TollTally takes your trucks' GPS and works out which toll plazas each truck went through and what it cost, **before the toll agency's bill arrives**.
2. It shows the cost per transaction, per trip and per truck, with tag, cash, plate and express-lane prices side by side, so you can check invoices and spot expensive trucks or routes.
3. You can filter by day or date range, search by unit, and export every table.

## The 3 screens I think matter most to a customer

| Screen | Why I think it matters |
|---|---|
| **Transactions (GPS Txns)** | This is the proof. For every toll it shows the entry and exit plaza, the times, the tag, cash and plate prices, and a GPS score. A customer needs this to check or dispute an agency bill line by line. |
| **Trips** | It groups tolls into trips with a total for each, so the cost can be charged back to a load or a customer. |
| **Units** | Toll cost per truck for any date range: where the money goes. The dashboard's "Top vehicles" is a shorter version of this. |

## What I found confusing, slow, missing or wrong

| What | Where | My proof |
|---|---|---|
| **The truck is charged as exiting the Ohio Turnpike at Swanton, but the GPS shows it never left.** A separate Westgate charge follows | Transactions, Truck 073, 16 Oct | TollTally: N. Ridgeville → Swanton $15.50 (exit 14:38 EDT), then Westgate $4.25 (15:16 EDT). The GPS: from 18:15 to 19:20 UTC (14:15–15:20 EDT) the truck drives non-stop at 112–116 km/h along I-80/90 and **never drops below 98 km/h** near Swanton. The first slowdown is at 19:22 UTC, at the Indiana Toll Road entry. Either Ohio's western section is priced this way, or one ticket was split in two. **Update:** my API call prices it the same way, so this is how the TollGuru engine models Ohio. Whether a real Ohio Turnpike bill matches is my question for the team |
| Totals of $10 or more are rounded to whole dollars but still shown with ".00", so they look exact | Units; Dashboard → Top vehicles | Truck 073 on 16 Oct shows Tag **$77.00** and Max **$103.00**, but its 7 trips add up to **$77.23** and **$103.36**. Amounts under $10 keep their cents (for example $7.62) |
| The headline dollar figure is too rounded to be useful | Dashboard → "Total Tolls from GPS" | It shows **$1K** for 16 Oct, while a chart on the same page says **$1,415.59**. The default 3-month view shows $63K |
| A one-day filter shows two days on the charts | Dashboard, date = 16 Oct, Toll cost and Toll frequency charts | The charts plot 16 Oct ($1,415.59, 149 transactions) **and** 17 Oct ($1,064.62, 71 transactions) |
| The dashboard's own numbers don't agree | Dashboard, 16 Oct | The tile says **147** Total Tolls; the chart tooltip says **149** transactions |
| The time-zone label is wrong in summer | Date filter → Specific Day → Timezone | The default reads "US Central (UTC-06:00)". On 16 Oct Chicago is UTC-5 (CDT), and Central-time trips that day show −05:00 |
| Similar labels mean different things | Dashboard tiles | "Total Tolls" (6.66K) is a **count**, but "Total Tolls from GPS" ($63K) is **dollars**. "Vehicles" shows 67, but Vehicle Settings lists 92, with no explanation |
| Data lags well behind the date range | Trips, default range 09/12–12/11 | The newest trip is from 2 Dec, 9 days before today. The banner says "Tolls will be updated in 7 hrs" |
| Slow first load | Dashboard | It was blank for about 4 s before any figures appeared |
| Scrolling the page zooms the map instead | Dashboard | When I scroll with the mouse over the map, it zooms the map instead of moving down the page |
| Clicking a menu label opens a page instead of expanding the menu | Sidebar → Trips / Transactions | I have to use the small arrow to expand it |

## What this answers from my question list

| My question | What I found in TollTally |
|---|---|
| Is it the same vehicles and dates? | Yes. `911519658998044` is "Truck 073", and its 16 Oct tolls match the GPS in time and place (see below) |
| Which time zone is a "day"? | **The user chooses it** in the date filter; the default is US Central. Trip and transaction times are shown in the **truck's local time** (−04:00 and −05:00 on the same day). The charts seem to group days differently again (the 17 Oct point above) |
| How does TollTally define a trip? | I couldn't find it written down anywhere in the app. From the data, **a trip is a run of toll events, not a GPS trip**. It starts 2 min before the first toll and ends 2 min after the last (first toll 05:03:44 → trip starts 05:01:44; last exit 06:58:07 → trip ends 07:00:07). A single toll gives a 4-minute trip. A new trip starts when the truck **leaves a toll road and gets back on**: the shortest gap I saw was 5 min 17 s (left Syracuse W. at 06:58:07, re-entered at 07:03:24). Gaps of about 9.5 min between gantries on the same road did **not** split a trip. There's no minimum distance |
| Tag (min) or cash (max)? | Both are always shown, Tag/Min first. **Min = tag** price in every row I checked. **Max = the higher of cash and plate**. "Top vehicles" is sorted by Max. The chart total ($1,415.59) is closer to the Min sum (about $1.35K) than to the Max sum (about $1.64K), but the rounding means I can't be sure |

## My reference result: Truck 073 (`911519658998044`) on 16 Oct 2026

TollTally shows **7 trips, 14 transactions, $77.23 tag (min), $103.36 max**. I've added the times in UTC so I can compare them with the GPS.

| Road | Entry → exit | Local time | UTC | Tag | What the GPS shows at that time |
|---|---|---|---|---|---|
| NY Thruway (10 gantry transactions) | Fultonville → Syracuse → Rochester → Buffalo → Lackawanna → Ripley | 05:03–10:04 EDT | 09:03–14:04 | $21.21 | Driving west across NY ✓ |
| Ohio Turnpike (ticket) | N. Ridgeville-Cleveland → Swanton | 13:09–14:38 EDT | 17:09–18:38 | $15.50 | At 17:09 the truck reaches 41.38, -82.00 (N. Ridgeville) ✓. **No exit at Swanton** (see above) |
| Ohio Turnpike | Westgate | 15:16 EDT | 19:16 | $4.25 | Passes at about 115 km/h, near the Indiana line ✓ |
| Indiana Toll Road (ticket) | Eastpoint → Portage | 15:24 EDT – 16:20 CDT | 19:24–21:20 | $30.58 | Slows at 41.664, -84.849 at 19:22–19:24 ✓. Short stop at about 21:17–21:20 ✓ |
| Illinois Tollway | 163rd St plaza | 17:37 CDT | 22:37 | $4.75 | Driving near Chicago, 22:30–22:45 ✓ |
| **Sum of the rows above** | | | | **$76.29** | **$0.94 short of TollTally's $77.23 total.** Resolved by the API: its 10 Thruway tolls add up to **$22.15**, not $21.21, so I mis-added the Thruway in TollTally. With $22.15 the rows sum to exactly $77.23 (`docs/first-api-call.md`) |

My first full vehicle-day call (11 Dec, after MapUp fixed the endpoint) matches this exactly: 14 tolls, $77.23 tag, $103.36 max.
