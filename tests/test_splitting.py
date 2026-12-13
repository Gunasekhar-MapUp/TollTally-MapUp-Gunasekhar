"""Tests for my splitting rules, on small made-up tracks.

Run: .venv\\Scripts\\python -m unittest discover tests
No database, no lake and no API calls: prices come from a fake API.
"""
import unittest
from datetime import datetime, timedelta, timezone

from pipeline.toll_aware import join_cut_tickets
from pipeline.trips import find_stops, split_trips

T0 = datetime(2026, 10, 16, 6, 0, tzinfo=timezone.utc)
KM_PER_DEG_LON = 83.0  # at latitude 41.5


class Track:
    """Builds a made-up GPS track: drive east, park, go silent."""

    def __init__(self):
        self.t, self.lon, self.points = T0, -84.0, []

    def drive(self, minutes, kmh=90, every_s=6):
        for _ in range(int(minutes * 60 / every_s)):
            self.points.append((self.t, 41.5, self.lon))
            self.t += timedelta(seconds=every_s)
            self.lon += kmh * every_s / 3600 / KM_PER_DEG_LON
        return self

    def park(self, minutes, every_s=300):
        for _ in range(int(minutes * 60 / every_s) + 1):  # parked trucks keep sending a heartbeat
            self.points.append((self.t, 41.5, self.lon))
            self.t += timedelta(seconds=every_s)
        return self

    def silent(self, minutes, km=0):
        self.t += timedelta(minutes=minutes)
        self.lon += km / KM_PER_DEG_LON
        return self


class FakeApi:
    """Prices a trip from where it starts and ends, like a ticket road between two longitudes.
    Entering at entry_lon and leaving at exit_lon costs `cost`; seeing only one end gives the
    API's missing_id_from_pair warning and $0."""

    def __init__(self, *tickets):
        self.tickets, self.calls = tickets, 0  # (entry_lon, exit_lon, cost)

    def __call__(self, trip):
        self.calls += 1
        first, last = trip.points[0][2], trip.points[-1][2]
        tolls, warnings = [], []
        for entry, exit_, cost in self.tickets:
            has_entry = first <= entry <= last
            has_exit = first <= exit_ <= last
            if has_entry and has_exit:
                tolls.append({"type": "ticketSystem1", "tagCost": cost})
            elif has_entry or has_exit:
                warnings.append({"type": "missing_id_from_pair", "meta": {"lng": entry if has_entry else exit_}})
        return {"route": {"tolls": tolls}, "warnings": warnings}


def cost(response):
    return sum(t["tagCost"] for t in response["route"]["tolls"])


class TripRule(unittest.TestCase):
    def test_long_stop_on_a_highway_splits_the_trip(self):
        tr = Track().drive(60).park(40).drive(60)
        trips = split_trips(tr.points)
        self.assertEqual(len(trips), 2)
        self.assertAlmostEqual(trips[0].gps_km, 90, delta=1)

    def test_parked_heartbeat_is_a_stop_not_a_gap(self):
        tr = Track().drive(30).park(40).drive(30)
        self.assertEqual(len(find_stops(tr.points)), 1)

    def test_short_stop_does_not_split(self):
        tr = Track().drive(60).park(20).drive(60)  # a fuel stop or a queue
        self.assertEqual(len(split_trips(tr.points)), 1)

    def test_silent_gap_while_driving_ends_the_trip(self):
        tr = Track().drive(30).silent(45, km=60).drive(30)
        trips = split_trips(tr.points)
        self.assertEqual(len(trips), 2)
        self.assertTrue(trips[1].starts_after_gap)

    def test_yard_move_under_1_km_is_dropped(self):
        tr = Track().drive(30).park(40).drive(0.5).park(40).drive(30)  # 750 m between two stops
        self.assertEqual(len(split_trips(tr.points)), 2)


class TollAware(unittest.TestCase):
    def test_trip_ending_mid_ticket_road_is_joined_with_the_next(self):
        # gets on the ticket road after 30 min, breaks for 40 min on it, gets off 30 min after the break
        tr = Track().drive(60).park(40).drive(60)
        trips = split_trips(tr.points)
        entry, exit_ = trips[0].points[300][2], trips[1].points[300][2]
        api = FakeApi((entry, exit_, 15.50))
        self.assertEqual(cost(api(trips[0])) + cost(api(trips[1])), 0)  # cut: both halves are $0

        joined, inside = join_cut_tickets(trips, api)
        self.assertEqual(len(joined), 1)
        self.assertEqual(joined[0].parts, 2)
        self.assertEqual(cost(api(joined[0])), 15.50)

    def test_barrier_only_trips_are_never_joined(self):
        trips = split_trips(Track().drive(60).park(40).drive(60).points)
        api = FakeApi()  # no ticket roads: no warnings
        joined, _ = join_cut_tickets(trips, api)
        self.assertEqual(len(joined), 2)
        self.assertEqual(api.calls, 2)  # one price per trip, no join attempts

    def test_two_breaks_on_one_ticket_road_join_three_trips(self):
        trips = split_trips(Track().drive(60).park(40).drive(60).park(40).drive(60).points)
        self.assertEqual(len(trips), 3)
        api = FakeApi((trips[0].points[300][2], trips[2].points[300][2], 30.58))
        joined, _ = join_cut_tickets(trips, api)
        self.assertEqual(len(joined), 1)
        self.assertEqual(joined[0].parts, 3)
        self.assertEqual(cost(api(joined[0])), 30.58)

    def test_same_ticket_road_twice_in_a_day_stays_two_trips(self):
        # two complete tickets, one in each trip: nothing is cut, so nothing is joined
        trips = split_trips(Track().drive(60).park(40).drive(60).points)
        a, b = trips[0].points, trips[1].points
        api = FakeApi((a[100][2], a[500][2], 6.86), (b[100][2], b[500][2], 6.86))
        joined, _ = join_cut_tickets(trips, api)
        self.assertEqual(len(joined), 2)

    def test_join_that_does_not_help_is_not_kept(self):
        # the data starts on the ticket road: the entry is before my first point, so no neighbour can fix it
        trips = split_trips(Track().drive(60).park(40).drive(60).points)
        api = FakeApi((trips[0].points[0][2] - 1, trips[0].points[300][2], 9.99))
        joined, _ = join_cut_tickets(trips, api)
        self.assertEqual(len(joined), 2)

    def test_unpriced_trip_is_never_joined(self):
        trips = split_trips(Track().drive(60).park(40).drive(60).points)
        joined, _ = join_cut_tickets(trips, lambda trip: None)  # over the call budget
        self.assertEqual(len(joined), 2)

    def test_join_stops_when_the_joined_trip_cannot_be_priced(self):
        trips = split_trips(Track().drive(60).park(40).drive(60).points)
        api = FakeApi((trips[0].points[300][2], trips[1].points[300][2], 15.50))

        def price(trip):  # the two trips were priced before; the budget runs out for the joined one
            return api(trip) if trip.parts == 1 else None

        joined, _ = join_cut_tickets(trips, price)
        self.assertEqual(len(joined), 2)

    def test_trip_outside_the_range_only_completes_a_cut_ticket(self):
        trips = split_trips(Track().drive(60).park(40).drive(60).park(40).drive(60).points)
        priced = []
        api = FakeApi()

        def price(trip):
            priced.append(trip.start)
            return api(trip)

        join_cut_tickets(trips, price, inside=[True, True, False])
        self.assertNotIn(trips[2].start, priced)  # nothing was cut, so the next day's trip costs nothing

        api2 = FakeApi((trips[1].points[300][2], trips[2].points[300][2], 4.75))
        joined, inside = join_cut_tickets(trips, api2, inside=[True, True, False])
        self.assertEqual(len(joined), 2)
        self.assertEqual(inside, [True, True])  # the joined trip has a part inside the range


if __name__ == "__main__":
    unittest.main()
