"""Settings read from .env (see .env.example). Paths are relative to the repo root."""
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

TOLLGURU_API_KEY = os.getenv("TOLLGURU_API_KEY", "")
TOLLGURU_URL = os.getenv("TOLLGURU_URL", "")
MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27017")
MONGO_DB = os.getenv("MONGO_DB", "tolltally")

RAW_DATA_DIR = (ROOT / os.getenv("RAW_DATA_DIR", "../gps-data-monthly-parquet")).resolve()
LAKE_DIR = ROOT / "data" / "lake" / "gps"          # GPS split by vehicle and UTC day
API_RESPONSES_DIR = ROOT / "data" / "api_responses"  # every raw API response, keyed by request hash
