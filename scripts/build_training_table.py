import numpy as np
import pandas as pd
import pdfplumber

from pathlib import Path

from build_flood_labels import STATION_LABEL_BASIN
from build_water_level_dataset import STATION_BASIN
from forecast_features import (
    HORIZONS as FORECAST_HORIZONS,
    forecast_next,
    load_forecasts,
)
from report_rainfall import gauge_rain
from rainfall_features import (
    BASINS as RAIN_BASINS,
    OUTPUT_FILE as RAIN_FEATURES_FILE,
    WINDOWS,
    features_at,
    sl_to_utc,
    station_key,
)


ROOT = Path(__file__).resolve().parents[1]

LABELS_FILE = ROOT / "data/intermediate/flood_labels.csv"
STATIONS_FILE = ROOT / "data/intermediate/station_levels.csv"
WATER_LEVEL_FILES = ROOT / "data/intermediate/water_level_files.csv"
WATER_LEVELS_FILE = ROOT / "data/final/water_levels.csv"
PDF_DIR = ROOT / "data/raw/dmc_reports"
UNREADABLE_CACHE = ROOT / "data/intermediate/unreadable_reports.csv"
OCR_FILE = ROOT / "data/intermediate/ocr_water_levels.csv"
OCR_REVIEW_FILE = ROOT / "data/intermediate/ocr_review.csv"
OUTPUT_FILE = ROOT / "data/final/training_table.parquet"

HORIZONS = [6, 12, 24]
TEST_START = pd.Timestamp("2026-01-01")

# a station's previous reading older than this is too stale for a rate
MAX_RATE_GAP = pd.Timedelta(hours=25)
# flood_now rows less than this apart belong to the same episode
# (same rule as event_diagnostic.py)
EPISODE_GAP = pd.Timedelta(hours=24)

# rivers, as the reports and the unreadable-report check know them
RIVERS = sorted(set(STATION_BASIN.values()))
# label basins: the rivers, with the Kelani split in two
BASIN_NAMES = sorted(set(STATION_LABEL_BASIN.values()))

# label basin -> rainfall_features.py basin key
RAIN_KEYS = {"Kelani Upper": "kelani_upper", "Kelani Lower": "kelani"}


def river_of(basin):
    """'Kelani Upper' -> 'Kelani Ganga'; other basins are rivers."""
    return "Kelani Ganga" if basin.startswith("Kelani") else basin


def basin_key(basin):
    """'Kalu Ganga' -> 'kalu', the key rainfall_features.py uses."""
    return RAIN_KEYS.get(basin, basin.split()[0].lower())


def basin_terms(basin):
    """Squashed lower-case words that show a report covers the basin."""
    first = basin.split()[0].lower()
    # "kelani" alone, as before; "kalu" would match Kalutara, "gin" anything
    words = {first if first in ("kelani", "nilwala", "attanagalu")
             else basin.lower().replace(" ", "")}
    if basin != "Kelani Ganga":
        words |= {s.lower().replace(" ", "")
                  for s, b in STATION_BASIN.items() if b == basin}
    return words


# --------------------------------------------------------------------------
# Unreadable reports
# --------------------------------------------------------------------------

def report_time(fname):
    published = pd.to_datetime(
        fname[:16], format="%Y-%m-%d_%H-%M", errors="coerce"
    )
    if pd.isna(published):  # time missing in the filename
        published = pd.to_datetime(fname[:10], errors="coerce")
    return published


def report_text(path):
    """None if the file is not a PDF, else its text ("" if scanned)."""
    with open(path, "rb") as f:
        if f.read(5) != b"%PDF-":
            return None
    with pdfplumber.open(path) as pdf:
        return " ".join((page.extract_text() or "") for page in pdf.pages)


def find_unreadable_reports():
    """Per basin, publication times of water-level reports we could not
    read for that basin.

    These include images saved as .pdf and scanned PDFs with no text
    (unknown coverage, so unreadable for every basin), and reports whose
    text names the basin but whose table the parser could not match.
    A regional report that simply does not cover a basin is not counted
    for it. Cached, because telling those apart means opening the PDFs.
    """
    if UNREADABLE_CACHE.exists():
        cached = pd.read_csv(UNREADABLE_CACHE, parse_dates=["published"])
        if "basin" in cached:
            return cached

    files = set(pd.read_csv(WATER_LEVEL_FILES)["filename"])
    parsed = pd.read_csv(WATER_LEVELS_FILE, usecols=["source_file", "basin"])
    parsed = parsed.groupby("basin")["source_file"].agg(set).to_dict()

    texts = {}
    rows = []
    for basin in RIVERS:
        terms = basin_terms(basin)
        for fname in sorted(files - parsed.get(basin, set())):
            if fname not in texts:
                texts[fname] = report_text(PDF_DIR / fname)
            text = texts[fname]

            if text is None:
                reason = "not_a_pdf"
            elif not text.strip():
                reason = "scanned_no_text"
            elif not any(t in text.lower().replace(" ", "") for t in terms):
                continue  # a regional report without this basin
            else:
                reason = "table_not_parsed"

            published = report_time(fname)
            if pd.isna(published):
                continue
            rows.append({"basin": basin, "file": fname,
                         "published": published, "reason": reason})

    out = pd.DataFrame(rows).sort_values(["basin", "published"])
    out.to_csv(UNREADABLE_CACHE, index=False)
    return out


def drop_ocr_read(unreadable):
    """Reports ocr_image_reports.py read for a basin are no longer
    unreadable for it. A station it could not read is simply missing from
    that report, which the targets already treat as unknown. Byte-identical
    re-posts of a report it read are not unreadable either."""
    if not OCR_FILE.exists():
        return unreadable
    ocr = pd.read_csv(OCR_FILE)
    read = set(zip(ocr["basin"], ocr["source_file"]))
    duplicates = set()
    if OCR_REVIEW_FILE.exists():
        review = pd.read_csv(OCR_REVIEW_FILE)
        dup = review["problem"].str.startswith("duplicate of", na=False)
        duplicates = set(review.loc[dup, "file"])
    is_read = pd.Series(
        [(b, f) in read or f in duplicates
         for b, f in zip(unreadable["basin"], unreadable["file"])],
        index=unreadable.index,
    )
    counts = is_read.groupby(unreadable["basin"]).agg(["sum", "size"])
    print("Read by OCR, per basin: " + ", ".join(
        f"{basin} {row['sum']} of {row['size']}"
        for basin, row in counts.iterrows()))
    return unreadable[~is_read]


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

def cv_folds(table):
    """One contiguous time block per flood episode in the training
    period, with boundaries halfway between consecutive episodes.

    Episodes are found across all basins together: floods in different
    basins often come from the same storm, so they share a block and a
    storm is never in both the training and the validation side.
    """
    train = table[table["time_sl"] < TEST_START]
    flood_times = (train.loc[train["flood_now"] == 1, "time_sl"]
                   .drop_duplicates().sort_values())

    new_episode = flood_times.diff().isna() | (flood_times.diff() > EPISODE_GAP)
    episode = new_episode.cumsum()
    bounds = flood_times.groupby(episode).agg(["min", "max"])

    cuts = [
        bounds["max"].iloc[k] + (bounds["min"].iloc[k + 1] - bounds["max"].iloc[k]) / 2
        for k in range(len(bounds) - 1)
    ]

    times = table["time_sl"].to_numpy()
    fold = np.searchsorted(np.array(cuts, dtype="datetime64[ns]"),
                           times, side="right")
    fold = pd.array(fold, dtype="Int64")
    fold[times >= TEST_START] = pd.NA
    return fold, len(bounds)


# --------------------------------------------------------------------------

def basin_rain(rain, basin):
    """Rain columns for one basin's rows: its own basin mean / max under
    the generic names rain_<window>_basin_mean / _max, plus its stations.
    Other basins' station columns are left out (NaN after the concat)."""
    key = basin_key(basin)
    out = {"imerg_data_end_utc": rain["rain_data_end"]}
    for label in WINDOWS.values():
        out[f"rain_{label}_basin_mean"] = rain[f"rain_{label}_{key}_mean"]
        out[f"rain_{label}_basin_max"] = rain[f"rain_{label}_{key}_max"]
        for station in RAIN_BASINS[key]:
            column = f"rain_{label}_{station_key(station)}"
            out[column] = rain[column]
    return pd.DataFrame(out).reset_index(drop=True)


GAUGE_VALUES = ["gauge_24h", "gauge_recent", "gauge_today"]


def basin_gauge_rain(gauge, basin, report_times):
    """Rain the DMC reports print for the basin's gauges, at each report
    time: per station (gauge_24h_<station>, gauge_recent_<station>) and
    basin mean / max. Same stations as the basin's IMERG rain."""
    stations = RAIN_BASINS[basin_key(basin)]
    g = gauge[gauge["station"].isin(stations)].copy()
    g["key"] = g["station"].map(station_key)
    out = {}
    for value in GAUGE_VALUES:
        wide = g.pivot_table(index="timestamp", columns="key", values=value,
                             aggfunc="first").reindex(report_times)
        out[f"{value}_basin_mean"] = wide.mean(axis=1)
        out[f"{value}_basin_max"] = wide.max(axis=1)
        if value != "gauge_today":
            for key in wide.columns:
                out[f"{value}_{key}"] = wide[key]
    return pd.DataFrame(out).reset_index(drop=True)


def basin_table(basin, labels, stations, unreadable, rain_features, gauge,
                forecasts):
    table = pd.DataFrame({
        "basin": basin,
        "time_sl": labels["timestamp"],
        "time_utc": sl_to_utc(labels["timestamp"]).to_numpy(),
        "flood_now": labels["flood_now"],
        "major_flood_now": labels["major_flood_now"],
        "n_stations_reported": labels["n_stations_reported"],
    })

    # rainfall: what the live system would see at each report time
    rain = features_at(rain_features, table["time_utc"])
    table = pd.concat([table, basin_rain(rain, basin)], axis=1)

    # rain printed in the reports: known at report time, no IMERG delay
    table = pd.concat(
        [table, basin_gauge_rain(gauge, basin, labels["timestamp"])], axis=1)

    # JMA forecast rain for the coming hours, from runs out before now
    rain_stations = RAIN_BASINS[basin_key(basin)]
    for hours in FORECAST_HORIZONS:
        table[f"fc_rain_next{hours}h"] = forecast_next(
            forecasts, rain_stations, table["time_utc"], hours)

    river = river_features(stations, labels["timestamp"])
    river["river_n_flooding"] = labels["n_stations_flooding"].to_numpy()
    table = pd.concat([table, river.reset_index(drop=True)], axis=1)

    for hours in HORIZONS:
        target, source = build_targets(labels, unreadable["published"], hours)
        table[f"flood_next_{hours}h"] = target
        table[f"label_source_{hours}h"] = source

    return table


def main():
    all_labels = pd.read_csv(LABELS_FILE, parse_dates=["timestamp"])
    for column in ["flood_now", "major_flood_now"]:
        all_labels[column] = all_labels[column].astype("Int64")

    all_stations = pd.read_csv(STATIONS_FILE, parse_dates=["timestamp"])
    all_unreadable = drop_ocr_read(find_unreadable_reports())
    print("Unreadable water-level reports per basin:")
    print(all_unreadable.groupby(["basin", "reason"]).size()
          .unstack(fill_value=0).to_string())

    rain_features = pd.read_parquet(RAIN_FEATURES_FILE)
    gauge = gauge_rain(all_stations)
    forecasts = load_forecasts()

    parts = []
    for basin in BASIN_NAMES:
        labels = (all_labels[all_labels["basin"] == basin]
                  .sort_values("timestamp").reset_index(drop=True))
        parts.append(basin_table(
            basin,
            labels,
            all_stations[all_stations["basin"] == basin],
            all_unreadable[all_unreadable["basin"] == river_of(basin)],
            rain_features,
            gauge,
            forecasts,
        ))
    table = pd.concat(parts, ignore_index=True).copy()

    day = table["time_sl"].dt.dayofyear
    table["season_sin"] = np.sin(2 * np.pi * day / 365.25)
    table["season_cos"] = np.cos(2 * np.pi * day / 365.25)

    table["split"] = np.where(table["time_sl"] >= TEST_START, "test", "train")
    table["cv_fold"], n_folds = cv_folds(table)

    # targets last, as before; then group columns by kind
    first = ["basin", "time_sl", "time_utc", "flood_now", "major_flood_now",
             "n_stations_reported", "imerg_data_end_utc"]
    target_cols = [c for c in table.columns
                   if c.startswith(("flood_next_", "label_source_"))]
    rain_cols = [c for c in table.columns if c.startswith("rain_")]
    river_cols = [c for c in table.columns if c.startswith("river_")]
    gauge_cols = [c for c in table.columns if c.startswith("gauge_")]
    fc_cols = [c for c in table.columns if c.startswith("fc_")]
    table = table[first + rain_cols + gauge_cols + fc_cols + river_cols
                  + ["season_sin", "season_cos"] + target_cols
                  + ["split", "cv_fold"]]

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    table.to_parquet(OUTPUT_FILE, index=False)

    summarise(table, n_folds)


def summarise(table, n_folds):
    groups = {p: [c for c in table.columns if c.startswith(p)]
              for p in ["rain_", "gauge_", "fc_", "river_", "season_"]}
    print(f"\nRows: {len(table)}  ({table['time_sl'].min()} to "
          f"{table['time_sl'].max()}, Sri Lanka time)")
    print("Feature columns: " + ", ".join(
        f"{p.rstrip('_')} {len(c)}" for p, c in groups.items()))
    print(f"Training folds (flood episodes across all basins before "
          f"{TEST_START.date()}): {n_folds}")

    for hours in HORIZONS:
        t = f"flood_next_{hours}h"
        print(f"\n{t}")
        print(table.groupby("basin")[f"label_source_{hours}h"]
              .value_counts().unstack(fill_value=0).to_string())
        known = table[table[t].notna()]
        summary = known.groupby(["basin", "split"])[t].agg(
            rows="size", floods="sum")
        not_now = known[known["flood_now"] == 0]
        summary["onset_floods"] = not_now.groupby(["basin", "split"])[t].sum()
        print(summary.to_string())

    generic = [c for c in groups["rain_"] if c.endswith(("_basin_mean", "_basin_max"))]
    missing = table[generic].isna().any(axis=1).sum()
    print(f"\nRows with a missing basin rainfall feature: {missing}")


if __name__ == "__main__":
    main()
