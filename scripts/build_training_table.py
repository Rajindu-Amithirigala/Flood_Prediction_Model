"""Build the training table: one row per DMC report time.

Each row answers "standing at this report, will the Kelani basin flood
within the next 6 / 12 / 24 hours?" using only what was known then.

Features (prefix = group)
  rain_*    rolling IMERG totals, 4 h latency (rainfall_features.py)
  river_*   station levels as % of minor flood level, their rate of
            change, and how many stations are flooding now
  season_*  day of year as sine / cosine

Targets: flood_next_{6,12,24}h, nullable, with label_source_{N}h saying
how each label was decided:
  observed       a report inside the window decides it
  assumed_gap    no flood report inside the window and the next report
                 after it shows no flood: DMC publishes mostly when
                 flooding is possible, so the gap is taken as calm
  unknown_*      not knowable (gap next to a flood, missing station
                 readings, an unreadable report, or end of data)

Split: rows from 2026 are the held-out test set. Earlier rows get a
cv_fold: one contiguous time block per flood episode, for
leave-one-episode-out cross-validation.
"""

import numpy as np
import pandas as pd
import pdfplumber

from pathlib import Path

from rainfall_features import (
    OUTPUT_FILE as RAIN_FEATURES_FILE,
    features_at,
    sl_to_utc,
    station_key,
)


ROOT = Path(__file__).resolve().parents[1]

LABELS_FILE = ROOT / "data/intermediate/flood_labels.csv"
STATIONS_FILE = ROOT / "data/intermediate/station_levels.csv"
PARSE_LOG = ROOT / "data/intermediate/parse_log.csv"
WATER_LEVEL_FILES = ROOT / "data/intermediate/water_level_files.csv"
PDF_DIR = ROOT / "data/raw/dmc_reports"
UNREADABLE_CACHE = ROOT / "data/intermediate/unreadable_reports.csv"
OUTPUT_FILE = ROOT / "data/final/training_table.parquet"

HORIZONS = [6, 12, 24]
TEST_START = pd.Timestamp("2026-01-01")

# a station's previous reading older than this is too stale for a rate
MAX_RATE_GAP = pd.Timedelta(hours=25)
# flood_now rows less than this apart belong to the same episode
# (same rule as event_diagnostic.py)
EPISODE_GAP = pd.Timedelta(hours=24)


# --------------------------------------------------------------------------
# Unreadable reports
# --------------------------------------------------------------------------

def find_unreadable_reports():
    """Publication times of water-level reports we could not read.

    These include images saved as .pdf, scanned PDFs with no text,
    and tables the parser could not match. Regional reports that simply
    do not cover the Kelani are not counted. Cached, because telling
    those apart means opening the PDFs.
    """
    if UNREADABLE_CACHE.exists():
        cached = pd.read_csv(UNREADABLE_CACHE, parse_dates=["published"])
        return cached

    log = pd.read_csv(PARSE_LOG)
    candidates = set(log.loc[log["message"].str.contains(
        "zero Kelani|invalid pdf", regex=True), "file"])
    candidates &= set(pd.read_csv(WATER_LEVEL_FILES)["filename"])

    rows = []
    for fname in sorted(candidates):
        path = PDF_DIR / fname
        with open(path, "rb") as f:
            is_pdf = f.read(5) == b"%PDF-"

        if not is_pdf:
            reason = "not_a_pdf"
        else:
            with pdfplumber.open(path) as pdf:
                text = " ".join(
                    (page.extract_text() or "") for page in pdf.pages
                )
            squashed = text.lower().replace(" ", "")
            if not text.strip():
                reason = "scanned_no_text"
            elif "kelani" not in squashed:
                continue  # a regional report without Kelani stations
            else:
                reason = "table_not_parsed"

        published = pd.to_datetime(
            fname[:16], format="%Y-%m-%d_%H-%M", errors="coerce"
        )
        if pd.isna(published):  # time missing in the filename
            published = pd.to_datetime(fname[:10], errors="coerce")
        if pd.isna(published):
            continue

        rows.append({"file": fname, "published": published, "reason": reason})

    out = pd.DataFrame(rows).sort_values("published")
    out.to_csv(UNREADABLE_CACHE, index=False)
    return out


# --------------------------------------------------------------------------
# Targets
# --------------------------------------------------------------------------

def build_targets(labels, unreadable_times, hours):
    """flood_next_{hours}h for every report time. See module docstring."""
    times = labels["timestamp"].to_numpy()
    flood = labels["flood_now"].to_numpy(dtype="float")  # NaN = unknown
    unreadable = np.sort(unreadable_times.to_numpy())
    horizon = np.timedelta64(int(hours), "h")

    target = np.full(len(labels), np.nan)
    source = np.empty(len(labels), dtype=object)

    for i, t in enumerate(times):
        end = t + horizon
        lo = i + 1
        hi = np.searchsorted(times, end, side="right")  # reports in (t, end]
        inside = flood[lo:hi]

        if (inside == 1).any():
            target[i], source[i] = 1, "observed"
            continue

        if np.isnan(inside).any():
            source[i] = "unknown_station_missing"
            continue

        # No flood seen inside the window. The stretch after the last
        # report we have (inside the window, or t itself) is uncovered
        # unless a report sits exactly at the window end.
        last_time = times[hi - 1] if hi > lo else t
        covered = last_time == end

        # an unreadable report anywhere we rely on could hide a flood
        check_until = end if covered else (
            times[hi] if hi < len(times) else end
        )
        a = np.searchsorted(unreadable, t, side="right")
        b = np.searchsorted(unreadable, check_until, side="right")
        if b > a:
            source[i] = "unknown_unreadable_report"
            continue

        if covered:
            target[i], source[i] = 0, "observed"
            continue

        if hi == lo and flood[i] == 1:
            source[i] = "unknown_gap_next_to_flood"
            continue

        if hi == lo and np.isnan(flood[i]):
            source[i] = "unknown_station_missing"
            continue

        if hi >= len(times):
            source[i] = "unknown_end_of_data"
            continue

        after = flood[hi]
        if np.isnan(after) or after == 1:
            source[i] = "unknown_gap_next_to_flood"
            continue

        target[i] = 0
        source[i] = "observed" if hi > lo else "assumed_gap"

    return pd.array(target, dtype="Int64"), source


# --------------------------------------------------------------------------
# River-state features
# --------------------------------------------------------------------------

def river_features(stations, report_times):
    """Per-station level (% of minor flood level) and its rate of
    change (percentage points per hour) at each report time."""
    s = stations.dropna(subset=["water_level_curr", "minor_flood_level"]).copy()
    s = s.sort_values(["station", "timestamp"])
    s["pct"] = s["water_level_curr"] / s["minor_flood_level"] * 100

    prev_time = s.groupby("station")["timestamp"].shift()
    prev_pct = s.groupby("station")["pct"].shift()
    gap = s["timestamp"] - prev_time
    s["rate"] = (s["pct"] - prev_pct) / (gap.dt.total_seconds() / 3600)
    s.loc[gap > MAX_RATE_GAP, "rate"] = np.nan

    s["key"] = s["station"].map(station_key)
    pct = s.pivot_table(index="timestamp", columns="key", values="pct")
    rate = s.pivot_table(index="timestamp", columns="key", values="rate")

    out = pd.concat(
        [pct.add_prefix("river_pct_"), rate.add_prefix("river_rate_")],
        axis=1,
    ).reindex(report_times)

    out["river_pct_max"] = pct.reindex(report_times).max(axis=1)
    out["river_rate_max"] = rate.reindex(report_times).max(axis=1)
    return out


# --------------------------------------------------------------------------
# Split
# --------------------------------------------------------------------------

def cv_folds(labels):
    """One contiguous block per flood episode in the training period,
    with boundaries halfway between consecutive episodes."""
    train = labels[labels["timestamp"] < TEST_START]
    flood_times = train.loc[train["flood_now"] == 1, "timestamp"]

    new_episode = flood_times.diff().isna() | (flood_times.diff() > EPISODE_GAP)
    episode = new_episode.cumsum()
    bounds = flood_times.groupby(episode).agg(["min", "max"])

    cuts = [
        bounds["max"].iloc[k] + (bounds["min"].iloc[k + 1] - bounds["max"].iloc[k]) / 2
        for k in range(len(bounds) - 1)
    ]

    fold = np.searchsorted(np.array(cuts, dtype="datetime64[ns]"),
                           labels["timestamp"].to_numpy(), side="right")
    fold = pd.array(fold, dtype="Int64")
    fold[labels["timestamp"].to_numpy() >= TEST_START] = pd.NA
    return fold, len(bounds)


# --------------------------------------------------------------------------

def main():
    labels = pd.read_csv(LABELS_FILE, parse_dates=["timestamp"])
    labels = labels.sort_values("timestamp").reset_index(drop=True)
    for column in ["flood_now", "major_flood_now"]:
        labels[column] = labels[column].astype("Int64")

    stations = pd.read_csv(STATIONS_FILE, parse_dates=["timestamp"])
    unreadable = find_unreadable_reports()
    print(f"Unreadable water-level reports: {len(unreadable)} "
          f"{unreadable['reason'].value_counts().to_dict()}")

    table = pd.DataFrame({
        "time_sl": labels["timestamp"],
        "time_utc": sl_to_utc(labels["timestamp"]).to_numpy(),
        "flood_now": labels["flood_now"],
        "major_flood_now": labels["major_flood_now"],
        "n_stations_reported": labels["n_stations_reported"],
    })

    # rainfall: what the live system would see at each report time
    rain = features_at(pd.read_parquet(RAIN_FEATURES_FILE), table["time_utc"])
    rain = rain.rename(columns={"rain_data_end": "imerg_data_end_utc"})
    table = pd.concat([table, rain.reset_index(drop=True)], axis=1)

    river = river_features(stations, labels["timestamp"])
    river["river_n_flooding"] = labels["n_stations_flooding"].to_numpy()
    table = pd.concat([table, river.reset_index(drop=True)], axis=1)

    day = table["time_sl"].dt.dayofyear
    table["season_sin"] = np.sin(2 * np.pi * day / 365.25)
    table["season_cos"] = np.cos(2 * np.pi * day / 365.25)

    for hours in HORIZONS:
        target, source = build_targets(labels, unreadable["published"], hours)
        table[f"flood_next_{hours}h"] = target
        table[f"label_source_{hours}h"] = source

    table["split"] = np.where(table["time_sl"] >= TEST_START, "test", "train")
    table["cv_fold"], n_folds = cv_folds(labels)

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    table.to_parquet(OUTPUT_FILE, index=False)

    summarise(table, n_folds)


def summarise(table, n_folds):
    groups = {p: [c for c in table.columns if c.startswith(p)]
              for p in ["rain_", "river_", "season_"]}
    print(f"\nRows: {len(table)}  ({table['time_sl'].min()} to "
          f"{table['time_sl'].max()}, Sri Lanka time)")
    print("Feature columns: " + ", ".join(
        f"{p.rstrip('_')} {len(c)}" for p, c in groups.items()))
    print(f"Training folds (flood episodes before {TEST_START.date()}): {n_folds}")

    for hours in HORIZONS:
        t = f"flood_next_{hours}h"
        print(f"\n{t}")
        print(table[f"label_source_{hours}h"].value_counts().to_string())
        known = table[table[t].notna()]
        summary = known.groupby("split")[t].agg(rows="size", floods="sum")
        not_now = known[known["flood_now"] == 0]
        summary["onset_floods"] = not_now.groupby("split")[t].sum()
        print(summary.to_string())

    missing = table[groups["rain_"]].isna().any(axis=1).sum()
    print(f"\nRows with any missing rainfall feature: {missing}")


if __name__ == "__main__":
    main()
