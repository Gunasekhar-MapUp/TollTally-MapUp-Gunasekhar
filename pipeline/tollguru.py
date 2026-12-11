"""Client for the TollGuru GPS Tracks CSV upload API.

Every successful response is saved to data/api_responses/<request hash>.json.
The hash covers everything that changes the answer (CSV body and query parameters),
so sending the same request twice reads the file instead of spending an API call.
"""
import hashlib
import json
from datetime import datetime, timezone

import requests

from pipeline.config import API_RESPONSES_DIR, TOLLGURU_API_KEY, TOLLGURU_URL


class TollGuruError(Exception):
    pass


def to_csv(points) -> str:
    """points: (timestamp, latitude, longitude) tuples, oldest first -> CSV body the API expects."""
    lines = ["latitude,longitude,timestamp"]
    for ts, lat, lon in points:
        lines.append(f"{lat},{lon},{ts.astimezone(timezone.utc):%Y-%m-%dT%H:%M:%SZ}")
    return "\n".join(lines)  # no trailing newline, like MapUp's own gps-tracks-test-case.csv


def request_key(csv_body: str, params: dict) -> str:
    payload = json.dumps(params, sort_keys=True) + "\n" + csv_body
    return hashlib.sha256(payload.encode()).hexdigest()


def gps_tracks(csv_body: str, vehicle_id: str, vehicle_type: str, meta: dict | None = None) -> tuple[dict, bool]:
    """Return (response JSON, came_from_cache). meta is stored next to the response for humans.

    vehicle_id is sent as vehicleName, so every response says which truck it belongs to.
    """
    # mapProvider is required: without it the API answers 400 "only osrm is supported".
    params = {
        "mapProvider": "osrm",
        "vehicleName": vehicle_id,
        "vehicle": json.dumps({"type": vehicle_type}, separators=(",", ":")),
    }
    key = request_key(csv_body, params)
    path = API_RESPONSES_DIR / f"{key}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))["response"], True

    if not TOLLGURU_API_KEY:
        raise TollGuruError("TOLLGURU_API_KEY is not set (see .env.example)")
    resp = requests.post(
        TOLLGURU_URL,
        params=params,  # requests URI-encodes the JSON
        data=csv_body.encode(),
        headers={"x-api-key": TOLLGURU_API_KEY, "Content-Type": "text/csv"},
        timeout=180,
    )
    record = {
        "request": {"params": params, "rows": csv_body.count("\n"), **(meta or {})},
        "called_at": datetime.now(timezone.utc).isoformat(),
        "status": resp.status_code,
    }
    API_RESPONSES_DIR.mkdir(parents=True, exist_ok=True)
    if resp.status_code != 200:
        # Keep failures too (not used as cache), so we can see what went wrong without calling again.
        record["body"] = resp.text[:5000]
        record["aws_request_id"] = resp.headers.get("x-amzn-RequestId")
        (API_RESPONSES_DIR / f"{key}.error.json").write_text(json.dumps(record, indent=2), encoding="utf-8")
        raise TollGuruError(f"HTTP {resp.status_code}: {resp.text[:300]}")

    record["response"] = resp.json()
    path.write_text(json.dumps(record, indent=1), encoding="utf-8")
    return record["response"], False
