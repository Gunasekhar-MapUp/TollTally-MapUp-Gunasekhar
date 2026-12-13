"""Make trip splitting toll-aware.

Barrier tolls stand alone, so a cut anywhere is fine. A ticket road charges by entry AND exit:
if my trip rule cuts a trip while the truck is on a ticket road (a long break at a service plaza,
for example), one trip has the entry and the next has the exit, and the API prices both halves at $0.

The API tells me when that happens: it adds a `missing_id_from_pair` warning for a closed-system
toll it saw only one end of. So I join a trip with its neighbour when either of them has that
warning, send the joined trip, and keep the join only if the joined trip has fewer such warnings.

Two breaks on one ticket road cut it into three trips, and the middle one has neither end, so the
API has nothing to warn about for it. So a trip with a cut ticket grows forward, one trip at a time
(at most MAX_PARTS trips), until the ticket closes.
"""
from pipeline.geo import haversine_km
from pipeline.trips import Trip

CUT_TICKET = "missing_id_from_pair"
MAX_PARTS = 4  # the most trips I join to close one ticket; each try is one API call


def open_tickets(response) -> list[dict]:
    """The ticket-road tolls the API saw only one end of."""
    return [w for w in (response or {}).get("warnings") or [] if w.get("type") == CUT_TICKET]


def join(a: Trip, b: Trip) -> Trip:
    gap_km = haversine_km(a.points[-1][1], a.points[-1][2], b.points[0][1], b.points[0][2])
    return Trip(a.points + b.points, round(a.gps_km + gap_km + b.gps_km, 3), a.starts_after_gap, a.parts + b.parts)


def join_cut_tickets(trips: list[Trip], price, inside: list[bool] | None = None):
    """trips: one vehicle's consecutive trips. price(trip) -> API response, or None if it wasn't priced
    (over the call budget, or an API error); a trip that isn't priced is never joined.
    inside: False for a trip outside the run's date range. Such a trip is only priced when a trip
    inside the range has a cut ticket, to give it its other half.
    Returns (trips, inside) after joining."""
    trips = list(trips)
    inside = list(inside) if inside is not None else [True] * len(trips)
    i = 0
    while i < len(trips) - 1:
        cut_a = inside[i] and open_tickets(price(trips[i]))
        cut_b = inside[i + 1] and open_tickets(price(trips[i + 1]))
        if cut_a:
            ends = range(i + 1, min(i + MAX_PARTS, len(trips)))  # grow forward until the ticket closes
        elif cut_b:
            ends = [i + 1]  # b may be missing its entry; if not, b grows forward on its own turn
        else:
            ends = []
        joined_here = False
        for j in ends:
            parts = [price(t) for t in trips[i:j + 1]]
            if any(r is None for r in parts):
                break
            joined = trips[i]
            for t in trips[i + 1:j + 1]:
                joined = join(joined, t)
            rj = price(joined)
            if rj is None:
                break
            if len(open_tickets(rj)) < sum(len(open_tickets(r)) for r in parts):
                trips[i:j + 1] = [joined]
                inside[i:j + 1] = [any(inside[i:j + 1])]
                joined_here = True
                break
        if not joined_here:  # a joined trip may still be open at its end: check it again
            i += 1
    return trips, inside
