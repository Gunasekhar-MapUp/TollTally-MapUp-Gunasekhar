# How I'd make TollTally better: my top 5

Ranked from most to least valuable. The numbers come from TollTally's screens (read on 11, 13 and 14 Dec 2026), my own run over the same fleet (71 trucks, 3 Sep to 2 Dec 2026, 7,151 tolls), and the toll agencies' own published fares (read on 16 Dec).

| # | Idea | Proof in one line | Who feels it | Effort (my guess) |
|---|---|---|---|---|
| 1 | Ask for the truck's height, and warn when it's unknown | Ohio, Pennsylvania and New York charge more for tall trucks. Sending a height raises this fleet's bill by about **$7,000 (11%)** | Finance, anyone checking bills | Medium |
| 2 | Show one total for a period, to the cent, on every screen | Two screens differ by **$1,055** for the same trucks and dates | Finance, fleet manager | Medium |
| 3 | Fix the paging on the Units page | 14 of 67 trucks never appear, and 14 appear twice | Fleet manager, anyone with over 50 trucks | Small |
| 4 | Stop charging Eastgate (Ohio) to eastbound trucks | 43 tolls that don't exist, $280.75 | Finance, drivers being paid back | Small |
| 5 | Make the charts use the time zone in the filter | 17% of tolls fall on a different day in US Central than in UTC | Anyone closing a day or a month | Small to medium |

Ideas 1 and 4 are about price accuracy, the thing TollTally sells. I put 4 lower because it's one plaza, while 1 affects three states.

---

## 1. Ask for the truck's height, and warn when it's unknown

**The problem.** The turnpikes in Ohio, Pennsylvania and New York set their prices by axles **and height**. A vehicle of 7'6" or more over its first two axles pays more than a low one with the same axles. The height of all 71 trucks in the vehicle data is `0`, which means unknown. The price then comes out as if every truck were **low**, and nothing on the screen says a guess was made.

**Proof.**
- I sent the same trips to the API again with one change, a height of 13.5 ft. Both prices match the agencies' own published fares to the cent:

  | Trip | Truck | Without height | Official, low | With height | Official, tall |
  |---|---|---|---|---|---|
  | Ohio: N. Ridgeville → Swanton | 3 axles | $15.50 | $15.50 | **$18.50** | $18.50 |
  | Ohio: Eastgate | 5 axles | $8.00 | $8.00 | **$9.25** | $9.25 |
  | Pennsylvania: Warrendale → Breezewood | 5 axles | $49.79 | $49.79 | **$79.64** | $79.64 |
  | New York: Fultonville → Syracuse I-481 | 3 axles | $6.86 | $6.86 | **$15.11** | $15.11 |

  Official fares: [Ohio](https://www.ohioturnpike.org/truckers/fare-calculator), [Pennsylvania](https://www.paturnpike.com/toll-calculator) (entry at Cranberry, the interchange before the Warrendale plaza), [New York](https://thruway.ny.gov/travelers/toll-schedules).
- So **the engine already knows the right price**. It only needs the height.
- All 428 of my Ohio tolls match the low-vehicle fare, across 91 different plaza and truck-type combinations.
- TollTally shows the same low prices. On the 5 vehicle-days I checked toll by toll, Truck 073 paid $15.50 in Ohio, and Truck 033 paid $8.00 at Eastgate.
- A highway tractor is far taller than 7'6". One of the units is an International LT625, for example.
- Reproduce it: `python -m scripts.height_test` (the 11 trips, with and without height) and `python -m scripts.check_ohio_prices` (all Ohio tolls against the official fares in `docs/ohio-turnpike-fares-2026-12-16.json`).

**Who it affects, and how much.** The finance team. If these trucks are tall, three months of tolls cost about **$7,000 more than predicted, 11% of the whole fleet's bill**:

| Road | Predicted | If tall | Difference |
|---|---|---|---|
| Pennsylvania Turnpike | $11,065 | $15,781 | **+$4,715** (43%) |
| New York Thruway, 3-axle trucks | $1,174 | $2,588 | **+$1,414** (120%) |
| Ohio Turnpike | $4,983 | $5,848 | **+$864** (17%) |

Every correct invoice from these roads would look like an overcharge, so people would dispute bills that are right.

**What I'd change.**
1. Add height to Vehicle Settings, and fill it in from the make and model where TollTally already knows them.
2. When height is unknown, assume **tall** for trucks with 3 or more axles, not low.
3. Mark any toll priced on an assumption: "height not set, assumed tall".

**How I'd know it worked.** Compare with real invoices from these three roads: the share of tolls that match to the cent should go from about 0% to nearly 100% for tall trucks. I'd also track the share of vehicles with a height set (0 of 71 in this data).

**What I haven't checked.** I don't have a real invoice or the trucks' real heights. The totals use the change I measured on 11 trips and apply it to the fleet's other tolls on the same roads. On the other roads in those trips, such as New Jersey, Massachusetts, Indiana and West Virginia, height changed nothing.

---

## 2. One total for a period, to the cent, on every screen

**The problem.** TollTally gives two different answers to its most important question: what did my fleet pay?

**Proof** (3 Sep to 2 Dec, the same 67 vehicles):

| Where | Total (Min) |
|---|---|
| Dashboard: the daily chart added up, which matches the tiles | **$68,031.78** |
| Units page: all 67 vehicles added up | **$66,977** |
| Difference | **$1,055** |

- **The cause: express lanes.** The dashboard adds them and the Units page doesn't. TollTally's own Transactions page has 131 of them, $1,045.04 in all, and the rest is rounding (`JUSTIFICATION.md`).
- Rounding alone can't explain it. Vehicle totals are rounded to whole dollars, which is at most about $34 over 67 vehicles.
- My own total is $66,744.19, within 0.3% of the Units page.
- The rounding also hides the problem. Totals of $10 or more are rounded but still shown with ".00", so they look exact. Truck 073 on 16 Oct shows **$77.00** when its tolls add up to **$77.23**. The dashboard tile says "$68K".
- Steps to see it: set both pages to 3 Sep–2 Dec, read the cost tile, then add up the Min column on the Units page with **all** rows showing (see idea 3).

**Who it affects, and how much.** Finance, every month. The $1,055 gap is bigger than the whole three-month bill of 48 of the 67 trucks. Nobody can close the books on two numbers, and once a customer notices, they trust neither.

**What I'd change.**
1. Compute every total with one shared query, so the screens can't drift apart.
2. Don't write a rounded amount as if it were exact: show "$77", not "$77.00", with the exact amount on hover and in the export. My dashboard does this.
3. If two screens count different things on purpose (express lanes, tolls added for missing GPS), say so next to the number.

**How I'd know it worked.** An automatic check that compares the dashboard, Units and Transactions totals for the same filter every night. The target is $0.00 difference. I built the same check for my own project (`scripts/check_numbers.py`: database, API and CSV, 9 of 9 equal).

---

## 3. Fix the paging on the Units page

**The problem.** When a fleet has more than one page of trucks, some trucks show up twice and others never.

**Proof** (14 Dec, 67 vehicles, 50 rows per page, default sort):
- Page 2 repeated **14** trucks from page 1.
- **14 other trucks never appeared**: 002, 009, 010, 014, 016, 021, 024, 026, 041, 050, 059, 066, 067 and 072. Together they're $2,549 of tolls.
- Adding up the two pages gives **$86,464**. The real total is **$66,977**, so it's **29% too high**.
- **The Transactions page has the same problem.** Its counter says 7,255 tolls, but all its pages together show 7,216: 39 tolls ($442) never appear. Sorted by transaction ID, they show only 822.
- Sorting the Units page by Unit ID fixes it there. That points to the cause: the default sort has ties, and the order of tied rows changes between requests.

**Who it affects, and how much.** Any customer with more than 50 trucks. A fleet manager looking for Truck 067 ($428) would think it had no tolls.

**What I'd change.** Add the unit ID as the last sort key on every paged list. It's one line per query. I use the same rule in my API (`api/src/bin/trips.rs` sorts by the chosen column, then `_id`).

**How I'd know it worked.** A test that reads every page of every list and checks that each row appears exactly once. The target is 0 repeated and 0 missing.

---

## 4. Stop charging Eastgate to eastbound trucks

**The problem.** Since April 2024, the Ohio Turnpike's Eastgate plaza (milepost 239, at the Pennsylvania line) charges **westbound traffic only**. The toll engine still charges it in both directions.

**Proof.**
- The Turnpike says customers traveling eastbound aren't charged at Eastgate ([source](https://www.ohioturnpike.org/about-us/toll-collection-system-modernization)), and its fare calculator agrees today. A 5-axle truck:

  | Westbound, 239 → 232: $9.25 | Eastbound, 232 → 239: $0.00 |
  |---|---|
  | ![Westbound fare](img/ohio-eastgate-westbound.jpg) | ![Eastbound fare](img/ohio-eastgate-eastbound.jpg) |

- From the GPS direction, **43 of my 91 Eastgate tolls are eastbound**, on 29 trucks: **$280.75 tag, up to $434.75**. Each of those trucks should pay $0 there.
- TollTally shows the charge too: Truck 058 on 13 Sep ($5.25) and Truck 033 on 2 Dec ($8.00). Both were driving east, and paid the Gateway toll in Pennsylvania 3 minutes later.
- The other one-way plazas I checked (Gateway, JFK Highway, Cuomo, Newburgh–Beacon and Delaware Memorial) are only charged in one direction. So this looks like one out-of-date rule, not a general fault.

**Who it affects, and how much.** Drivers paid back for a toll they never paid, customers billed for it, and finance looking for it on an invoice. For this fleet it's about $280 in three months, or $1,100 a year. Every TollTally and TollGuru customer who drives from Ohio to Pennsylvania on the Turnpike gets it too.

**What I'd change.** Set Eastgate to westbound only. Then keep a direction for every barrier plaza, and check the list whenever an agency changes its rules.

**How I'd know it worked.** Re-price these 43 trips: Eastgate should be $0 on all of them, and unchanged on the 48 westbound ones. After that, a small set of known trips per agency, re-priced every week against the agency's own calculator, would catch the next change.

---

## 5. Make the charts use the time zone in the filter

**The problem.** The filter says **US Central**, but the daily charts follow **UTC** days.

**Proof.**
- For 91 days, I grouped my tolls both ways and compared the daily counts with TollTally's chart. Grouped by UTC day, 17 days match exactly. Grouped by Central day, only 2 do. The count gaps add up to 221 tolls against 817.
- It isn't a detail: **1,237 of my 7,151 tolls (17%, $12,040) fall on a different day** in Central than in UTC. The median day's cost changes by $75. 31 Oct changes most: $819 in UTC, $495 in Central.
- A one-day filter shows **two days** on the charts. For 16 Oct, they show 16 Oct ($1,415.59) and 17 Oct ($1,064.62).
- The label says "UTC-06:00" for a date in October, when Chicago is UTC-5.

**Who it affects, and how much.** Anyone who closes a day, a week or a month: dispatchers checking yesterday, and finance at month end. Tolls from the evening are counted on the next day.

**What I'd change.** Group the charts by the filter's time zone, and take the offset from the date (so daylight saving is right). Show the time zone on the chart itself.

**How I'd know it worked.** With a one-day filter, the chart shows one day, and it equals the tile. Switching the time zone changes both together.

---

## Also worth fixing

- **"Missing GPS" tolls don't say how sure they are.** TollTally filled in $34 for Truck 068 across a 16.5-hour gap. When I hid the same hours on 10 normal truck-days, filling them this way got only 3 of 34 tolls right. Gaps up to 30 minutes are fine (50 of 50). Long ones should be marked "estimated" (`docs/bonus-gps-gaps.md`).
- **Min and Max without a "likely" number.** The Units page says $66,977 to $93,145 for the same three months, a $26,168 range. Tags make the difference: 45% of the gap is the Pennsylvania Turnpike alone. Knowing which tag each truck carries would turn the range into one number, and show what a missing tag costs.
- **A trip is a run of tolls, not a drive.** Truck 073's 2 drives on 16 Oct are 7 trips in TollTally, which makes it harder to charge tolls to a load. Nothing in the app explains the rule.
- **The tile and the chart disagree.** For 16 Oct, the tile says 147 tolls and the chart says 149.
- **Scrolling over the dashboard map zooms it** instead of moving down the page.

## One I took back

On Day 1, I thought charging N. Ridgeville → **Swanton** and then **Westgate** was a mistake, because the GPS showed Truck 073 never left the road. **TollTally is right.** In 2024 the Turnpike opened a toll plaza on the main road at Swanton (milepost 49), where the ticket section now ends, and trucks with a tag pass it at full speed. Checking it is how I found ideas 1 and 4.
