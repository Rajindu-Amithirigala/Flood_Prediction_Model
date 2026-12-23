import argparse
import contextlib
import io
import json
import os
import sys
import time
import traceback

import numpy as np
import pandas as pd
import requests

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from build_flood_labels import build_basin_labels, load_station_levels
from build_training_table import BASIN_NAMES, basin_key, basin_rain, river_features
from build_water_level_dataset import FIELDS, parse_file
from download_dmc import HEADERS, safe_filename
from download_forecasts import (
    API as FORECAST_API,
    MODEL as FORECAST_MODEL,
    VARIABLES as FORECAST_VARIABLES,
)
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

# Everything the live pipeline keeps between runs lives in one small
# folder: locally data/live, on GitHub Actions a checkout of the
# live-data branch (LIVE_STATE_DIR). Report PDFs are only needed while
# they are parsed (LIVE_PDF_DIR; a temporary folder on GitHub).
LIVE_DIR = Path(os.environ.get("LIVE_STATE_DIR", ROOT / "data/live"))
PDF_DIR = Path(os.environ.get("LIVE_PDF_DIR", ROOT / "data/raw/dmc_reports"))

STATION_ROWS_FILE = LIVE_DIR / "station_rows.csv"   # parsed report rows
PARSED_FILES_FILE = LIVE_DIR / "parsed_files.csv"   # reports already read
IMERG_FILE = LIVE_DIR / "imerg.csv"                 # recent station pixels
FORECAST_FILE = LIVE_DIR / "jma_live.csv"
LOG_FILE = LIVE_DIR / "predictions_log.csv"
LATEST_CSV = LIVE_DIR / "latest.csv"
LATEST_JSON = LIVE_DIR / "latest.json"
HISTORY_JSON = LIVE_DIR / "history.json"

HORIZONS = [6, 12, 24]

# A basin's river state comes from its latest DMC report. Older than this
# and it is left out (the models impute it), as the training rows never
# saw a river state more than a day old.
MAX_REPORT_AGE = pd.Timedelta(hours=24)
# rain history kept: the longest window (7 days) plus slack
IMERG_KEEP = pd.Timedelta(days=9)
# report rows kept; thresholds missing from a report are filled from the
# same station's other rows, and the newest row per station is always kept
STATION_KEEP = pd.Timedelta(days=60)
# days of predictions in history.json (the CSV log keeps everything)
HISTORY_DAYS = 14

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
    print(f"[{pd.Timestamp.now(tz='UTC'):%Y-%m-%d %H:%M} UTC] {message}", flush=True)


def read_csv(path, **kwargs):
    return pd.read_csv(path, **kwargs) if path.exists() else None


# --------------------------------------------------------------------------
# DMC reports
# --------------------------------------------------------------------------

def is_water_level_title(title):
    # the training set's report list is every title with "level" in it
    # (Water Level, Water level & Rainfall, River Water Level, ...)
    return "level" in str(title).lower()


def update_dmc():
    """Download and parse the water-level reports on the first page of
    the DMC index (the 100 newest reports) that were not read before.
    Their station rows are added to STATION_ROWS_FILE."""
    parsed = read_csv(PARSED_FILES_FILE)
    if parsed is None:
        parsed = pd.DataFrame(columns=["file", "n_rows"])
    done = set(parsed["file"])

    PDF_DIR.mkdir(parents=True, exist_ok=True)
    new_rows, new_files = [], []
    for r in parse_page(get_page(0)):
        if not r["download_url"] or not is_water_level_title(r["title"]):
            continue
        if pd.isna(pd.to_datetime(r["date"], errors="coerce")):
            continue
        fname = (f"{r['date']}_{str(r['time']).replace(':', '-')}_"
                 f"{safe_filename(r['title'])}.pdf")
        if fname in done:
            continue
        path = PDF_DIR / fname
        if not path.exists():
            response = requests.get(r["download_url"], headers=HEADERS, timeout=60)
            response.raise_for_status()
            path.write_bytes(response.content)
            time.sleep(1)
        try:
            rows, _ = parse_file(str(path))
        except Exception as exc:  # noqa: BLE001 - one bad report must not stop the run
            log(f"could not parse {fname}: {type(exc).__name__}: {exc}")
            rows = []
        if not rows:
            log(f"no station rows read from {fname} (image report?)")
        new_rows += rows
        new_files.append({"file": fname, "n_rows": len(rows)})
        done.add(fname)

    if new_files:
        parsed = pd.concat([parsed, pd.DataFrame(new_files)], ignore_index=True)
        parsed.to_csv(PARSED_FILES_FILE, index=False)
    if new_rows:
        rows = pd.concat([read_csv(STATION_ROWS_FILE),
                          pd.DataFrame(new_rows, columns=FIELDS)], ignore_index=True)
        prune_station_rows(rows).to_csv(STATION_ROWS_FILE, index=False)
    log(f"DMC: {len(new_files)} new water-level reports, {len(new_rows)} station rows")


def prune_station_rows(rows):
    t = pd.to_datetime(rows["timestamp"], errors="coerce")
    keep = t >= t.max() - STATION_KEEP
    newest = t.groupby(rows["station"]).transform("max")
    return rows[keep | (t == newest)]


# --------------------------------------------------------------------------
# IMERG
# --------------------------------------------------------------------------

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
    log(f"IMERG file failed: {url}: {last_err}")
    return None


def earthdata_login():
    """NASA Earthdata login: from EARTHDATA_USERNAME / EARTHDATA_PASSWORD
    (GitHub secrets) if set, else the local ~/.netrc."""
    import earthaccess

    strategy = "environment" if os.environ.get("EARTHDATA_USERNAME") else "netrc"
    with contextlib.redirect_stdout(io.StringIO()):
        auth = earthaccess.login(strategy=strategy)
    if not auth or not auth.authenticated:
        raise RuntimeError(f"Earthdata login failed ({strategy})")


def update_imerg(now_utc):
    import earthaccess

    imerg = read_csv(IMERG_FILE)
    start = pd.Timestamp(imerg["timestamp_utc"].max()) + STEP
    if now_utc - start < STEP:
        return

    earthdata_login()
    with contextlib.redirect_stdout(io.StringIO()):
        granules = earthaccess.search_data(
            short_name=SHORT_NAME, version=VERSION, count=-1,
            temporal=(f"{start:%Y-%m-%dT%H:%M:%S}Z", f"{now_utc:%Y-%m-%dT%H:%M:%S}Z"),
        )
    urls = [u for u in map(opendap_url, granules) if u]
    if not urls:
        log("IMERG: no new files published yet")
        return

    session = earthaccess.get_requests_https_session()
    with ThreadPoolExecutor(OPENDAP_WORKERS) as pool:
        results = list(pool.map(lambda u: read_subset(session, u), urls))
    rows = [row for r in results if r for row in r[0]]
    n_bytes = sum(r[1] for r in results if r)
    failed = sum(r is None for r in results)

    new = pd.DataFrame(rows, columns=["timestamp_utc", "station", "rate_mm_per_hr"])
    new["rainfall_mm"] = new["rate_mm_per_hr"] * 0.5
    out = (pd.concat([imerg, new], ignore_index=True)
           .drop_duplicates(["timestamp_utc", "station"], keep="last")
           .sort_values(["timestamp_utc", "station"]))
    t = pd.to_datetime(out["timestamp_utc"])
    out[t >= t.max() - IMERG_KEEP].to_csv(IMERG_FILE, index=False)
    log(f"IMERG: {new['timestamp_utc'].nunique()} new half-hours "
        f"({n_bytes / 1e6:.2f} MB downloaded, {failed} files failed)")
    if failed:
        raise RuntimeError(f"{failed} IMERG files failed")


def rain_features(now_utc):
    """Rolling rain totals at the newest IMERG half-hour that the live
    system may use: at most now - LATENCY, as in training, or the newest
    stored one if IMERG is running late."""
    totals = rolling_totals(to_wide(read_csv(IMERG_FILE)))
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
    names = list(STATIONS)
    # one request for every station (the API takes lists of coordinates
    # and answers in the same order), retried: single connections from
    # GitHub's runners sometimes time out
    url = (f"{FORECAST_API}?latitude={','.join(str(STATIONS[n][0]) for n in names)}"
           f"&longitude={','.join(str(STATIONS[n][1]) for n in names)}"
           f"&models={FORECAST_MODEL}&timezone=GMT&hourly={FORECAST_VARIABLES}"
           f"&start_date={start}&end_date={end}")
    for attempt in range(1, RETRIES + 1):
        try:
            response = requests.get(url, timeout=60)
            response.raise_for_status()
            data = response.json()
            break
        except requests.RequestException as exc:
            if attempt == RETRIES:
                raise
            log(f"JMA forecast attempt {attempt} failed ({type(exc).__name__}), retrying")
            time.sleep(15 * attempt)
    if isinstance(data, dict):  # a single location comes back unwrapped
        data = [data]
    parts = []
    for name, d in zip(names, data):
        hourly = pd.DataFrame(d["hourly"])
        hourly.insert(0, "station", name)
        hourly["grid_lat"] = d["latitude"]
        hourly["grid_lon"] = d["longitude"]
        parts.append(hourly)
    pd.concat(parts, ignore_index=True).to_csv(FORECAST_FILE, index=False)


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
        out[f"threshold_{hours}h"] = p["threshold"].to_numpy()
        out[f"alert_{hours}h"] = p["alert"].to_numpy()
    out["confidence"] = p["confidence"].to_numpy()
    out["rain_24h_basin_mean"] = out["rain_24h_basin_mean"].round(1)
    out["fc_rain_next24h"] = out["fc_rain_next24h"].round(1)
    return out


def iso(t):
    return None if pd.isna(t) else pd.Timestamp(t).isoformat()


def num(v):
    return None if pd.isna(v) else float(v)


def horizon_entry(r, h, rule):
    """One basin and horizon for latest.json. past_catch: share of the
    floods that began in 2020-2025 that the alert caught this far ahead
    (out-of-fold CV, from the model card); for a rain-rule basin, the
    rain rule's share and its threshold."""
    rain_rule = rule.get("alert_rule") == "rain_threshold"
    return {
        "probability": num(r[f"p_{h}h"]),
        "threshold": num(r[f"threshold_{h}h"]),
        "alert": bool(r[f"alert_{h}h"]),
        "rain_threshold_mm": rule.get("rain_threshold_mm") if rain_rule else None,
        "past_catch": rule.get("cv_rain_recall_onset" if rain_rule else "cv_recall_onset"),
        "past_floods": rule.get("cv_onset_floods"),
    }


def write_outputs(out, now_utc, errors):
    out.to_csv(LATEST_CSV, index=False)
    # concat rather than append, so a log written with fewer columns
    # (before the thresholds were logged) still lines up
    log_df = pd.concat([read_csv(LOG_FILE), out], ignore_index=True)
    log_df.to_csv(LOG_FILE, index=False)

    card = load_card()
    basins = []
    for _, r in out.iterrows():
        rules = card["horizons"]["12"]["basins"][r["basin"]]
        basins.append({
            "basin": r["basin"],
            "confidence": r["confidence"],
            "alert_rule": rules.get("alert_rule", "model"),
            "report_time_sl": iso(r["report_time_sl"]),
            "report_age_h": num(r["report_age_h"]),
            "flood_now": None if pd.isna(r["flood_now"]) else int(r["flood_now"]),
            "rain_24h_mm": num(r["rain_24h_basin_mean"]),
            "forecast_next24h_mm": num(r["fc_rain_next24h"]),
            "horizons": {
                str(h): horizon_entry(r, h, card["horizons"][str(h)]["basins"][r["basin"]])
                for h in HORIZONS
            },
        })
    latest = {
        "run_time_utc": iso(now_utc),
        "run_time_sl": iso(now_utc + SL_UTC_OFFSET),
        "imerg_data_end_utc": iso(out["imerg_data_end_utc"].iloc[0]),
        "ok": not errors,
        "errors": errors,
        "basins": basins,
    }
    LATEST_JSON.write_text(json.dumps(latest, indent=2), encoding="utf-8")

    log_df = pd.read_csv(LOG_FILE, parse_dates=["run_time_sl"])
    recent = log_df[log_df["run_time_sl"] >= log_df["run_time_sl"].max()
                    - pd.Timedelta(days=HISTORY_DAYS)]
    history = [
        {"run_time_sl": iso(r["run_time_sl"]), "basin": r["basin"],
         **{f"p_{h}h": num(r[f"p_{h}h"]) for h in HORIZONS},
         **{f"alert_{h}h": bool(r[f"alert_{h}h"]) for h in HORIZONS},
         "rain_24h_mm": num(r["rain_24h_basin_mean"]),
         "flood_now": None if pd.isna(r["flood_now"]) else int(r["flood_now"])}
        for _, r in recent.iterrows()
    ]
    HISTORY_JSON.write_text(json.dumps(history), encoding="utf-8")


def step(name, errors, fn, *args):
    """Run one download step; a failure is recorded and the run goes on
    with the data already stored."""
    try:
        fn(*args)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"{name}: {type(exc).__name__}: {exc}")
        log(f"{name} FAILED")
        traceback.print_exc()


def seed():
    """Build the live state from the full local datasets (run once, then
    the pipeline keeps it up to date on its own)."""
    LIVE_DIR.mkdir(parents=True, exist_ok=True)
    final = pd.read_csv(ROOT / "data/final/water_levels.csv")
    parts = [final]
    ocr_file = ROOT / "data/intermediate/ocr_water_levels.csv"
    if ocr_file.exists():
        parts.append(pd.read_csv(ocr_file))
    old_live = ROOT / "data/live/live_water_levels.csv"
    if old_live.exists():
        old = pd.read_csv(old_live)
        parts.append(old[old["parsed_ok"].astype(bool)].drop(columns="parsed_ok"))
    rows = pd.concat(parts, ignore_index=True)
    rows = rows.drop_duplicates(["source_file", "station", "timestamp"])
    rows = prune_station_rows(rows)[FIELDS]
    rows.to_csv(STATION_ROWS_FILE, index=False)

    files = set(final["source_file"]) | set(rows["source_file"])
    old_index = ROOT / "data/live/dmc_live_reports.csv"
    if old_index.exists():
        files |= set(pd.read_csv(old_index)["file"])
    pd.DataFrame({"file": sorted(files), "n_rows": np.nan}).to_csv(
        PARSED_FILES_FILE, index=False)

    imerg = [pd.read_csv(p) for p in sorted(IMERG_DIR.glob("imerg_early_*.csv"))[-2:]]
    old_imerg = ROOT / "data/live/imerg_early_live.csv"
    if old_imerg.exists():
        imerg.append(pd.read_csv(old_imerg))
    imerg = (pd.concat(imerg, ignore_index=True)
             .drop_duplicates(["timestamp_utc", "station"], keep="last")
             .sort_values(["timestamp_utc", "station"]))
    t = pd.to_datetime(imerg["timestamp_utc"])
    imerg[t >= t.max() - IMERG_KEEP].to_csv(IMERG_FILE, index=False)

    for name in ["predictions_log.csv"]:
        src = ROOT / "data/live" / name
        if src.exists() and src.resolve() != (LIVE_DIR / name).resolve():
            (LIVE_DIR / name).write_bytes(src.read_bytes())
    log(f"seeded {LIVE_DIR}: {len(rows)} station rows, {len(files)} known "
        f"reports, IMERG {t.max() - IMERG_KEEP} to {t.max()}")


def main():
    ap = argparse.ArgumentParser(
        description="Fetch new data and predict floods for every basin now")
    ap.add_argument("--offline", action="store_true",
                    help="skip downloads, use what is already stored")
    ap.add_argument("--seed", action="store_true",
                    help="build the live state from the full local datasets")
    args = ap.parse_args()

    if args.seed:
        seed()
        return

    now_utc = pd.Timestamp.now(tz="UTC").tz_localize(None).floor("min")
    errors = []
    if not args.offline:
        step("DMC reports", errors, update_dmc)
        step("IMERG rain", errors, update_imerg, now_utc)
        step("JMA forecast", errors, update_forecasts, now_utc)

    base = read_csv(STATION_ROWS_FILE)
    with contextlib.redirect_stdout(io.StringIO()):  # batch-script chatter
        stations = load_station_levels(base=base)
    recent = stations[stations["timestamp"] >= stations["timestamp"].max()
                      - pd.Timedelta(days=10)]
    labels = build_basin_labels(recent)

    rows = live_rows(now_utc, recent, labels, rain_features(now_utc),
                     load_forecasts(FORECAST_FILE))
    out = predict_all(rows)
    write_outputs(out, now_utc, errors)

    show = out[["basin", "report_time_sl", "report_age_h", "flood_now",
                "rain_24h_basin_mean", "fc_rain_next24h", "p_6h", "alert_6h",
                "p_12h", "alert_12h", "p_24h", "alert_24h", "confidence"]].copy()
    show["report_time_sl"] = pd.to_datetime(show["report_time_sl"]).dt.strftime("%m-%d %H:%M")
    log(f"Predictions at {now_utc + SL_UTC_OFFSET:%Y-%m-%d %H:%M} Sri Lanka time, "
        f"IMERG to {out['imerg_data_end_utc'].iloc[0]:%m-%d %H:%M} UTC")
    print(show.to_string(index=False), flush=True)
    if errors:
        sys.exit("Run finished with errors: " + "; ".join(errors))


if __name__ == "__main__":
    main()
