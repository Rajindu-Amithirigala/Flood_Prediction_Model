import argparse
import contextlib
import csv
import io
import time

import numpy as np
import pandas as pd
import requests

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from build_flood_labels import build_basin_labels, load_station_levels
from build_training_table import BASIN_NAMES, basin_key, basin_rain, river_features
from build_water_level_dataset import FIELDS, parse_file
from download_dmc import HEADERS, safe_filename
from download_forecasts import fetch_station
from download_imerg import SHORT_NAME, STATIONS, VERSION, extract_point_values
from flood_model import load_card, predict
from forecast_features import HORIZONS as FORECAST_HORIZONS
from forecast_features import forecast_next, load_forecasts
from rainfall_features import (
    BASINS as RAIN_BASINS,
    IMERG_DIR,
    LATENCY,
    SL_UTC_OFFSET,
    STEP,
    rolling_totals,
    to_wide,
)
from scrape_dmc import get_page, parse_page


ROOT = Path(__file__).resolve().parents[1]
PDF_DIR = ROOT / "data/raw/dmc_reports"
LIVE_DIR = ROOT / "data/live"
IMERG_LIVE_FILE = LIVE_DIR / "imerg_early_live.csv"
REPORTS_LIVE_FILE = LIVE_DIR / "dmc_live_reports.csv"
LEVELS_LIVE_FILE = LIVE_DIR / "live_water_levels.csv"
FORECAST_LIVE_FILE = LIVE_DIR / "jma_live.csv"
LOG_FILE = LIVE_DIR / "predictions_log.csv"
LATEST_FILE = LIVE_DIR / "latest.csv"

HORIZONS = [6, 12, 24]

# A basin's river state comes from its latest DMC report. Older than this
# and it is left out (the models impute it), as the training rows never
# saw a river state more than a day old.
MAX_REPORT_AGE = pd.Timedelta(hours=24)
# history needed for the longest rain window (7 days) plus slack
RAIN_HISTORY = pd.Timedelta(days=8)

# IMERG half-hourly files hold the whole globe (~6.8 MB). OPeNDAP returns
# just a box around the stations (~33 KB), so a day costs ~1.6 MB.
OPENDAP_WORKERS = 4
RETRIES = 3
_lats = [lat for lat, _ in STATIONS.values()]
_lons = [lon for _, lon in STATIONS.values()]
LAT_SLICE = (round((min(_lats) + 89.95) / 0.1) - 2, round((max(_lats) + 89.95) / 0.1) + 2)
LON_SLICE = (round((min(_lons) + 179.95) / 0.1) - 2, round((max(_lons) + 179.95) / 0.1) + 2)
SUBSET = (
    ".dap.nc4?dap4.ce=/Grid/time;"
    f"/Grid/precipitation[0][{LON_SLICE[0]}:{LON_SLICE[1]}][{LAT_SLICE[0]}:{LAT_SLICE[1]}];"
    f"/Grid/lat[{LAT_SLICE[0]}:{LAT_SLICE[1]}];/Grid/lon[{LON_SLICE[0]}:{LON_SLICE[1]}]"
)


def log(message):
    print(f"[{pd.Timestamp.now():%Y-%m-%d %H:%M}] {message}", flush=True)


# --------------------------------------------------------------------------
# DMC reports
# --------------------------------------------------------------------------

def is_water_level_title(title):
    # the training set's report list is every title with "level" in it
    # (Water Level, Water level & Rainfall, River Water Level, ...)
    return "level" in str(title).lower()


def update_dmc():
    """Download water-level reports from the first page of the DMC index
    (the 100 newest reports) that are not on disk yet. Returns the file
    names of every water-level report the live pipeline has seen."""
    records = parse_page(get_page(0))
    seen = (pd.read_csv(REPORTS_LIVE_FILE) if REPORTS_LIVE_FILE.exists()
            else pd.DataFrame(columns=["file", "title", "date", "time", "url"]))
    new = []
    for r in records:
        if not r["download_url"] or not is_water_level_title(r["title"]):
            continue
        if pd.isna(pd.to_datetime(r["date"], errors="coerce")):
            continue
        fname = (f"{r['date']}_{str(r['time']).replace(':', '-')}_"
                 f"{safe_filename(r['title'])}.pdf")
        path = PDF_DIR / fname
        if not path.exists():
            response = requests.get(r["download_url"], headers=HEADERS, timeout=60)
            response.raise_for_status()
            path.write_bytes(response.content)
            time.sleep(1)
            new.append(fname)
        if fname not in set(seen["file"]):
            seen.loc[len(seen)] = [fname, r["title"], r["date"], r["time"],
                                   r["download_url"]]
    seen.to_csv(REPORTS_LIVE_FILE, index=False)
    log(f"DMC: {len(new)} new water-level reports downloaded")
    return list(seen["file"])


def parse_live_reports(files):
    """Station rows of live reports, parsed once and cached. Image-only
    reports give no rows here (OCR is left to the batch pipeline)."""
    cached = (pd.read_csv(LEVELS_LIVE_FILE) if LEVELS_LIVE_FILE.exists()
              else pd.DataFrame(columns=FIELDS + ["parsed_ok"]))
    done = set(cached["source_file"])
    rows = []
    for fname in files:
        if fname in done:
            continue
        try:
            parsed, _ = parse_file(str(PDF_DIR / fname))
        except Exception as exc:  # noqa: BLE001 - one bad report must not stop the run
            log(f"could not parse {fname}: {type(exc).__name__}: {exc}")
            parsed = []
        if parsed:
            rows += [{**r, "parsed_ok": True} for r in parsed]
        else:
            # marker row so the file is not re-tried every run
            rows.append({"source_file": fname, "parsed_ok": False})
            log(f"no station rows read from {fname} (image report?)")
    if rows:
        cached = pd.concat([cached, pd.DataFrame(rows)], ignore_index=True)
        cached.to_csv(LEVELS_LIVE_FILE, index=False)
    return cached[cached["parsed_ok"].astype(bool)].drop(columns="parsed_ok")


# --------------------------------------------------------------------------
# IMERG
# --------------------------------------------------------------------------

def imerg_last_time():
    """Start (UTC) of the newest half-hour already stored."""
    if IMERG_LIVE_FILE.exists():
        live = pd.read_csv(IMERG_LIVE_FILE, usecols=["timestamp_utc"])
        if len(live):
            return pd.Timestamp(live["timestamp_utc"].max())
    newest = sorted(IMERG_DIR.glob("imerg_early_*.csv"))[-1]
    return pd.Timestamp(pd.read_csv(newest, usecols=["timestamp_utc"])
                        ["timestamp_utc"].max())


def opendap_url(granule):
    for u in granule["umm"].get("RelatedUrls", []):
        if u.get("Type") == "USE SERVICE API" and "opendap" in u["URL"]:
            return u["URL"]
    return None


def read_subset(session, url):
    import xarray as xr

    last_err = None
    for attempt in range(1, RETRIES + 1):
        try:
            response = session.get(url + SUBSET, timeout=120)
            response.raise_for_status()
            with xr.open_dataset(io.BytesIO(response.content), engine="h5netcdf",
                                 group="Grid", decode_times=False) as ds:
                return extract_point_values(ds, STATIONS), len(response.content)
        except Exception as exc:  # noqa: BLE001 - retried, then reported
            last_err = exc
            time.sleep(2 * attempt)
    raise RuntimeError(f"{url}: {last_err}")


def update_imerg():
    import earthaccess

    start = imerg_last_time() + STEP
    now = pd.Timestamp.now(tz="UTC").tz_localize(None)
    if now - start < STEP:
        return
    with contextlib.redirect_stdout(io.StringIO()):
        earthaccess.login(strategy="all")
        granules = earthaccess.search_data(
            short_name=SHORT_NAME, version=VERSION, count=-1,
            temporal=(f"{start:%Y-%m-%dT%H:%M:%S}Z", f"{now:%Y-%m-%dT%H:%M:%S}Z"),
        )
    urls = [u for u in map(opendap_url, granules) if u]
    if not urls:
        log("IMERG: no new files published yet")
        return

    session = earthaccess.get_requests_https_session()
    rows, n_bytes, failed = [], 0, 0
    with ThreadPoolExecutor(OPENDAP_WORKERS) as pool:
        for result in pool.map(lambda u: _safe_read(session, u), urls):
            if result is None:
                failed += 1
                continue
            rows += result[0]
            n_bytes += result[1]

    df = pd.DataFrame(rows, columns=["timestamp_utc", "station", "rate_mm_per_hr"])
    df = df[pd.to_datetime(df["timestamp_utc"]) >= start]
    df["rainfall_mm"] = df["rate_mm_per_hr"] * 0.5
    df = df.sort_values(["timestamp_utc", "station"])
    df.to_csv(IMERG_LIVE_FILE, mode="a", index=False,
              header=not IMERG_LIVE_FILE.exists())
    log(f"IMERG: {df['timestamp_utc'].nunique()} new half-hours "
        f"({n_bytes / 1e6:.1f} MB downloaded, {failed} files failed)")


def _safe_read(session, url):
    try:
        return read_subset(session, url)
    except RuntimeError as exc:
        log(f"IMERG file failed: {exc}")
        return None


def rain_features(now_utc):
    """Rolling rain totals at the newest IMERG half-hour that the live
    system may use: at most now - LATENCY, as in training, or the newest
    stored one if IMERG is running late."""
    since = now_utc - RAIN_HISTORY
    parts = []
    for path in sorted(IMERG_DIR.glob("imerg_early_*.csv"))[-2:] + [IMERG_LIVE_FILE]:
        if path.exists():
            df = pd.read_csv(path)
            parts.append(df[pd.to_datetime(df["timestamp_utc"]) >= since])
    df = (pd.concat(parts, ignore_index=True)
          .drop_duplicates(["timestamp_utc", "station"], keep="last"))
    totals = rolling_totals(to_wide(df))
    data_end = min((now_utc - LATENCY).floor(STEP),
                   totals.dropna(how="all").index.max())
    out = totals.reindex([data_end])
    out.insert(0, "rain_data_end", data_end)
    return out


# --------------------------------------------------------------------------
# Forecast
# --------------------------------------------------------------------------

def update_forecasts(now_utc):
    """JMA rain per station from the run ~1 and ~2 days before each hour,
    for the last 3 days and the next 2 (the same fields as training)."""
    start = (now_utc - pd.Timedelta(days=3)).strftime("%Y-%m-%d")
    end = (now_utc + pd.Timedelta(days=2)).strftime("%Y-%m-%d")
    parts = []
    for name, (lat, lon) in STATIONS.items():
        hourly = fetch_station(lat, lon, start, end)
        hourly.insert(0, "station", name)
        parts.append(hourly)
        time.sleep(0.5)
    pd.concat(parts, ignore_index=True).to_csv(FORECAST_LIVE_FILE, index=False)
    return load_forecasts(FORECAST_LIVE_FILE)


# --------------------------------------------------------------------------
# Rows and predictions
# --------------------------------------------------------------------------

def live_rows(now_utc, stations, labels, rain, forecasts):
    """One row per basin at the current time, in the training table's
    layout: rain and forecast as of now, river state from the basin's
    latest DMC report if it is at most MAX_REPORT_AGE old."""
    now_sl = now_utc + SL_UTC_OFFSET
    parts = []
    for basin in BASIN_NAMES:
        row = {"basin": basin, "time_sl": now_sl, "time_utc": now_utc,
               "report_time_sl": pd.NaT, "flood_now": pd.NA,
               "major_flood_now": pd.NA, "n_stations_reported": 0,
               "river_n_flooding": np.nan}
        b = labels[(labels["basin"] == basin) & (labels["timestamp"] <= now_sl)]
        river = pd.DataFrame(index=[0])
        if len(b) and now_sl - b["timestamp"].iloc[-1] <= MAX_REPORT_AGE:
            last = b.iloc[-1]
            row.update(report_time_sl=last["timestamp"],
                       flood_now=last["flood_now"],
                       major_flood_now=last["major_flood_now"],
                       n_stations_reported=last["n_stations_reported"],
                       river_n_flooding=last["n_stations_flooding"])
            river = river_features(stations[stations["basin"] == basin],
                                   pd.DatetimeIndex([last["timestamp"]]))
            river = river.reset_index(drop=True)
        rain_stations = RAIN_BASINS[basin_key(basin)]
        for hours in FORECAST_HORIZONS:
            row[f"fc_rain_next{hours}h"] = forecast_next(
                forecasts, rain_stations, [now_utc], hours)[0]
        parts.append(pd.concat(
            [pd.DataFrame([row]), basin_rain(rain, basin), river], axis=1))
    rows = pd.concat(parts, ignore_index=True).copy()
    rows["report_age_h"] = ((rows["time_sl"] - rows["report_time_sl"])
                            .dt.total_seconds() / 3600).round(1)
    return rows


def predict_all(rows):
    card = load_card()
    out = rows[["basin", "time_sl", "report_time_sl", "report_age_h",
                "imerg_data_end_utc", "flood_now",
                "rain_24h_basin_mean", "fc_rain_next24h"]].copy()
    out = out.rename(columns={"time_sl": "run_time_sl"})
    for hours in HORIZONS:
        p = predict(rows, hours, card)
        out[f"p_{hours}h"] = p["probability"].to_numpy()
        out[f"alert_{hours}h"] = p["alert"].to_numpy()
    out["confidence"] = p["confidence"].to_numpy()
    out["rain_24h_basin_mean"] = out["rain_24h_basin_mean"].round(1)
    out["fc_rain_next24h"] = out["fc_rain_next24h"].round(1)
    return out


def main():
    ap = argparse.ArgumentParser(
        description="Fetch new data and predict floods for every basin now")
    ap.add_argument("--offline", action="store_true",
                    help="skip downloads, use what is already stored")
    args = ap.parse_args()

    LIVE_DIR.mkdir(parents=True, exist_ok=True)
    now_utc = pd.Timestamp.now(tz="UTC").tz_localize(None).floor("min")

    if args.offline:
        files = (list(pd.read_csv(REPORTS_LIVE_FILE)["file"])
                 if REPORTS_LIVE_FILE.exists() else [])
        forecasts = load_forecasts(FORECAST_LIVE_FILE)
    else:
        files = update_dmc()
        update_imerg()
        forecasts = update_forecasts(now_utc)

    with contextlib.redirect_stdout(io.StringIO()):  # batch-script chatter
        stations = load_station_levels(parse_live_reports(files))
    recent = stations[stations["timestamp"] >= stations["timestamp"].max()
                      - pd.Timedelta(days=10)]
    labels = build_basin_labels(recent)

    rows = live_rows(now_utc, recent, labels, rain_features(now_utc), forecasts)
    out = predict_all(rows)

    out.to_csv(LATEST_FILE, index=False)
    out.to_csv(LOG_FILE, mode="a", index=False, header=not LOG_FILE.exists(),
               quoting=csv.QUOTE_MINIMAL)

    show = out.drop(columns=["run_time_sl"]).copy()
    show["imerg_data_end_utc"] = pd.to_datetime(show["imerg_data_end_utc"]).dt.strftime("%m-%d %H:%M")
    show["report_time_sl"] = pd.to_datetime(show["report_time_sl"]).dt.strftime("%m-%d %H:%M")
    log(f"Predictions at {now_utc + SL_UTC_OFFSET:%Y-%m-%d %H:%M} Sri Lanka time")
    print(show.to_string(index=False), flush=True)


if __name__ == "__main__":
    main()
