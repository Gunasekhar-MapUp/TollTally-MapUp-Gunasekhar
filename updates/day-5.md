# Day 5: 16 Dec 2026

- **Built:** `docs/tolltally-improvements.md`, my top 5 ideas for TollTally, each with proof, who it affects, the change, and how I'd know it worked.
- **Biggest finding:** the turnpikes in Ohio, Pennsylvania and New York price by axles **and height**. The trucks' height is unknown, so they're priced as low vehicles. I sent 11 trips again with a height, and the prices moved to the official tall-truck fares. For the fleet that's about $7,000 (11%) more. TollTally shows the same low prices.
- **Second price error:** 43 tolls (29 trucks) are charged eastbound at Eastgate, where the Turnpike only charges westbound: $280.75. `python -m scripts.check_ohio_prices` shows it against the Turnpike's own fares (no API calls).
- **Took one back:** "exit at Swanton, then Westgate" isn't a TollTally mistake, as I wrote on Day 1. The ticket section really ends at Swanton since April 2024.
- **Learned:** matching TollTally toll for toll only shows we use the same engine. Checking against the agency's own prices is what found the errors.
- **Fixed in my docs:** 130 of my 181 express-lane tolls do have a price (Day 4's note says none do), and 67 trucks paid tolls, not 68.
- **Bonus, GPS gaps** (`docs/bonus-gps-gaps.md`): the API keeps every toll with up to 30 minutes of GPS missing (50 of 50), 7 of 9 at 2 hours, and 3 of 34 at 16.5 hours. 23 trucks really have a 16.5-hour gap on 7 or 14 October, so my totals miss some tolls on those days.
- **New dashboard:** a sidebar (Dashboard, Trips, Transactions, Units, Roads & states, Tag savings, Data checks), a page for each truck with tabs, filters, search, sorting and CSV export on every list, a phone layout, and a trip map that plays the drive from start to end and lights up each toll. New for a client: cost per 100 km, the change from the period before, what a missing tag costs, and a list of prices and trips to check.
- **Toll map:** the Dashboard shows all 703 toll plazas the trucks passed on a map, grouped into circles that split up as you zoom in. Its tolls and costs add up to the same totals. `/insights` has a new `by_plaza` for it.
- **Several date ranges at once:** the date filter takes as many ranges as you need (for example 1–10 Nov plus 1–3 Dec), on every page and in the exports. The API has a new `dates` parameter for it. Overlapping days count once, and the page says when chosen dates have no GPS data.
- **Express-lane switch:** optional express lanes aren't counted, because GPS can't show which lane the truck used. A switch at the top of every page now counts them: all the data goes from $66,747.33 to $67,887.00 (181 more tolls; 51 have no price). Trips without express lanes don't change. The API has `express=true` for it.
- **Whole numbers:** totals and percentages are shown without decimals, so they're quicker to read. The exact amount shows on hover and is in the CSV exports. Single toll prices and the cost per 100 km keep their cents, because rounding $1.80 to $2 would be misleading.
- **API:** `/insights` also gives cost by state and per truck, `/tolls` has search, filters and sorting, and `/trips` can list trips without a price or after a GPS loss.
- **API calls today:** 81 (11 for height, 70 for GPS gaps).
- **Not checked:** I have no real invoices and don't know the trucks' real heights.
- **Skipped:** cleaning GPS jumps.
