"""
Fetch and cache real NASA ORNL DAAC MODIS MOD13Q1 (250m, 16-day) NDVI
time-series across key pan-India agricultural belts (Punjab, Haryana,
Uttar Pradesh, West Bengal, Delhi-NCR).

Uses agricultural pixel coordinates (3x3 km window, 75th percentile of valid
pixels) so urban buildings/roads do not skew crop vegetation readings.
No API key required: https://modis.ornl.gov/rst/api/v1
"""

import json
import os
from datetime import datetime
import numpy as np
import requests

BASE_URL = "https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset"
CACHE_PATH = os.path.join(os.path.dirname(__file__), "nasa_modis_ndvi_cache.json")

# Rural agricultural coordinates inside each target district
PAN_INDIA_DISTRICTS = [
    {"id": "PB_001", "name": "Amritsar",          "state": "Punjab",        "lat": 31.7100, "lon": 74.7600},
    {"id": "PB_002", "name": "Ludhiana",          "state": "Punjab",        "lat": 30.7850, "lon": 75.4800},
    {"id": "PB_003", "name": "Patiala",           "state": "Punjab",        "lat": 30.3750, "lon": 76.1500},
    {"id": "PB_004", "name": "Jalandhar",         "state": "Punjab",        "lat": 31.2200, "lon": 75.4200},
    {"id": "PB_005", "name": "Sangrur",           "state": "Punjab",        "lat": 30.1300, "lon": 75.8000},
    {"id": "HR_001", "name": "Karnal",            "state": "Haryana",       "lat": 29.7900, "lon": 76.9200},
    {"id": "HR_002", "name": "Kurukshetra",       "state": "Haryana",       "lat": 29.9850, "lon": 76.5900},
    {"id": "HR_003", "name": "Ambala",            "state": "Haryana",       "lat": 30.4600, "lon": 77.0100},
    {"id": "UP_001", "name": "Shamli",            "state": "Uttar Pradesh", "lat": 29.4500, "lon": 77.2100},
    {"id": "UP_002", "name": "Meerut",            "state": "Uttar Pradesh", "lat": 29.1400, "lon": 77.6200},
    {"id": "WB_001", "name": "North 24 Parganas", "state": "West Bengal",   "lat": 22.8400, "lon": 88.6500},
    {"id": "WB_002", "name": "Purba Bardhaman",   "state": "West Bengal",   "lat": 23.1800, "lon": 88.0900},
    {"id": "WB_003", "name": "Hooghly",           "state": "West Bengal",   "lat": 22.8120, "lon": 88.2310},
    {"id": "DL_001", "name": "Delhi-NCR",         "state": "Delhi",         "lat": 28.8100, "lon": 77.0100},
]

# 2026 Kharif maturation -> harvest window (7 composite passes: Jul 28 -> Nov 01)
START_DATE = "A2026209"
END_DATE = "A2026305"


def fetch_district_series(d: dict) -> list:
    params = {
        "latitude": d["lat"],
        "longitude": d["lon"],
        "band": "250m_16_days_NDVI",
        "startDate": START_DATE,
        "endDate": END_DATE,
        "kmAboveBelow": 1,
        "kmLeftRight": 1,
    }
    resp = requests.get(BASE_URL, params=params, headers={"Accept": "application/json"}, timeout=30)
    resp.raise_for_status()
    payload = resp.json()
    scale = float(payload.get("scale", 0.0001))
    rows = []
    for item in payload.get("subset", []):
        raw = [v * scale for v in item.get("data", []) if 0 < v <= 10000]
        if not raw:
            continue
        # 75th percentile captures cropped farmland while filtering out roads/structures
        ndvi_val = round(float(np.percentile(raw, 75)), 4)
        rows.append({
            "date": item["calendar_date"],
            "modis_date": item["modis_date"],
            "tile": item.get("tile"),
            "district_id": d["id"],
            "district_name": d["name"],
            "state": d["state"],
            "lat": d["lat"],
            "lon": d["lon"],
            "ndvi": ndvi_val,
            "pixel_count": len(raw),
            "source": "NASA_ORNL_MODIS_MOD13Q1",
        })
    return rows


def main():
    all_records = []
    for d in PAN_INDIA_DISTRICTS:
        print(f"Fetching NASA MODIS NDVI for {d['name']} ({d['state']})...", flush=True)
        rows = fetch_district_series(d)
        print(f"  -> {len(rows)} composite passes; latest={rows[-1]['ndvi'] if rows else None} on {rows[-1]['date'] if rows else None}")
        all_records.extend(rows)

    out = {
        "source": "NASA ORNL DAAC MODIS MOD13Q1 (250m 16-day NDVI)",
        "api": BASE_URL,
        "window": {"start_modis": START_DATE, "end_modis": END_DATE},
        "fetched_at": datetime.now().isoformat(),
        "districts_count": len(PAN_INDIA_DISTRICTS),
        "records": all_records,
    }
    with open(CACHE_PATH, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    print(f"Saved {len(all_records)} real MODIS records to {CACHE_PATH}")


if __name__ == "__main__":
    main()
