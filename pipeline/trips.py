"""Split one vehicle's GPS into trips.

My rule: a trip ends when the truck STOPS, meaning it stays within STOP_RADIUS_M of one spot
for at least STOP_MINUTES, or when it goes SILENT (no GPS point) for at least GAP_MINUTES.
A trip shorter than MIN_TRIP_KM is a yard move, not a trip, and is dropped.

Why not "a gap of more than X minutes ends a trip"? Parked trucks keep sending a heartbeat
every 5 minutes, so a parked truck has no gaps. I have to look at movement instead.
"""
from dataclasses import dataclass
from datetime import timedelta

from pipeline.geo import haversine_km

STOP_RADIUS_M = 200   # GPS jitter while parked stays well inside this
STOP_MINUTES = 30     # longer than traffic lights, queues and quick fuel stops
GAP_MINUTES = 30      # silent this long while driving: I can't see what happened, so I end the trip
MIN_TRIP_KM = 1.0     # the API returns a routing error under 1 km (team rule)


@dataclass
class Trip:
    points: list          # (timestamp, latitude, longitude), oldest first
    gps_km: float         # distance along the GPS points
    starts_after_gap: bool  # the truck reappeared after going silent while driving
    parts: int = 1          # more than 1 when trips were joined so a ticket road isn't cut (toll_aware.py)

    @property
    def start(self):
        return self.points[0][0]

    @property
    def end(self):
        return self.points[-1][0]


def find_stops(points, radius_m=STOP_RADIUS_M, min_minutes=STOP_MINUTES) -> list[tuple[int, int]]:
    """(first, last) point index of every stop: the truck stays within radius_m of the
    stop's first point for at least min_minutes."""
    stops, i, n = [], 0, len(points)
    while i < n:
        j = i + 1
        while j < n and haversine_km(points[i][1], points[i][2], points[j][1], points[j][2]) * 1000 <= radius_m:
            j += 1
        if points[j - 1][0] - points[i][0] >= timedelta(minutes=min_minutes):
            stops.append((i, j - 1))
            i = j
        else:
            i += 1
    return stops


def split_trips(points, gap_minutes=GAP_MINUTES, min_km=MIN_TRIP_KM, **stop_rule) -> list[Trip]:
    """Trips between stops. A trip starts at the last point of a stop (departure) and ends at
    the first point of the next stop (arrival), so the points it sends to the API are the drive."""
    if len(points) < 2:
        return []
    # Cut points: (end of piece, start of next piece). A stop is cut at both of its ends;
    # a silent gap is cut between the two points either side of it.
    cuts = []
    for first, last in find_stops(points, **stop_rule):
        cuts.append((first, last, False))
    gap = timedelta(minutes=gap_minutes)
    for k in range(1, len(points)):
        if points[k][0] - points[k - 1][0] >= gap and not any(f < k <= l for f, l, _ in cuts):
            cuts.append((k - 1, k, True))
    cuts.sort()

    trips, start, after_gap = [], 0, False
    for end, next_start, is_gap in cuts + [(len(points) - 1, None, False)]:
        piece = points[start:end + 1]
        km = sum(haversine_km(a[1], a[2], b[1], b[2]) for a, b in zip(piece, piece[1:]))
        if km >= min_km:
            trips.append(Trip(piece, round(km, 3), after_gap))
        if next_start is not None:
            start, after_gap = next_start, is_gap
    return trips
