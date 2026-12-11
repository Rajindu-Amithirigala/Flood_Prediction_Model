"""Rolling rainfall features from IMERG Early half-hourly station pixels.

Shared by training and the live pipeline, so both see identical features.

Time conventions
----------------
* All times here are UTC and tz-naive, like the IMERG CSVs.
* IMERG stamps each half-hour with its START time: the row at 00:00 is
  rain that fell 00:00-00:30. We index features by the interval END,
  so a feature at time t only uses rain that had fallen by t.
* IMERG Early is published about 4 hours after the rain falls.
  features_at(features, T) uses only rain that ended by T - LATENCY,
  which is what the live system can actually see at time T.
* DMC report times are Sri Lanka time (UTC+5:30); convert them with
  sl_to_utc() before calling features_at().

Missing data
------------
Missing half-hours are gaps, not zero rain: any rolling total whose
window touches a gap is NaN, and so is the basin value when any
station's total is NaN.
"""

import argparse
import glob

import numpy as np
import pandas as pd

from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
IMERG_DIR = ROOT / "data/intermediate/imerg"
OUTPUT_FILE = ROOT / "data/intermediate/rainfall_features.parquet"

STEP = pd.Timedelta(minutes=30)
LATENCY = pd.Timedelta(hours=4)
SL_UTC_OFFSET = pd.Timedelta(hours=5, minutes=30)

# window length in hours -> column label
WINDOWS = {
    0.5: "30m",
    1: "1h",
    3: "3h",
    6: "6h",
    12: "12h",
    24: "24h",
    48: "48h",
}

STATIONS = [
    "Nagalagam Street",
    "Hanwella",
    "Glencourse",
    "Holombuwa",
    "Deraniyagala",
    "Kitulgala",
    "Norwood",
]


def station_key(name):
    return name.lower().replace(" ", "_")


def sl_to_utc(timestamps):
    """Sri Lanka local time (tz-naive) -> UTC (tz-naive)."""
    return pd.to_datetime(timestamps) - SL_UTC_OFFSET


def load_imerg(imerg_dir=IMERG_DIR):
    """Read the monthly IMERG CSVs into a wide table of half-hourly
    rainfall (mm): index = interval end (UTC), one column per station,
    on a complete 30-minute grid where gaps are NaN."""
    files = sorted(glob.glob(str(Path(imerg_dir) / "imerg_early_*.csv")))
    if not files:
        raise FileNotFoundError(f"no imerg_early_*.csv in {imerg_dir}")

    df = pd.concat((pd.read_csv(f) for f in files), ignore_index=True)
    return to_wide(df)


def to_wide(df):
    """Long IMERG rows (timestamp_utc, station, rainfall_mm) -> wide grid.
    Also used by the live pipeline on freshly downloaded rows."""
    df = df.copy()
    df["interval_end"] = pd.to_datetime(df["timestamp_utc"]) + STEP

    unknown = set(df["station"]) - set(STATIONS)
    if unknown:
        raise ValueError(f"unknown stations in IMERG data: {unknown}")

    # negative rates would be bad data, not rain
    df.loc[df["rainfall_mm"] < 0, "rainfall_mm"] = np.nan

    wide = df.pivot_table(
        index="interval_end",
        columns="station",
        values="rainfall_mm",
        aggfunc="first",
        dropna=False,
    )

    grid = pd.date_range(wide.index.min(), wide.index.max(), freq=STEP)
    wide = wide.reindex(index=grid, columns=STATIONS)
    wide.index.name = "interval_end"

    return wide


def rolling_totals(wide):
    """Rolling rainfall totals (mm) per station and for the basin.

    Row t holds totals over the window ending at t. Columns:
      rain_<window>_<station>   e.g. rain_24h_hanwella
      rain_<window>_basin_mean  mean of the 7 station totals
      rain_<window>_basin_max   wettest station
    """
    columns = {}

    for hours, label in WINDOWS.items():
        n = int(hours * 2)
        totals = wide.rolling(n, min_periods=n).sum()

        for station in STATIONS:
            columns[f"rain_{label}_{station_key(station)}"] = totals[station]

        columns[f"rain_{label}_basin_mean"] = totals.mean(axis=1, skipna=False)
        columns[f"rain_{label}_basin_max"] = totals.max(axis=1, skipna=False)

    features = pd.DataFrame(columns, index=wide.index)
    return features


def features_at(features, query_times_utc, latency=LATENCY):
    """Feature rows as the live system would see them at each query time.

    For query time T, returns the totals for windows ending at the last
    half-hour boundary <= T - latency. Index = the query times; the
    column `rain_data_end` says which interval end was used. Rows are
    NaN when that time falls outside the IMERG data.
    """
    query = pd.DatetimeIndex(pd.to_datetime(query_times_utc))
    data_end = (query - latency).floor(STEP)

    out = features.reindex(data_end)
    out.index = query
    out.index.name = "time_utc"
    out.insert(0, "rain_data_end", data_end)

    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--imerg-dir", default=str(IMERG_DIR))
    ap.add_argument("--out", default=str(OUTPUT_FILE))
    args = ap.parse_args()

    wide = load_imerg(args.imerg_dir)
    gaps = int(wide.isna().any(axis=1).sum())
    print(
        f"IMERG grid: {wide.index.min()} to {wide.index.max()} (interval ends, UTC), "
        f"{len(wide)} half-hours, {gaps} with a missing station"
    )

    features = rolling_totals(wide)
    features.to_parquet(args.out)

    print(f"Features: {features.shape[1]} columns -> {args.out}")


if __name__ == "__main__":
    main()
