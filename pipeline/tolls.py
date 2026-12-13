"""Turn a GPS Tracks API response into clean toll rows.

The API returns two kinds of toll:
- barrier: one toll point, with name, road and time on the toll itself
- ticketSystem*: a ticket road, with `start` (entry) and `end` (exit), each with name, road and time

Costs: min = tag price (E-ZPass etc.), max = the highest of tag, cash and plate.
That max rule reproduces TollTally's Max exactly ($103.36 for Truck 073 on 16 Oct).

Express lanes (`isExpressLane`, for example Colorado's I-70 Express Lanes) are optional lanes next to a
free road. The API leaves them out of the route's toll cost (route.costs.tag is 0, and they are priced
separately under costs.expressLanes), because it can't know whether the truck used them. I keep them as
rows with express_lane = True and leave them out of trip and day totals (paid_tolls). They have no
timestamp_formatted; their time is arrival.time.
"""


def paid_tolls(rows: list[dict]) -> list[dict]:
    """The tolls that count towards a trip's cost: everything except optional express lanes."""
    return [r for r in rows if not r["express_lane"]]


def _prices(toll: dict) -> tuple[float | None, float | None]:
    available = [p for p in (toll.get("tagCost"), toll.get("cashCost"), toll.get("licensePlateCost")) if p is not None]
    if not available:
        return None, None
    cost_min = toll["tagCost"] if toll.get("tagCost") is not None else min(available)
    return cost_min, max(available)


def parse_tolls(response: dict) -> list[dict]:
    rows = []
    for toll in response["route"].get("tolls") or []:
        cost_min, cost_max = _prices(toll)
        if toll["type"] == "barrier":
            here, entry, exit_ = toll, None, None
            toll_type = "barrier"
        else:
            here, entry, exit_ = toll["end"], toll["start"], toll["end"]
            toll_type = "ticket"
        rows.append({
            "toll_name": f"{entry['name']} -> {exit_['name']}" if entry else here["name"],
            "road": here["road"],
            "toll_type": toll_type,
            "express_lane": bool(toll.get("isExpressLane")),
            "entry_name": entry["name"] if entry else None,
            "exit_name": exit_["name"] if exit_ else None,
            "entry_time": entry["timestamp_formatted"] if entry else None,
            # barrier: when passed; ticket: when the truck got off; express lanes only give arrival.time
            "time": here.get("timestamp_formatted") or (toll.get("arrival") or {}).get("time"),
            "cost": cost_min,
            "cost_max": cost_max,
            "cost_tag": toll.get("tagCost"),
            "cost_cash": toll.get("cashCost"),
            "cost_plate": toll.get("licensePlateCost"),
            "currency": toll.get("currency") or response["summary"].get("currency"),
            "state": here.get("state"),
            "lat": here.get("lat"),
            "lng": here.get("lng"),
            "agency": ", ".join(toll.get("tollAgencyAbbr") or []),
        })
    return rows
