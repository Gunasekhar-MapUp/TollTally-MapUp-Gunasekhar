# How I think TollTally works behind the scenes

This is my picture after one day with the product, the API and the data. I've marked which parts I **saw** (in TollTally, in an API response or in MapUp's product overview) and which parts I'm **guessing**.

```mermaid
flowchart TD
  ELD["ELD / telematics providers<br/>e.g. Samsara"] -- "GPS, pulled hourly or daily" --> ING["Ingest and clean GPS<br/>per vehicle"]
  ING --> LAKE[("GPS store")]
  VEH[("Vehicle settings<br/>type, axles")] --> CUT
  LAKE --> CUT["Cut into tracks<br/>one vehicle, one time window"]
  CUT -- "CSV: lat, lon, timestamp<br/>+ vehicle type" --> MM

  subgraph ENGINE ["TollGuru GPS Tracks engine"]
    MM["Match points to roads<br/>OSRM"] --> GEO["Find toll points on the route<br/>barrier, or ticket entry / exit"]
    GEO --> PAIR["Pair each ticket entry with its exit<br/>no exit = $0 + warning"]
    PAIR --> RATE["Price each toll for this vehicle and time<br/>tag, cash, plate"]
  end

  RATE --> TX[("Toll transactions")]
  TX --> TRIP["Group into trips<br/>a run of toll events, 2 min before / after<br/>new trip when the truck leaves a toll road"]
  TRIP --> AGG["Totals per trip, truck, day<br/>Min = tag, Max = highest of tag, cash, plate"]
  AGG --> UI["Dashboard<br/>Overview, Trips, Transactions, Units"]
  TX --> TM["Toll Match<br/>checks against agency invoices"]
  INV["Toll agency invoices"] --> TM
```

| Step | What I know | How I know it |
|---|---|---|
| GPS from ELD providers, pulled hourly or daily | Saw | MapUp's product overview |
| Ingest, clean and store GPS | Guess | Any system like this needs it. My own version keeps GPS in Parquet |
| Cut into tracks per vehicle and time window | Partly saw | The API takes one CSV of `latitude,longitude,timestamp` per request, with the vehicle type in the URL. How TollTally cuts its tracks, I don't know |
| Match to roads with OSRM | Saw | `mapProvider=osrm` is required, and responses say `"source": "osrm"` |
| Barrier tolls, and ticket roads with entry and exit | Saw | Every toll in my response is `barrier` or `ticketSystem`, with a `start` and `end` for tickets |
| No exit means $0 and a warning | Saw | My 17:05–17:15 window had only the Ohio Turnpike entry: $0 and `missing_id_from_pair` |
| Price by vehicle type, with tag, cash and plate | Saw | Each toll has `tagCost`, `cashCost`, `licensePlateCost`. A 2-axle truck and a car got different fuel figures in MapUp's retest |
| Trips are runs of toll events | Saw (by observation) | TollTally trip times are exactly 2 min before the first toll and 2 min after the last (`docs/tolltally-notes.md`) |
| Min = tag, Max = highest of tag, cash and plate | Saw | Adding that up per toll gives exactly $103.36 for Truck 073, the same as TollTally |
| Toll Match compares with agency invoices | Saw | MapUp's product overview |

**The evidence that TollTally and the API share the engine:** for Truck 073 on 16 Oct, my one API call returned the same 14 tolls and the same $77.23 / $103.36 as TollTally, including the same N. Ridgeville → Swanton plus Westgate split on the Ohio Turnpike.
