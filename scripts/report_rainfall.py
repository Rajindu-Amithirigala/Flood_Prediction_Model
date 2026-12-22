import json
import re

import numpy as np
import pandas as pd
import pdfplumber

from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

PDF_DIR = ROOT / "data/raw/dmc_reports"
OCR_PAGE_DIR = ROOT / "data/intermediate/ocr_cache_fullpage"
STATIONS_FILE = ROOT / "data/intermediate/station_levels.csv"
WINDOWS_FILE = ROOT / "data/intermediate/report_rain_windows.csv"

# "24 Hr RF", "21 Hr RF in", "3 Hr RF", "RF In Last 03Hrs" in the header.
# The window is rain since 9:00 am (the rain day), so it grows through
# the day: 3 h at 12:30, 12 h at 21:30, 21 h at 06:30, 24 h at 09:30.
WINDOW_RE = re.compile(
    r"(\d{1,2})\s*h(?:ou)?rs?\.?\s*(?:R\s*/?\s*F|rain)"
    r"|last\s*(\d{1,2})\s*h(?:ou)?rs?",
    re.I,
)
RAIN_DAY_START_HOUR = 9

# a previous report counts as the same rain day / the previous day's
# 24 h total when its rain day starts within this of the current one
DAY_MATCH = pd.Timedelta(hours=1.5)


def window_from_text(text):
    hours = {int(a or b) for a, b in WINDOW_RE.findall(text or "")}
    hours = {h for h in hours if 1 <= h <= 24}
    return hours.pop() if len(hours) == 1 else np.nan


def window_from_time(timestamps):
    """Hours since the 9:00 am rain-day start, from the reading hour;
    the 9:30 report holds the full previous day (24 h). Agrees with the
    printed window for 99 % of the reports where it could be read."""
    hours = (timestamps.dt.hour - RAIN_DAY_START_HOUR) % 24
    return hours.replace(0, 24).astype(float)


def pdf_window(fname):
    path = PDF_DIR / fname
    try:
        with open(path, "rb") as f:
            if f.read(5) != b"%PDF-":
                return np.nan
        with pdfplumber.open(path) as pdf:
            return window_from_text(pdf.pages[0].extract_text())
    except Exception:  # noqa: BLE001 - unreadable file, window unknown
        return np.nan


def ocr_window(fname):
    path = OCR_PAGE_DIR / f"{fname}.json"
    if not path.exists():
        return np.nan
    tokens = json.loads(path.read_text(encoding="utf-8"))
    return window_from_text(" ".join(str(t[4]) for t in tokens))


def report_windows(files):
    """Rainfall window (hours) printed in each report's header. Cached."""
    cached = pd.DataFrame(columns=["source_file", "rain_window_h"])
    if WINDOWS_FILE.exists():
        cached = pd.read_csv(WINDOWS_FILE)
    todo = sorted(set(files) - set(cached["source_file"]))
    rows = []
    for fname in todo:
        hours = pdf_window(fname)
        if np.isnan(hours):
            hours = ocr_window(fname)
        rows.append({"source_file": fname, "rain_window_h": hours})
    if rows:
        cached = pd.concat([cached, pd.DataFrame(rows)], ignore_index=True)
        cached.to_csv(WINDOWS_FILE, index=False)
    return cached


def gauge_rain(stations):
    """Per station and report time, from the rain each DMC report prints
    for that gauge (rain since 9:00 am):
      gauge_today   rain since 9:00 am (mm)
      gauge_recent  rain rate since the station's previous report on the
                    same rain day (mm/h); since 9:00 am if it is the first
      gauge_24h     rain in the last 24 h (mm): today so far plus the
                    matching share of the previous day's 24 h total,
                    assuming that day's rain fell evenly
    Everything comes from the report itself, so it is known at report time.
    """
    windows = report_windows(stations["source_file"].dropna().unique())
    s = stations.merge(windows, on="source_file", how="left")
    s["rain_window_h"] = s["rain_window_h"].fillna(window_from_time(s["timestamp"]))
    s["day_start"] = (s["timestamp"].dt.floor("h")
                      - pd.to_timedelta(s["rain_window_h"], unit="h"))
    s = s.sort_values(["station", "timestamp"])

    parts = []
    for _, g in s.groupby("station"):
        rain = g["reported_rainfall_mm"].to_numpy(dtype=float)
        window = g["rain_window_h"].to_numpy(dtype=float)
        start = g["day_start"].to_numpy()
        n = len(g)
        recent = np.full(n, np.nan)
        last24 = np.full(n, np.nan)
        slack = DAY_MATCH.to_timedelta64()
        for i in range(n):
            if np.isnan(rain[i]):
                continue
            recent[i] = rain[i] / window[i]
            if i > 0 and abs(start[i - 1] - start[i]) <= slack \
                    and window[i - 1] < window[i] and not np.isnan(rain[i - 1]):
                recent[i] = max(0.0, rain[i] - rain[i - 1]) / (window[i] - window[i - 1])
            if window[i] >= 24:
                last24[i] = rain[i]
                continue
            # previous day's total: a 24 h report whose day ended at our start
            for j in range(i - 1, -1, -1):
                if start[j] < start[i] - np.timedelta64(30, "h"):
                    break
                if window[j] >= 24 and abs(
                        (start[j] + np.timedelta64(24, "h")) - start[i]) <= slack:
                    if not np.isnan(rain[j]):
                        last24[i] = rain[i] + rain[j] * (24 - window[i]) / 24
                    break
        parts.append(pd.DataFrame({
            "station": g["station"].to_numpy(),
            "timestamp": g["timestamp"].to_numpy(),
            "gauge_today": rain,
            "gauge_recent": recent,
            "gauge_24h": last24,
        }))
    return pd.concat(parts, ignore_index=True)


def main():
    stations = pd.read_csv(STATIONS_FILE, parse_dates=["timestamp"])
    windows = report_windows(stations["source_file"].dropna().unique())
    print("Rain window per report (hours, NaN = not found):")
    print(windows["rain_window_h"].value_counts(dropna=False).to_string())

    rain = gauge_rain(stations)
    print("\nShare of station rows with each gauge feature:")
    cols = ["gauge_today", "gauge_recent", "gauge_24h"]
    print(rain[cols].notna().mean().round(3).to_string())
    print(rain[cols].describe().round(1).to_string())


if __name__ == "__main__":
    main()
