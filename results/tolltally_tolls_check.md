# My tolls against TollTally's toll list

Written by `python -m scripts.compare_tolltally_tolls`.

## What is in TollTally's dashboard total

| Part | Tolls | Cost (Min) |
|---|---|---|
| Normal tolls its Transactions table lists | 7,085 | $66,141.61 |
| Normal tolls the table never shows | 39 | $441.61 |
| Express lanes | 131 | $1,045.04 |
| Missing GPS | 29 | $403.52 |
| **Dashboard total** | **7,284** | **$68,031.78** |

## Normal tolls, like for like

| | Tolls | Cost (Min) |
|---|---|---|
| TollTally | 7,124 | $66,583.22 |
| Mine | 7,151 | $66,744.19 |
| Difference | +27 | +$160.97 (+0.24%) |

## Why the normal tolls differ

| Reason | Truck-days | Mine minus TollTally |
|---|---|---|
| A. TollTally lists these tolls under Missing GPS | 3 | +$132.60 |
| B. Only mine has a toll the truck had to pass | 13 | +$67.77 |
| C. TollTally charges one crossing twice or three times | 2 | −$22.95 |
| D. Maine: one through price in mine, separate plaza prices in TollTally | 7 | +$17.25 |
| E. Maine: my trip ends at a stop, so a through price is missed | 3 | −$21.00 |
| F. Texas SH 130 before November: TollTally has the price of the day, I have the new one | 9 | +$21.01 |
| G. The API gave me $0 in Florida | 1 | −$12.00 |
| H. The API charged me 5 times at one plaza in 20 seconds | 1 | +$6.00 |
| I. Illinois night price: the two clocks are seconds apart at 6:00 am | 3 | −$3.80 |
| J. The same money, cut into other pieces or on the other side of midnight | 9 | −$0.01 |
| K. Single small tolls only one side has, no pattern | 19 | −$20.78 |
| One hidden toll I could not name, and rounding | | −$3.12 |
| **Total** | **70** | **+$160.97** |

1,576 of 1,646 truck-days with tolls agree to the cent.

## Every truck-day that differs

Times are UTC.

| | Truck | Day | Gap | Only TollTally | Only mine |
|---|---|---|---|---|---|
| A | Truck 050 | 09-16 | +$6.35 |  | 08:20 39 - 83rd St Mainline $6.35 |
| A | Truck 088 | 10-13 | +$91.95 |  | 03:12 41 - 163rd St Mainline $6.35; 09:08 24 - Portage -> 153 - Eastpoint $85.60 |
| A | Truck 088 | 10-14 | +$34.30 | 01:15 41 - 163rd St Ma $8.45 | 13:41 4 - Westgate $6.25; 23:13 49 - Swanton -> 211 - Newton Falls $36.50 |
| B | Truck 002 | 09-30 | +$1.80 |  | 22:32 322 - Mittel Drive Mainline $0.80; 22:33 324 - Hamilton Lakes Boulevard Mainline $1.00 |
| B | Truck 012 | 10-07 | +$1.80 |  | 16:56 324 - Hamilton Lakes Boulevard Mainline $1.00; 16:58 320 - Lively Boulevard Mainline $0.80 |
| B | Truck 022 | 09-04 | +$6.40 |  | 21:50 324 - Hamilton Lakes Boulevard Mainline $1.80; 21:52 320 - Lively Boulevard Mainline $1.40; 22:15 322 - Mittel Drive Mainline $1.40; 22:16 324 - Hamilton Lakes Boulevard Mainline $1.80 |
| B | Truck 048 | 11-11 | +$3.20 |  | 15:07 322 - Mittel Drive Mainline $1.40; 15:08 324 - Hamilton Lakes Boulevard Mainline $1.80 |
| B | Truck 059 | 11-03 | +$1.00 |  | 17:10 324 - Hamilton Lakes Boulevard Mainline $1.00 |
| B | Truck 063 | 09-08 | +$2.60 |  | 18:30 324 - Hamilton Lakes Boulevard Mainline $1.00; 18:31 322 - Mittel Drive Mainline $0.80; 18:32 320 - Lively Boulevard Mainline $0.80 |
| B | Truck 073 | 11-06 | +$15.84 |  | 17:57 2 - Gateway $15.84 |
| B | Truck 076 | 10-23 | +$1.80 |  | 19:13 324 - Hamilton Lakes Boulevard Mainline $1.80 |
| B | Truck 077 | 10-23 | +$0.20 | 11:20 325 - Ketter Dri $0.80 | 11:20 324 - Hamilton Lakes Boulevard Mainline $1.00 |
| B | Truck 078 | 09-11 | +$5.50 |  | 18:42 Toll Plaza D $5.50 |
| B | Truck 079 | 10-15 | +$1.80 |  | 21:57 324 - Hamilton Lakes Boulevard Mainline $1.80 |
| B | Truck 088 | 10-09 | +$9.80 |  | 23:58 10 - Cline Ave. $9.80 |
| B | Truck 088 | 10-10 | +$16.03 | 00:00 10 - Cline Ave. $9.80 | 17:02 61 - Ripley -> 55 - Lackawanna Toll $15.87; 18:09 50 - Buffalo I-290 -> 47 - Leroy I-490 $9.96 |
| C | Truck 005 | 10-21 | −$16.00 | 20:18 FMT : Fort McHen $8.00; 20:19 FMT : Fort McHen $8.00 |  |
| C | Truck 031 | 11-21 | −$6.95 | 22:31 John F Kennedy B $6.95 |  |
| D | Truck 019 | 09-29 | +$2.25 | 14:01 35 - Saco / Bidd $1.50; 14:35 7 - York $2.85 | 14:01 35 - Saco / Biddeford -> 7 - York $6.60 |
| D | Truck 029 | 11-22 | +$6.00 | 16:40 7 - York $3.80; 17:20 35 - Saco / Bidd $2.00; 20:41 35 - Saco / Bidd $2.00; 21:05 7 - York $3.80 | 16:40 7 - York -> 35 - Saco / Biddeford $8.80; 20:41 35 - Saco / Biddeford -> 7 - York $8.80 |
| D | Truck 039 | 10-12 | +$0.00 | 23:06 25 - Kennebunk $1.50; 23:23 45 - Maine Mall  $1.50 | 23:05 25 - Kennebunk -> 45 - Maine Mall Rd $3.00 |
| D | Truck 041 | 12-01 | +$3.00 | 11:07 35 - Saco / Bidd $2.00; 11:32 7 - York $3.80 | 11:07 35 - Saco / Biddeford -> 7 - York $8.80 |
| D | Truck 045 | 09-12 | −$0.75 | 16:28 44 - Portland/I- $1.50; 16:36 35 - Saco / Bidd $1.50 | 16:28 44 - Portland/I-295 -> 35 - Saco / Biddeford $2.25 |
| D | Truck 083 | 11-14 | +$4.50 | 14:29 7 - York $2.85; 14:54 35 - Saco / Bidd $1.50; 18:57 35 - Saco / Bidd $1.50; 19:23 7 - York $2.85 | 14:29 7 - York -> 35 - Saco / Biddeford $6.60; 18:57 35 - Saco / Biddeford -> 7 - York $6.60 |
| D | Truck 087 | 11-16 | +$2.25 | 05:12 35 - Saco / Bidd $1.50; 05:39 7 - York $2.85 | 05:11 35 - Saco / Biddeford -> 7 - York $6.60 |
| E | Truck 039 | 11-14 | −$10.50 | 22:13 67 - New Glouces>7 - York $16.20 | 22:13 67 - New Gloucester $2.85; 23:58 7 - York $2.85 |
| E | Truck 087 | 11-09 | −$14.10 | 17:04 102 - West Gardi>7 - York $20.10; 23:21 583 - Charlton W>510 - Lee West $8.80 | 17:04 102 - West Gardiner $3.90; 19:14 67 - New Gloucester $2.85; 21:25 7 - York $2.85; 23:21 583 - Charlton West -> 540 - Westfield West $5.20 |
| E | Truck 087 | 11-10 | +$3.60 | 13:41 28 - Fultonville>34A - Syracuse I $6.86 | 01:11 526 - Blanford West -> 510 - Lee West $3.60; 02:49 28 - Fultonville -> 34A - Syracuse I-481 $6.86 |
| F | Truck 022 | 09-28 | +$2.42 | 12:18 Skyline Plaza $13.12; 12:30 Bluebonnet Plaza $28.66 | 12:18 Skyline Plaza $13.88; 12:30 Bluebonnet Plaza $30.32 |
| F | Truck 044 | 09-11 | +$2.42 | 13:57 Bluebonnet Plaza $28.66; 14:11 Skyline Plaza $13.12 | 13:57 Bluebonnet Plaza $30.32; 14:11 Skyline Plaza $13.88 |
| F | Truck 057 | 10-01 | +$0.28 | 15:03 SH 21 $4.95 | 15:03 SH 21 $5.23 |
| F | Truck 057 | 10-02 | +$2.42 | 10:06 Skyline Plaza $13.12; 10:18 Bluebonnet Plaza $28.66 | 10:06 Skyline Plaza $13.88; 10:18 Bluebonnet Plaza $30.32 |
| F | Truck 064 | 09-04 | +$2.83 | 04:05 Skyline Plaza $13.12; 04:18 Bluebonnet Plaza $28.66; 22:31 FM 20 $7.04 | 04:05 Skyline Plaza $13.88; 04:18 Bluebonnet Plaza $30.32; 22:31 FM 20 $7.45 |
| F | Truck 064 | 09-12 | +$2.42 | 18:31 Skyline Plaza $13.12; 18:44 Bluebonnet Plaza $28.66 | 18:31 Skyline Plaza $13.88; 18:44 Bluebonnet Plaza $30.32 |
| F | Truck 064 | 09-18 | +$2.42 | 23:37 Bluebonnet Plaza $28.66; 23:51 Skyline Plaza $13.12 | 23:37 Bluebonnet Plaza $30.32; 23:51 Skyline Plaza $13.88 |
| F | Truck 064 | 10-09 | +$2.42 | 22:15 Skyline Plaza $13.12; 22:28 Bluebonnet Plaza $28.66 | 22:15 Skyline Plaza $13.88; 22:28 Bluebonnet Plaza $30.32 |
| F | Truck 080 | 10-27 | +$3.38 | 10:21 Skyline Plaza $13.12; 10:33 Bluebonnet Plaza $28.66; 12:52 SH 80 $16.51 | 10:20 Skyline Plaza $13.88; 10:33 Bluebonnet Plaza $30.32; 12:52 SH 80 $17.47 |
| G | Truck 037 | 09-16 | −$12.00 | 13:19 Mid-Bay Bridge T $8.00; 13:24 Spence Parkway T $4.00 | 13:18 Mid-Bay Bridge Toll Plaza $0.00; 13:24 Spence Parkway Toll Gantry $0.00 |
| H | Truck 039 | 10-13 | +$6.00 |  | 12:13 25 - Kennebunk $1.50; 12:13 25 - Kennebunk $1.50; 12:13 25 - Kennebunk $1.50; 12:13 25 - Kennebunk $1.50 |
| I | Truck 008 | 10-16 | +$1.10 | 11:00 41 - 163rd St Ma $8.45 | 11:00 41 - 163rd St Mainline $6.35; 18:54 322 - Mittel Drive Mainline $1.40; 18:55 324 - Hamilton Lakes Boulevard Mainline $1.80 |
| I | Truck 076 | 11-24 | −$3.85 | 12:00 99 - Spring Cree $16.95; 18:10 325 - Ketter Dri $1.40 | 11:59 99 - Spring Creek Mainline $12.70; 18:10 324 - Hamilton Lakes Boulevard Mainline $1.80 |
| I | Truck 082 | 11-21 | −$1.05 | 12:01 9 - Elgin Mainli $4.75 | 12:00 9 - Elgin Mainline $3.70 |
| J | Truck 005 | 09-24 | +$0.00 | 19:00 604 - Hopkinton >510 - Lee West $10.05 | 19:00 604 - Hopkinton West -> 557 - Ludlow West $5.55; 20:52 540 - Westfield West -> 510 - Lee West $4.50 |
| J | Truck 012 | 10-13 | −$0.01 | 06:21 34A - Syracuse I>29 - Canajoharie $6.00; 09:41 29 - Canajoharie>25A - Schenectad $2.57 | 06:21 34A - Syracuse I-481 -> 25A - Schenectady I-88 $8.56 |
| J | Truck 012 | 10-19 | +$0.00 | 16:07 GWU : Geo Washin $65.01 | 16:02 GWU : Geo Washington Br - Upper Level $65.01 |
| J | Truck 012 | 10-27 | +$0.00 | 21:38 604 - Hopkinton >583 - Charlton W $2.70 | 21:37 604 - Hopkinton West $1.25; 23:32 583 - Charlton West $1.45 |
| J | Truck 057 | 11-08 | +$1.68 |  | 23:59 48A - Pembroke -> 47 - Leroy I-490 $1.68 |
| J | Truck 057 | 11-09 | −$1.68 | 00:00 48A - Pembroke>47 - Leroy I-490 $1.68 |  |
| J | Truck 068 | 10-15 | +$0.00 | 21:40 620 - Weston Wes>583 - Charlton W $5.80 | 21:40 620 - Weston West $0.85; 22:40 613 - Framingham West -> 583 - Charlton West $4.95 |
| J | Truck 084 | 12-01 | +$0.00 | 20:50 620 - Weston Wes>583 - Charlton W $4.40 | 20:50 620 - Weston West $0.65; 21:39 613 - Framingham West -> 583 - Charlton West $3.75 |
| J | Truck 087 | 09-21 | +$0.00 | 17:52 US 81 / Chickash>SH 4 $5.65 | 17:52 US 81 / Chickasha $2.75; 19:09 SH 4 $2.90 |
| K | Truck 004 | 10-30 | −$3.20 | 20:47 47 - Halsted St  $3.20 |  |
| K | Truck 012 | 10-24 | −$2.29 | 08:15 010 - Lee East $0.75; 08:27 510 - Lee West $0.75; 18:42 25 - Schenectady>23 - Albany (Dow $1.22 | 15:57 24 - Albany $0.00; 18:54 23 - Albany (Downtown) $0.43 |
| K | Truck 017 | 11-02 | −$2.50 | 19:26 North Gessner Rd $2.50 |  |
| K | Truck 018 | 10-04 | −$0.79 | 18:26 25 - Schenectady>23 - Albany (Dow $1.22 | 18:37 23 - Albany (Downtown) $0.43 |
| K | Truck 023 | 11-25 | +$4.76 |  | 19:36 Beachline Mainline Plaza $3.21; 19:45 Dallas Main Plaza $1.55 |
| K | Truck 025 | 09-15 | −$0.42 | 20:30 13 - I-278/Eliz/>14 - I-78/Newark $8.37 | 20:30 13 - I-278/Eliz/Goethals/Verrazano -> 14 - I-78/Newark Airport $7.95 |
| K | Truck 030 | 10-13 | −$3.05 | 18:33 10 - Barrington  $3.05 |  |
| K | Truck 035 | 11-20 | −$3.98 | 23:00 State Line $3.98 |  |
| K | Truck 045 | 09-17 | +$4.75 |  | 20:17 41 - 163rd St Mainline $4.75 |
| K | Truck 051 | 11-07 | +$3.10 |  | 16:18 31 - Valparaiso -> 24 - Portage $3.10 |
| K | Truck 058 | 11-06 | −$3.05 | 13:09 10 - Barrington  $3.05 |  |
| K | Truck 066 | 09-03 | −$3.20 | 22:28 47 - Halsted St  $3.20 |  |
| K | Truck 078 | 09-09 | −$4.97 | 20:41 Vinita-US 60 $9.12; 20:44 Big Cabin-US 69 $0.74 | 20:44 Big Cabin-US 69 $4.89 |
| K | Truck 083 | 10-31 | −$1.77 | 16:39 AWL : Williamsto $1.77 |  |
| K | Truck 083 | 11-02 | −$1.77 | 14:26 AWL : Williamsto $1.77 |  |
| K | Truck 084 | 11-11 | +$2.20 |  | 19:16 303 - Acorn Lane $2.20 |
| K | Truck 085 | 11-02 | −$3.55 | 16:54 38 - U.S. 12-20, $3.55 |  |
| K | Truck 089 | 10-10 | −$4.75 | 23:53 42 - I-57/147th  $4.75 |  |
| K | Truck 089 | 10-16 | +$3.70 |  | 09:27 7A - Illinois 23 $3.70 |
