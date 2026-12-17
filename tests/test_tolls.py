"""Tests for the local time of a toll, on cut-down API responses. No database and no API calls."""
import unittest

from pipeline.tolls import parse_tolls


def rows(*tolls):
    return parse_tolls({"route": {"tolls": list(tolls)}, "summary": {"currency": "USD"}})


def place(name, state, utc, local):
    return {"name": name, "road": "A road", "state": state, "timestamp_formatted": utc, "timestamp_localized": local}


class LocalTimes(unittest.TestCase):
    def test_barrier_keeps_the_plazas_own_time(self):
        row = rows({"type": "barrier", "tagCost": 4.75, **place("163rd St", "IL", "2026-11-13T02:37:34Z", "2026-11-12T20:37:34-06:00")})[0]
        self.assertEqual((row["time"], row["time_local"]), ("2026-11-13T02:37:34Z", "2026-11-12T20:37:34-06:00"))

    def test_ticket_across_a_time_zone_has_each_ends_time(self):
        row = rows({"type": "ticketSystem1", "tagCost": 30.58,
                    "start": place("Eastpoint", "IN", "2026-10-16T18:00:00Z", "2026-10-16T14:00:00-04:00"),
                    "end": place("Portage", "IN", "2026-10-16T21:16:44Z", "2026-10-16T16:16:44-05:00")})[0]
        self.assertEqual(row["entry_time_local"], "2026-10-16T14:00:00-04:00")
        self.assertEqual(row["time_local"], "2026-10-16T16:16:44-05:00")

    def test_express_lane_without_a_local_time_uses_its_states_zone(self):
        lane = {"type": "barrier", "isExpressLane": True, "name": "SH-183 West", "road": "I-820", "state": "TX", "tagCost": 19.88}
        summer, winter = rows({**lane, "arrival": {"time": "2026-10-24T16:16:13Z"}}, {**lane, "arrival": {"time": "2026-11-24T16:16:13Z"}})
        self.assertEqual(summer["time_local"], "2026-10-24T11:16:13-05:00")
        self.assertEqual(winter["time_local"], "2026-11-24T10:16:13-06:00")


if __name__ == "__main__":
    unittest.main()
