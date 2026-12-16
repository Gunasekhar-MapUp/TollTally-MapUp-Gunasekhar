# First API call (Day 1)

**Status: working.** MapUp fixed the endpoint on 11 Dec (their retest: 09:45 UTC). My full vehicle-day call returns **exactly what TollTally shows: 14 tolls, $77.23 tag, $103.36 max.** The investigation from before the fix is kept below it.

## The result: Truck 073 (`911519658998044`), 16 Oct 2026, whole day

One request: 10,321 points, 0.43 MB of CSV, `mapProvider=osrm`, `vehicleName=911519658998044`, `vehicle={"type":"3AxlesTruck"}`. The saved response is `data/api_responses/7945530c….json`.

| | API | TollTally |
|---|---|---|
| Status | `OK`, no warnings | |
| Distance | 1,439.7 km (894 mi) | |
| Tolls | **14** | 14 transactions |
| Tag (min) | **$77.23** | $77.23 |
| Max | **$103.36** | $103.36 |
| Fuel | $357.60 (the API's estimate) | |

Every toll, in the order the API returns it (time = when the truck passed the toll, or the exit for a ticket road):

| # | UTC | Type | Road | Toll | Tag | Cash | Plate |
|---|---|---|---|---|---|---|---|
| 1 | 10:46:17 | ticket | NY Thruway | 28 Fultonville → 34A Syracuse I-481 | 6.86 | – | 12.01 |
| 2 | 10:47:31 | barrier | NY Thruway | 34A Syracuse I-481 | 0.17 | – | 0.30 |
| 3 | 10:51:04 | barrier | NY Thruway | 35 Syracuse E. | 0.29 | – | 0.51 |
| 4 | 10:57:50 | ticket | NY Thruway | 36 Syracuse I-81 → 39 Syracuse W. I-690 | 0.48 | – | 0.84 |
| 5 | 11:46:17 | ticket | NY Thruway | 39 Syracuse W. I-690 → 44 Canandaigua | 4.19 | – | 7.33 |
| 6 | 11:52:45 | barrier | NY Thruway | 44 Canandaigua | 0.28 | – | 0.49 |
| 7 | 12:02:15 | barrier | NY Thruway | 45 Rochester E. I-490 | 0.83 | – | 1.46 |
| 8 | 12:11:46 | barrier | NY Thruway | 46 Rochester I-390 | 1.17 | – | 2.05 |
| 9 | 12:57:22 | ticket | NY Thruway | 47 Leroy I-490 → 50 Buffalo I-290 | 3.04 | – | 5.31 |
| 10 | 14:04:05 | ticket | NY Thruway | 55 Lackawanna → 61 Ripley | 4.84 | – | 8.46 |
| 11 | 18:37:51 | ticket | Ohio Turnpike | 151 N. Ridgeville-Cleveland → 49 Swanton | 15.50 | 21.50 | 22.50 |
| 12 | 19:15:42 | barrier | Ohio Turnpike | 4 Westgate | 4.25 | 5.75 | 6.75 |
| 13 | 21:16:14 | ticket | Indiana Toll Road | 153 Eastpoint → 24 Portage | 30.58 | 30.60 | – |
| 14 | 22:36:34 | barrier | Illinois Tri-State Tollway | 41 163rd St Mainline | 4.75 | – | 4.75 |
| | | | | **Total** | **77.23** | | **max 103.36** |

What I learned from it:
- **Max = the highest of tag, cash and plate for each toll, added up.** Summing that per toll gives exactly $103.36. The route-level `cash` is `null`, because NY and Illinois have no cash price for this truck. So "max" can't simply be "cash".
- **The NY Thruway adds up to $22.15, not the $21.21 I'd noted from TollTally.** That's exactly the $0.94 gap I flagged in `docs/tolltally-notes.md`, so I'd misread or mis-added one Thruway figure in TollTally. The totals agree.
- **The TollGuru engine also prices Ohio as N. Ridgeville → Swanton ($15.50) plus Westgate ($4.25),** even though the GPS shows the truck never left the road at Swanton. That's right: since April 2024 the Turnpike has a plaza on the main road at Swanton (milepost 49), where the ticket section ends, then a flat toll at Westgate. The price is another matter: $15.50 is the fare for a low 3-axle vehicle, and a tall one pays $18.50 (`docs/tolltally-improvements.md`, idea 1).

### A ticket road cut in half gets $0 and a warning

My confirmation call before the full day was 17:05–17:15 UTC (108 points, 16.9 km). It contains only the Ohio Turnpike **entry**. The API returned `OK` with **no tolls, $0**, and this warning:

> `missing_id_from_pair`: toll location ID 128102800 (151 - N.Ridgeville-Cleveland) belongs to a closed system and toll calculation demands an entry / exit ID pair.

So if my trip splitter cuts a trip in the middle of a ticket road, that toll silently drops to $0. This is the toll-aware splitting problem, confirmed by the API itself. My splitter has to join trips (or extend a request) until every entry has its exit, and I'll treat this warning as a signal that a split went wrong.

---

## Before the fix (11 Dec, 05:12–07:18 UTC)

Every multi-point request failed with `500 ROUTING_ERROR "nil"`, including **MapUp's own official test file** sent with MapUp's own example parameters. My data and code weren't the cause, and MapUp fixed it on their side.

### What I concluded

| Test | Result |
|---|---|
| MapUp's `gps-tracks-test-case.csv` (17,746 points, Philadelphia to Ohio), with the params from MapUp's example `04-specify-map-provider.json` | **500 `ROUTING_ERROR` `"nil"`** in 2 s |
| My tracks: 15 to 10,321 points, 2 to 1,437 km, Ohio and central DC, with and without `vehicle`, with and without a trailing newline | **500 `ROUTING_ERROR` `"nil"`** in 2 to 3 s, every time |
| A 1-point CSV (no routing needed) | **200 OK**, a valid response in the documented format, 0 km |

So the service is up and accepts my CSV. It passes all input validation, because I never get a 400 `INPUT_ERROR`. It fails as soon as it has to **route** between points. The public error table only lists `ROUTING_ERROR` with real messages ("No route exist", "Unable to generate a route for the provided GPS tracks"). A value of `"nil"`, returned in about 2 s, tells me the routing backend (OSRM) behind this endpoint probably isn't answering, and the empty error is being passed through as `nil`.

### How I narrowed it down: one variable at a time

I made all these calls on 2026-12-11 (UTC), with `mapProvider=osrm` unless noted. I saved every failed request in `data/api_responses/*.error.json`.

| # | Time (UTC) | Track | What I changed | Result |
|---|---|---|---|---|
| 1 | 05:11:58 | `911519658998044`, 16 Oct, whole day: 10,321 points, about 1,437 km | (no `mapProvider`) | 400 `UNSUPPORTED_MAP_PROVIDER`: "only osrm is supported" |
| 2 | 05:12:07 | same | + `mapProvider=osrm` | 500 `ROUTING_ERROR "nil"` |
| 3 | 05:12:57 | 15:58–22:46 leg only: 4,289 points, 620 km, no parked points | size and parked points | 500 `"nil"` |
| 4 | 05:30:43 | 17:00–17:09: 100 points, 15 km (Ohio) | size (≤ 100, the usual OSRM match limit) | 500 `"nil"` |
| 5 | 05:31:29 | `996456269488854`, 17 Oct 16:51–16:57: 59 points, about 3 km, **2 km from the docs' DC sample** | region | 500 `"nil"` |
| 6 | 05:31:50 | same as #4, **no `vehicle` param** | vehicle type | 500 `"nil"` |
| 7 | 05:33:05 | same as #4, **no trailing newline** | CSV ending | 500 `"nil"` |
| 8 | about 05:34 | **MapUp's `gps-tracks-test-case.csv`**, `isAsync=false&mapProvider=osrm&vehicleName=truck&vehicle={"type":"5AxlesTruck"}` | everything: MapUp's own known-good request | **500 `"nil"`** |
| 9 | 06:37:08 | 17:00:04–17:01:22 of the Ohio leg: **15 points, 2.06 km** (just above the 1 km minimum). AWS request ID `2a7a09f3-8101-4352-8244-eca309ccd821` | length (short but valid) | 500 `"nil"` |
| 10 | 07:18:51 | Same 15 points as #9, now with `vehicleName=911519658998044`. AWS request ID `b8b63f13-6af9-4d65-8fe3-6a0c3e69b773` | `vehicleName` | 500 `"nil"` |

I also sent a 1-point request at 05:32:12 (AWS request ID `fd0119d5-194c-4d8a-a1d3-4a65a5cde9a8`), and it returned 200. See my security note below.

## What I know about the API now

| Fact | Where I found it |
|---|---|
| `mapProvider=osrm` is **required** on this endpoint, though the doc says it's optional | My call #1 |
| CSV format: header `latitude,longitude,timestamp`, ISO-UTC timestamps, temporal order. My format matches MapUp's test file exactly (theirs has 5 decimals and no trailing newline; mine now matches that too) | tollguru.com/toll-api-docs; MapUp's examples repo |
| Max upload size is 10 MB. For large tracks, use `isAsync=true`, then `POST /gps-tracks-csv-download` with the `requestId` | tollguru.com/toll-api-docs; tollguru.com/tolls-using-gps-tracks-faq |
| A large track works on the public API: MapUp's 17,746-point test file returns `OK`, 1,046 km, with `mapProvider=osrm` | `responses/03-TollTally-GPS-Tracks-To-Toll/04-specify-map-provider.json` in MapUp's examples repo |
| Response shape: `status`, `summary` (currency, vehicleType, departureTime…), `route` (`hasTolls`, `distance`, `costs` {tag, cash, minimumTollCost, maximumTollCost, …}, `tolls[]`, `polyline`), `meta`, `warnings` | The docs; my 1-point response |
| Toll objects: `name`, `road`, `state`, `type` (`barrier` or `ticketSystem…`), `tagCost`, `cashCost`, `licensePlateCost`, `timestamp_formatted`. Ticket tolls have `start` and `end` (entry and exit) | The docs (origin-destination section, same toll schema) |

My references:
- MapUp's examples repo: `github.com/mapup/tollguru-tolltally-api-payload-examples`, folder `request-bodies/03-TollTally-GPS-Tracks-To-Toll`. The API's own `warnings` field links to it.
- Public docs: `tollguru.com/toll-api-docs#tolltally---gps-tracks-to-toll-api`.

## ⚠️ Security note (I'm telling the organizers privately, not in the group)

**This endpoint doesn't validate the API key.** I sent the same 1-point request (no routing needed) three ways, and got identical responses:

| Request | HTTP | `meta.userId` / `customerId` | AWS request ID |
|---|---|---|---|
| No `x-api-key` header | 200 OK | `""` / `""` | `48e9951a-92dc-4f2a-a922-c5e2683549c3` |
| Fake key `not-a-real-key-123` | 200 OK | `""` / `""` | `5e90daa7-9683-4e7f-a51b-5729985af060` |
| My real key | 200 OK | `""` / `""` | `87245eca-3c75-4fd2-b811-e3e0372cc375` |

(11 Dec 2026, about 06:00 UTC. My first no-key request, at 05:32:12 UTC, was `fd0119d5-194c-4d8a-a1d3-4a65a5cde9a8`.)

A made-up key is accepted, and even the real key isn't tied to any user in the response. So anyone with the URL can call this endpoint. I can't see from outside whether calls are still counted somewhere else. It may be on purpose for a trial endpoint, but MapUp should know. I only sent 1-point requests to check this, and I'm not using it to get around the call limit.

## My message for the group

> **GPS Tracks API (`…/3001/gps-tracks-csv-upload-intermediate`) returns `500 ROUTING_ERROR` with `"value":"nil"` for every multi-point track, including MapUp's own test file.**
> I sent `gps-tracks-test-case.csv` from `mapup/tollguru-tolltally-api-payload-examples` (17,746 points), unchanged, with the params from `04-specify-map-provider.json` (`isAsync=false&mapProvider=osrm&vehicleName=truck&vehicle={"type":"5AxlesTruck"}`). It got the same 500 in about 2 s. The public API returns `OK` with 1,046 km for this file.
> My own tracks fail the same way at every size (15 to 10,321 points), distance (2 to 1,437 km), region (Ohio, central DC), with or without `vehicle`, and with or without a trailing newline. A 1-point CSV returns 200, so the service is up and the CSV is accepted, but routing fails. Could the OSRM backend behind this endpoint be down? My calls were on 11 Dec, 05:12–06:37 UTC (for example AWS request ID `2a7a09f3-8101-4352-8244-eca309ccd821`, a 15-point, 2 km track), if you want to check the logs. Also: does a failed call count against the key's limit?

## My next steps

1. Build the trip splitter (Day 2) and make sure no ticket road is cut in half (the `missing_id_from_pair` check above).
2. Run the trips for this vehicle-day and compare their sum with the whole-day $77.23 / $103.36.
3. Recheck the NY Thruway figure in TollTally to close the $0.94 note.
