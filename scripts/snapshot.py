"""A snapshot of my results in MongoDB, so a reviewer sees the whole fleet without re-running 11,600 API calls.

  python -m scripts.snapshot export   MongoDB -> data/snapshot/<collection>.jsonl.gz (about 14 MB, committed)
  python -m scripts.snapshot import   data/snapshot/ -> MongoDB (scripts/start.py does this when MongoDB is empty)

The full API responses (287 MB) stay out of git. From each one, the snapshot keeps the road driven, simplified to
within about 10 m (Douglas-Peucker): at map zoom it looks the same, and it's 9 times smaller.
"""
import gzip
import sys

import numpy as np
from bson import json_util
from pymongo import MongoClient

from pipeline.config import MONGO_DB, MONGO_URL, ROOT

SNAPSHOT_DIR = ROOT / "data" / "snapshot"
COLLECTIONS = ["vehicles", "vehicle_days", "trips", "tolls", "api_responses"]
TOLERANCE = 9  # in 1e-5 degrees, about 10 m


def decode(s: str) -> np.ndarray:
    """Google encoded polyline -> array of (lat, lng) in 1e-5 degrees."""
    values, i, n = [], 0, len(s)
    while i < n:
        shift = result = 0
        while True:
            b = ord(s[i]) - 63
            i += 1
            result |= (b & 0x1F) << shift
            shift += 5
            if b < 0x20:
                break
        values.append(~(result >> 1) if result & 1 else result >> 1)
    return np.cumsum(np.array(values, dtype=np.int64).reshape(-1, 2), axis=0)


def encode(points: np.ndarray) -> str:
    out = []
    for delta in np.diff(points, axis=0, prepend=[[0, 0]]).ravel().tolist():
        v = ~(delta << 1) if delta < 0 else delta << 1
        while v >= 0x20:
            out.append(chr((0x20 | (v & 0x1F)) + 63))
            v >>= 5
        out.append(chr(v + 63))
    return "".join(out)


def simplify(points: np.ndarray, tolerance: float) -> np.ndarray:
    """Douglas-Peucker: keep the points that are more than `tolerance` away from the line between kept points."""
    if len(points) < 3:
        return points
    keep = np.zeros(len(points), dtype=bool)
    keep[[0, -1]] = True
    pts = points.astype(float)
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        line = pts[b] - pts[a]
        rel = pts[a + 1:b] - pts[a]
        length = np.hypot(*line)
        dist = np.abs(line[0] * rel[:, 1] - line[1] * rel[:, 0]) / length if length else np.hypot(rel[:, 0], rel[:, 1])
        k = int(np.argmax(dist))
        if dist[k] > tolerance:
            keep[a + 1 + k] = True
            stack += [(a, a + 1 + k), (a + 1 + k, b)]
    return points[keep]


def export(db) -> None:
    SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)
    for name in COLLECTIONS:
        path = SNAPSHOT_DIR / f"{name}.jsonl.gz"
        with gzip.open(path, "wt", encoding="utf-8") as f:
            for doc in db[name].find().sort("_id", 1):
                if name == "api_responses" and doc.get("polyline"):
                    doc["polyline"] = encode(simplify(decode(doc["polyline"]), TOLERANCE))
                    doc["polyline_simplified_m"] = 10
                f.write(json_util.dumps(doc) + "\n")
        print(f"{path.relative_to(ROOT)}: {db[name].estimated_document_count():,} documents, "
              f"{path.stat().st_size / 1e6:.1f} MB", flush=True)


def import_(db) -> None:
    for name in COLLECTIONS:
        with gzip.open(SNAPSHOT_DIR / f"{name}.jsonl.gz", "rt", encoding="utf-8") as f:
            docs = [json_util.loads(line) for line in f]
        db[name].delete_many({})
        db[name].insert_many(docs)
        print(f"{name}: {len(docs):,} documents", flush=True)


if __name__ == "__main__":
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command not in ("export", "import"):
        sys.exit(__doc__)
    database = MongoClient(MONGO_URL)[MONGO_DB]
    export(database) if command == "export" else import_(database)
