# My results vs TollTally

Written by `scripts/tolltally_check.py` on 13 Dec 2026 from MongoDB, with no API calls. TollTally's numbers were read from its dashboard with the date filter in UTC. Its totals of $10 or more are rounded to the dollar on screen, so I compare against exact sums of its rows.

Mismatches found by the script (Part A, toll by toll):

- None: every TollTally row matches one of my tolls, at the same tag, min and max.

## Short version

**The 5 vehicle-days match toll for toll.** All 28 TollTally rows match one of my tolls, at the same plaza and the same tag, Min and Max. TollTally's times are 1 s to 51 s later than mine, apart from Truck 073's Portage exit (+217 s; the truck stood at the plaza). Per vehicle-day the totals are equal to the cent, including Truck 047's Min of $48.45 (tag $48.50). Trip counts differ by design: TollTally's trips are runs of tolls, and mine are drives between stops.

**October is 1.6% lower in mine:** 2,965 tolls and $28,160.86 Min against TollTally's 3,018 and $28,608.42, with the same 59 vehicles. Days go both ways (from -$221 to +$148). What I can explain:

| Difference | Cause | How I know |
|---|---|---|
| Truck 068: 73 tolls in TollTally, 70 in mine; tag -$34.00, max -$46.00 | TollTally's **Missing GPS** tolls: it adds tolls where the GPS has a gap. Mine only has tolls the API finds in the GPS | The difference is exactly TollTally's 3 Missing GPS rows: $24.00 + $10.00 tag, $36.00 + $10.00 max, and the express-only $7.14 isn't counted. My 70 tolls match its 70 GPS transactions to the cent |
| Truck 068 express lanes: TollTally $12.89, mine 2 rows with no price | I keep express-lane tolls separate and don't count them (same as TollTally), but my parser doesn't save their price | The two saved responses price them at $2.73 and $3.02 tag (I-95 Express Toll Lanes, MD). $2.73 + $3.02 + TollTally's Missing GPS $7.14 = $12.89 |
| Truck 042 (`954003362843750`) about -$59 | Likely one of my 3 refused trips: 23 Oct, 452 km, `500 ROUTING_ERROR` | That trip has no tolls in mine. I retried it on 13 Dec and the API refused it again with the same error |
| Other days and trucks (Truck 076 is -$70) | Not known yet | I'd need TollTally's per-truck numbers (or its Missing GPS tab) for the days that differ most: 13 Oct (-$221), 21 Oct (-$156), 10 Oct (+$148), 22 Oct (+$148), 31 Oct (+$115). Days where mine is higher can't be Missing GPS |
| Daily totals by trip day vs toll time | The dashboard and `daily_summary.csv` put a trip's tolls on the day the trip starts; TollTally uses the toll's own time | In October, 13 tolls ($118 tag) are on a different day depending on the rule. This report uses toll time, like TollTally |

**The patterns you asked about are the same in mine**, because both come from the same API:
- **Swanton exit, then Westgate (Trucks 073, 047).** It's in mine on both days. Fleet-wide, 50 of my 57 Ohio Turnpike tickets that exit at Swanton are followed by a Westgate toll within 2 hours. In 45 of those 50, the GPS never drops below 76 km/h within 10 minutes of the "exit", so the truck didn't leave the turnpike. It looks like how the API models the turnpike's west end (a ticket to Swanton, then the Westgate barrier), not a real exit. Whether the two add up to the real fare, I can't check from my data: a question for the team.
- **Eastgate with no Ohio Turnpike entry (Trucks 058, 033).** It's in mine too, and the GPS explains it. Truck 058 was parked near Austintown, OH (41.13, -80.77) from 13:25 to 14:03 UTC, and Truck 033 near North Lima, OH (40.96, -80.66) from 06:15 to 07:03 UTC. Each then drove the few kilometres to the turnpike next to the Pennsylvania line, and paid only the Eastgate barrier. So no ticket is missing. Fleet-wide, 56 of my 91 Eastgate tolls have no Ohio ticket in the 4 hours before.
- **A 7.5-hour T 291 → New Stanton ticket (Truck 068, 9 Nov).** Mine is the same: in 09:01:59, out 16:31:59 UTC (TollTally +4 s and +51 s). The GPS shows three long stops on the turnpike: 108 min (40.19, -76.01), 21 min (40.21, -77.22) and 258 min (40.09, -77.86). My Day 2 rule cut the day into 3 trips there, and my toll-aware join puts them back together (`parts: 3`), which is why I get the one ticket and not three broken ones.

**What my code does (your point 4):**
- **Min ≠ Tag.** I save tag, cash and plate for every toll. My `toll_cost` is **tag**, as the team asked, and this check works out TollTally's Min (the lowest of the three) from the saved prices. It matches everywhere: $48.45 for Truck 047 on 22 Oct, and $568.02 for its October. The dashboard shows tag and max, not min.
- **Express lanes.** They're kept separate (`express_lane: true`) and never counted, like TollTally. But their price isn't saved (see above).
- **UTC days.** All times are UTC. A trip belongs to the UTC day it starts, and its tolls go with it. TollTally puts each toll on its own UTC day, so tolls near midnight can land on different days.

**Vehicle-days not run (your point 3):** none. Every vehicle-day from 3 Sep to 3 Dec has been through the pipeline. 6 trips were refused by the API. I retried them on 13 Dec (6 calls): 3 went through, all with no tolls, so no total changed. 3 are still refused with the same `500 ROUTING_ERROR`: 17 Sep (2 km), 23 Oct (Truck 042, 452 km) and 2 Dec (1.2 km).

# The details

## Per vehicle-day totals

Mine are summed two ways: by the UTC day of each toll (TollTally's rule) and over my trips that start that day (my rule: `date`, as in `results/daily_summary.csv`). For these 5 days they're the same.

| Vehicle-day | Tolls (TT / mine) | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) | Mine by trip day (tolls, tag) | Trips (TT / mine) |
|---|---|---|---|---|---|---|
| Truck 073, 2026-10-16 | 14 / 14 | $77.23 / $77.23 (same) | $77.23 / $77.23 (same) | $103.36 / $103.36 (same) | 14, $77.23 | 7 / 2 |
| Truck 047, 2026-10-22 | 5 / 5 | $48.50 / $48.50 (same) | $48.45 / $48.45 (same) | $59.75 / $59.75 (same) | 5, $48.50 | 3 / 6 |
| Truck 068, 2026-11-09 | 3 / 3 | $90.08 / $90.08 (same) | $90.08 / $90.08 (same) | $180.16 / $180.16 (same) | 3, $90.08 | 2 / 2 |
| Truck 058, 2026-09-13 | 3 / 3 | $64.90 / $64.90 (same) | $64.90 / $64.90 (same) | $128.31 / $128.31 (same) | 3, $64.90 | 2 / 1 |
| Truck 033, 2026-12-02 | 3 / 3 | $89.36 / $89.36 (same) | $89.36 / $89.36 (same) | $175.61 / $175.61 (same) | 3, $89.36 | 2 / 3 |
| **Total** | 28 / 28 | $370.07 / $370.07 | $370.02 / $370.02 | $647.19 / $647.19 | | |

## Part A: 5 vehicle-days, toll by toll

I match each TollTally row to my toll nearest in time (the exit time for a ticket), within 10 minutes. Time = TollTally minus mine.

### Truck 073 (`911519658998044`), 2026-10-16

| TollTally | Mine | Time | Entry time | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) |
|---|---|---|---|---|---|---|
| 28 Fultonville → 34A Syracuse I-481 | 28 - Fultonville → 34A - Syracuse I-481 | +15 s | +22 s | 6.86 / 6.86 | 6.86 / 6.86 | 12.01 / 12.01 |
| 34A Syracuse I-481 | 34A - Syracuse I-481 | +16 s |  | 0.17 / 0.17 | 0.17 / 0.17 | 0.30 / 0.30 |
| 35 Syracuse E. | 35 - Syracuse E. | +17 s |  | 0.29 / 0.29 | 0.29 / 0.29 | 0.51 / 0.51 |
| 36 Syracuse I-81 → 39 Syracuse W. I-690 | 36 - Syracuse I-81 → 39 - Syracuse W. I-690 | +17 s | +15 s | 0.48 / 0.48 | 0.48 / 0.48 | 0.84 / 0.84 |
| 39 Syracuse W. I-690 → 44 Canandaigua | 39 - Syracuse W. I-690 → 44 - Canandaigua | +19 s | +18 s | 4.19 / 4.19 | 4.19 / 4.19 | 7.33 / 7.33 |
| 44 Canandaigua | 44 - Canandaigua | +23 s |  | 0.28 / 0.28 | 0.28 / 0.28 | 0.49 / 0.49 |
| 45 Rochester E. I-490 | 45 - Rochester E. I-490 | +20 s |  | 0.83 / 0.83 | 0.83 / 0.83 | 1.46 / 1.46 |
| 46 Rochester I-390 | 46 - Rochester I-390 | +20 s |  | 1.17 / 1.17 | 1.17 / 1.17 | 2.05 / 2.05 |
| 47 Leroy I-490 → 50 Buffalo I-290 | 47 - Leroy I-490 → 50 - Buffalo I-290 | +29 s | +22 s | 3.04 / 3.04 | 3.04 / 3.04 | 5.31 / 5.31 |
| 55 Lackawanna Toll → 61 Ripley | 55 - Lackawanna Toll → 61 - Ripley | +29 s | +27 s | 4.84 / 4.84 | 4.84 / 4.84 | 8.46 / 8.46 |
| 151 N.Ridgeville-Cleveland → 49 Swanton | 151 - N.Ridgeville-Cleveland → 49 - Swanton | +13 s | +19 s | 15.50 / 15.50 | 15.50 / 15.50 | 22.50 / 22.50 |
| 4 Westgate | 4 - Westgate | +17 s |  | 4.25 / 4.25 | 4.25 / 4.25 | 6.75 / 6.75 |
| 153 Eastpoint → 24 Portage | 153 - Eastpoint → 24 - Portage | +217 s | +64 s | 30.58 / 30.58 | 30.58 / 30.58 | 30.60 / 30.60 |
| 41 163rd St Mainline | 41 - 163rd St Mainline | +31 s |  | 4.75 / 4.75 | 4.75 / 4.75 | 4.75 / 4.75 |

14 of 14 TollTally rows matched; 0 extra in mine.

### Truck 047 (`912185636015850`), 2026-10-22

| TollTally | Mine | Time | Entry time | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) |
|---|---|---|---|---|---|---|
| 180 Akron → 49 Swanton | 180 - Akron → 49 - Swanton | +11 s | +14 s | 19.00 / 19.00 | 19.00 / 19.00 | 27.75 / 27.75 |
| 4 Westgate | 4 - Westgate | +7 s |  | 4.25 / 4.25 | 4.25 / 4.25 | 6.75 / 6.75 |
| 153 Eastpoint → 72 South Bend West | 153 - Eastpoint → 72 - South Bend West | +16 s | +13 s | 16.95 / 16.95 | 16.90 / 16.90 | 16.95 / 16.95 |
| 41 163rd St Mainline | 41 - 163rd St Mainline | +7 s |  | 4.75 / 4.75 | 4.75 / 4.75 | 4.75 / 4.75 |
| 38 U.S. 12-20, 95th St | 38 - U.S. 12-20, 95th St | +5 s |  | 3.55 / 3.55 | 3.55 / 3.55 | 3.55 / 3.55 |

5 of 5 TollTally rows matched; 0 extra in mine.

### Truck 068 (`912774373085976`), 2026-11-09

| TollTally | Mine | Time | Entry time | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) |
|---|---|---|---|---|---|---|
| T 313 | T 313 | +1 s |  | 4.30 / 4.30 | 4.30 / 4.30 | 8.60 / 8.60 |
| T 310 | T 310 | +3 s |  | 5.40 / 5.40 | 5.40 / 5.40 | 10.80 / 10.80 |
| T 291 → 75 New Stanton | T 291 → 75 - New Stanton | +51 s | +4 s | 80.38 / 80.38 | 80.38 / 80.38 | 160.76 / 160.76 |

3 of 3 TollTally rows matched; 0 extra in mine.

### Truck 058 (`920518519499038`), 2026-09-13

| TollTally | Mine | Time | Entry time | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) |
|---|---|---|---|---|---|---|
| 239 Eastgate | 239 - Eastgate | +1 s |  | 5.25 / 5.25 | 5.25 / 5.25 | 8.25 / 8.25 |
| 2 Gateway | 2 - Gateway | +2 s |  | 15.84 / 15.84 | 15.84 / 15.84 | 32.44 / 32.44 |
| 30 Warrendale → 226 Carlisle | 30 - Warrendale → 226 - Carlisle | +43 s | +4 s | 43.81 / 43.81 | 43.81 / 43.81 | 87.62 / 87.62 |

3 of 3 TollTally rows matched; 0 extra in mine.

### Truck 033 (`901286213253844`), 2026-12-02

| TollTally | Mine | Time | Entry time | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) |
|---|---|---|---|---|---|---|
| 239 Eastgate | 239 - Eastgate | +1 s |  | 8.00 / 8.00 | 8.00 / 8.00 | 12.25 / 12.25 |
| 2 Gateway | 2 - Gateway | +3 s |  | 31.57 / 31.57 | 31.57 / 31.57 | 63.78 / 63.78 |
| 30 Warrendale → 161 Breezewood | 30 - Warrendale → 161 - Breezewood | +41 s | -1 s | 49.79 / 49.79 | 49.79 / 49.79 | 99.58 / 99.58 |

3 of 3 TollTally rows matched; 0 extra in mine.

## Part B: October 2026 (UTC)

| | TollTally | Mine, by toll time | Mine, by trip day (dashboard) |
|---|---|---|---|
| Vehicles with tolls | 59 | 59 | |
| Tolls | 3,018 | 2,965 (-53) | 2,952 |
| Min | $28,608.42 | $28,160.86 (-447.56) | $28,042.83 |
| Tag | | $28,162.29 (-446.13 vs TT's Min/Tag) | $28,044.26 |
| Max | | $39,392.23 | $39,240.31 |
| Trips | about 1.38K (runs of tolls) | | 3,906 drives, 1,019 with tolls |
| Express-lane rows (not counted) | | 62 | |

### October, day by day (by toll time, UTC)

| Day | Min (TT / mine) | Diff | Tolls (TT / mine) | Diff |
|---|---|---|---|---|
| 10-01 | $621.78 / $655.90 | +34.12 | 92 / 90 | -2 |
| 10-02 | $815.43 / $807.14 | -8.29 | 80 / 77 | -3 |
| 10-03 | $387.03 / $380.03 | -7.00 | 47 / 46 | -1 |
| 10-04 | $283.98 / $272.01 | -11.97 | 40 / 38 | -2 |
| 10-05 | $708.30 / $680.43 | -27.87 | 71 / 71 | +0 |
| 10-06 | $930.10 / $887.83 | -42.27 | 103 / 102 | -1 |
| 10-07 | $765.21 / $699.09 | -66.12 | 89 / 90 | +1 |
| 10-08 | $673.29 / $724.03 | +50.74 | 70 / 69 | -1 |
| 10-09 | $1,510.98 / $1,436.06 | -74.92 | 211 / 210 | -1 |
| 10-10 | $688.92 / $836.94 | +148.02 | 75 / 78 | +3 |
| 10-11 | $687.82 / $674.95 | -12.87 | 83 / 81 | -2 |
| 10-12 | $672.20 / $680.08 | +7.88 | 73 / 74 | +1 |
| 10-13 | $1,018.46 / $797.43 | -221.03 | 145 / 142 | -3 |
| 10-14 | $972.58 / $924.16 | -48.42 | 82 / 68 | -14 |
| 10-15 | $1,812.38 / $1,790.69 | -21.69 | 121 / 120 | -1 |
| 10-16 | $1,415.59 / $1,450.53 | +34.94 | 149 / 153 | +4 |
| 10-17 | $1,064.62 / $1,084.52 | +19.90 | 71 / 72 | +1 |
| 10-18 | $414.86 / $390.80 | -24.06 | 51 / 49 | -2 |
| 10-19 | $840.65 / $794.35 | -46.30 | 110 / 106 | -4 |
| 10-20 | $774.22 / $731.82 | -42.40 | 82 / 80 | -2 |
| 10-21 | $1,334.07 / $1,177.94 | -156.13 | 117 / 113 | -4 |
| 10-22 | $1,208.07 / $1,356.05 | +147.98 | 139 / 142 | +3 |
| 10-23 | $1,074.88 / $1,089.92 | +15.04 | 135 / 138 | +3 |
| 10-24 | $1,452.72 / $1,419.01 | -33.71 | 127 / 125 | -2 |
| 10-25 | $511.84 / $547.55 | +35.71 | 71 / 62 | -9 |
| 10-26 | $499.88 / $445.69 | -54.19 | 70 / 65 | -5 |
| 10-27 | $1,117.09 / $1,063.76 | -53.33 | 98 / 99 | +1 |
| 10-28 | $1,098.26 / $1,115.24 | +16.98 | 96 / 93 | -3 |
| 10-29 | $843.06 / $798.61 | -44.45 | 116 / 112 | -4 |
| 10-30 | $1,705.72 / $1,629.09 | -76.63 | 135 / 129 | -6 |
| 10-31 | $704.43 / $819.21 | +114.78 | 69 / 71 | +2 |

### October, per vehicle (by toll time)

| Vehicle | Tolls (TT / mine) | Tag (TT / mine) | Min (TT / mine) | Max (TT / mine) | Express (TT $ / my rows) | Trips (TT / mine) |
|---|---|---|---|---|---|---|
| Truck 073 (`911519658998044`) | 36 / 36 | $210.03 / $210.03 (same) | $210.03 / $210.03 (same) | $242.16 / $242.16 (same) | $0.00 / 0 | 11 / 27 |
| Truck 047 (`912185636015850`) | 71 / 71 | $568.07 / $568.07 (same) | $568.02 / $568.02 (same) | $772.10 / $772.10 (same) | $0.00 / 0 | 33 / 97 |
| Truck 068 (`912774373085976`) | 73 / 70 | $1,362.78 / $1,328.78 (-34.00) | $1,362.78 / $1,328.78 (-34.00) | $2,137.28 / $2,091.28 (-46.00) | $12.89 / 2 | 37 / 82 |
| Truck 058 (`920518519499038`) | 11 / 11 | $102.73 / $102.73 (same) | $102.73 / $102.73 (same) | $141.06 / $141.06 (same) | $0.00 / 2 | 2 / 55 |
| Truck 033 (`901286213253844`) | 0 / 0 | $0.00 / $0.00 (same) | $0.00 / $0.00 (same) | $0.00 / $0.00 (same) | $0.00 / 0 | 0 / 0 |

### October, top 5 vehicles by Min

| TollTally rank | Unit | TollTally (rounded) min / max | Mine min / max | My rank |
|---|---|---|---|---|
| 1 | Truck 088 (`924478703646033`) | $2,116 / $2,734 | $2,139.49 / $2,776.81 | 1 |
| 2 | Truck 042 (`954003362843750`) | $1,464 / $2,168 | $1,404.96 / $2,067.97 | 2 |
| 3 | Truck 076 (`931400825880302`) | $1,374 / $1,851 | $1,303.73 / $1,708.83 | 5 |
| 4 | Truck 068 (`912774373085976`) | $1,363 / $2,137 | $1,328.78 / $2,091.28 | 4 |
| 5 | Truck 087 (`975230710420972`) | $1,346 / $2,058 | $1,345.66 / $2,057.71 | 3 |

