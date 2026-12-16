"""Client for the TollGuru GPS Tracks CSV upload API.

Every successful response is saved to data/api_responses/<request hash>.json.
The hash covers everything that changes the answer (CSV body and query parameters),
so sending the same request twice reads the file instead of spending an API call.
"""
import hashlib
import json
import time
from datetime import datetime, timezone

import requests

from pipeline.config import API_RESPONSES_DIR, TOLLGURU_API_KEY, TOLLGURU_URL

MAX_TRIES = 6           # waits 2, 4, 8, 16, 32 s between tries: about a minute in total
RETRY_STATUS = {502, 503, 504}  # the server or gateway had a hiccup: worth trying again
# A 500 "error while getting map matching response" is retried ONCE: on 11 Dec a trip failed with it
# and the same request worked on the next try. Other 500s and 400s aren't retried: the same request
# fails the same way, and every try costs a call.
MAP_MATCHING_ERROR = "error while getting map matching response"


class TollGuruError(Exception):
    pass


class RateLimited(TollGuruError):
    """Still told to slow down (429) after every retry: stop the run, re-run later to continue."""


def to_csv(points) -> str:
    """points: (timestamp, latitude, longitude) tuples, oldest first -> CSV body the API expects."""
    lines = ["latitude,longitude,timestamp"]
    for ts, lat, lon in points:
        lines.append(f"{lat},{lon},{ts.astimezone(timezone.utc):%Y-%m-%dT%H:%M:%SZ}")
    return "\n".join(lines)  # no trailing newline, like MapUp's own gps-tracks-test-case.csv


def request_key(csv_body: str, params: dict) -> str:
    payload = json.dumps(params, sort_keys=True) + "\n" + csv_body
    return hashlib.sha256(payload.encode()).hexdigest()


def build_params(vehicle_id: str, vehicle_type: str, height_ft: float | None = None) -> dict:
    """vehicle_id is sent as vehicleName, so every response says which truck it belongs to.
    Leave height_ft out when it's unknown: some roads price by height (docs/tolltally-improvements.md, idea 1)."""
    vehicle = {"type": vehicle_type}
    if height_ft is not None:
        vehicle["height"] = {"value": height_ft, "unit": "feet"}
    # mapProvider is required: without it the API answers 400 "only osrm is supported".
    return {
        "mapProvider": "osrm",
        "vehicleName": vehicle_id,
        "vehicle": json.dumps(vehicle, separators=(",", ":")),
    }


def _post(params: dict, csv_body: str) -> requests.Response:
    """POST with retries. Network errors and 502/503/504: wait and try again.
    429 (too many requests): wait as long as the server asks (Retry-After), or back off."""
    wait, retried_map_matching = 2, False
    for attempt in range(1, MAX_TRIES + 1):
        try:
            resp = requests.post(
                TOLLGURU_URL,
                params=params,  # requests URI-encodes the JSON
                data=csv_body.encode(),
                headers={"x-api-key": TOLLGURU_API_KEY, "Content-Type": "text/csv"},
                timeout=180,
            )
            if resp.status_code == 500 and MAP_MATCHING_ERROR in resp.text and not retried_map_matching:
                retried_map_matching = True
            elif resp.status_code not in RETRY_STATUS | {429}:
                return resp
            reason = f"HTTP {resp.status_code}"
            if resp.status_code == 429 and resp.headers.get("Retry-After", "").isdigit():
                wait = int(resp.headers["Retry-After"])
        except (requests.ConnectionError, requests.Timeout) as e:
            resp, reason = None, type(e).__name__
        if attempt == MAX_TRIES:
            break
        print(f"    API {reason}, waiting {wait}s before try {attempt + 1}/{MAX_TRIES}")
        time.sleep(wait)
        wait = min(wait * 2, 60)
    if resp is not None and resp.status_code == 429:
        raise RateLimited(f"still rate-limited after {MAX_TRIES} tries")
    if resp is None:
        raise TollGuruError(f"{reason} after {MAX_TRIES} tries")
    return resp


def gps_tracks(csv_body: str, vehicle_id: str, vehicle_type: str, meta: dict | None = None,
               height_ft: float | None = None) -> tuple[dict, bool]:
    """Return (response JSON, came_from_cache). meta is stored next to the response for humans."""
    params = build_params(vehicle_id, vehicle_type, height_ft)
    key = request_key(csv_body, params)
    path = API_RESPONSES_DIR / f"{key}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))["response"], True

    if not TOLLGURU_API_KEY:
        raise TollGuruError("TOLLGURU_API_KEY is not set (see .env.example)")
    resp = _post(params, csv_body)
    record = {
        "request": {"params": params, "rows": csv_body.count("\n"), **(meta or {})},
        "called_at": datetime.now(timezone.utc).isoformat(),
        "status": resp.status_code,
    }
    API_RESPONSES_DIR.mkdir(parents=True, exist_ok=True)
    if resp.status_code != 200:
        # Keep failures too (not used as cache), so I can see what went wrong without calling again.
        record["body"] = resp.text[:5000]
        record["aws_request_id"] = resp.headers.get("x-amzn-RequestId")
        (API_RESPONSES_DIR / f"{key}.error.json").write_text(json.dumps(record, indent=2), encoding="utf-8")
        raise TollGuruError(f"HTTP {resp.status_code}: {resp.text[:300]}")

    record["response"] = resp.json()
    path.write_text(json.dumps(record, indent=1), encoding="utf-8")
    return record["response"], False
