import argparse
import json
import time
import urllib.request

import pandas as pd

from pathlib import Path

from download_imerg import STATIONS


ROOT = Path(__file__).resolve().parents[1]
OUTPUT_FILE = ROOT / "data/raw/forecasts/jma_gsm_previous_runs.csv"

# Open-Meteo Previous Runs API: hour v as forecast by the run about 1 day
# (previous_day1) or 2 days (previous_day2) before v. JMA GSM is the only
# model there archived back to 2020 (ECMWF, GFS, ICON, GEM start in 2024).
# Free for non-commercial use.
API = "https://previous-runs-api.open-meteo.com/v1/forecast"
MODEL = "jma_seamless"
VARIABLES = "precipitation_previous_day1,precipitation_previous_day2"


def fetch_station(lat, lon, start, end):
    url = (f"{API}?latitude={lat}&longitude={lon}&models={MODEL}"
           f"&timezone=GMT&hourly={VARIABLES}"
           f"&start_date={start}&end_date={end}")
    with urllib.request.urlopen(url, timeout=120) as response:
        data = json.load(response)
    hourly = pd.DataFrame(data["hourly"])
    hourly["grid_lat"] = data["latitude"]
    hourly["grid_lon"] = data["longitude"]
    return hourly


def main():
    ap = argparse.ArgumentParser(
        description="Download archived JMA rain forecasts at each station"
    )
    ap.add_argument("--start", default="2020-05-01")
    ap.add_argument("--end", default=pd.Timestamp.now(tz="UTC").strftime("%Y-%m-%d"))
    ap.add_argument("--out", default=str(OUTPUT_FILE))
    args = ap.parse_args()

    parts = []
    for name, (lat, lon) in STATIONS.items():
        hourly = fetch_station(lat, lon, args.start, args.end)
        hourly.insert(0, "station", name)
        parts.append(hourly)
        print(f"{name:<18} grid {hourly['grid_lat'].iloc[0]}, "
              f"{hourly['grid_lon'].iloc[0]}  "
              f"{hourly['precipitation_previous_day1'].notna().mean():.1%} filled")
        time.sleep(1)  # be gentle with the free API

    out = pd.concat(parts, ignore_index=True)
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    out.to_csv(args.out, index=False)
    print(f"{len(out)} rows -> {args.out}")


if __name__ == "__main__":
    main()
