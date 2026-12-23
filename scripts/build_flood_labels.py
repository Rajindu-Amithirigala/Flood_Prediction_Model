import pandas as pd

from pathlib import Path

from build_water_level_dataset import STATION_BASIN


ROOT = Path(__file__).resolve().parents[1]

INPUT_FILE = ROOT / "data/final/water_levels.csv"
# rows read from image-only reports (ocr_image_reports.py)
OCR_FILE = ROOT / "data/intermediate/ocr_water_levels.csv"
STATION_OUTPUT_FILE = ROOT / "data/intermediate/station_levels.csv"
OUTPUT_FILE = ROOT / "data/intermediate/flood_labels.csv"

# The Kelani is labelled as two basins. Its upper gauges (Holombuwa
# above all) flood in short spikes a few hours after heavy local rain;
# Hanwella and Nagalagam Street (Colombo) flood slowly from the whole
# basin. One "any gauge" label mixed the two and was dominated by the
# spikes, which nothing predicted better than persistence.
KELANI_LOWER = {"Hanwella", "Nagalagam Street"}


def label_basin(station, basin):
    if basin != "Kelani Ganga":
        return basin
    return "Kelani Lower" if station in KELANI_LOWER else "Kelani Upper"


STATION_LABEL_BASIN = {
    station: label_basin(station, basin)
    for station, basin in STATION_BASIN.items()
}

# stations each label basin's reports list; a basin is "not flooding"
# only when all of them reported
N_STATIONS = pd.Series(STATION_LABEL_BASIN).value_counts().to_dict()
FEET_TO_METRES = 0.3048

LEVEL_COLUMNS = [
    "water_level_prev",
    "water_level_curr",
    "alert_level",
    "minor_flood_level",
    "major_flood_level",
]
THRESHOLD_COLUMNS = ["alert_level", "minor_flood_level", "major_flood_level"]

# Timestamps that could not be checked against the publication time
# (see resolve_timestamp in build_water_level_dataset.py)
UNTRUSTED_TIMESTAMPS = {"pdf_unverified", "missing"}


def clean_numeric(series):
    return pd.to_numeric(
        series.astype(str)
        .str.replace(",", "", regex=False)
        .str.strip(),
        errors="coerce"
    )


def load_station_levels(extra=None, base=None):
    """extra: more parsed station rows (same columns as INPUT_FILE), e.g.
    reports the live pipeline downloaded after the dataset was built.
    base: use these parsed rows instead of INPUT_FILE and the OCR rows
    (the live pipeline keeps only recent rows of its own)."""
    if base is not None:
        df = base.copy()
    else:
        df = pd.read_csv(INPUT_FILE)
    if base is None and OCR_FILE.exists():
        ocr = pd.read_csv(OCR_FILE)
        print(f"Adding {len(ocr)} OCR station rows from "
              f"{ocr['source_file'].nunique()} image reports")
        df = pd.concat([df, ocr], ignore_index=True)
    if extra is not None and len(extra):
        extra = extra[~extra["source_file"].isin(set(df["source_file"]))]
        df = pd.concat([df, extra], ignore_index=True)
    df = df[df["station"].isin(STATION_LABEL_BASIN)].copy()
    df["river"] = df["basin"]
    df["basin"] = df["station"].map(STATION_LABEL_BASIN)

    df["timestamp"] = pd.to_datetime(
        df["timestamp"],
        errors="coerce"
    )

    for column in LEVEL_COLUMNS + ["reported_rainfall_mm"]:
        df[column] = clean_numeric(df[column])

    untrusted = (
        df["timestamp"].isna()
        | df["timestamp_source"].isin(UNTRUSTED_TIMESTAMPS)
    )
    print(
        f"Dropping {untrusted.sum()} station rows from "
        f"{df.loc[untrusted, 'source_file'].nunique()} reports "
        "with an untrusted timestamp"
    )
    df = df[~untrusted].copy()

    # Nagalagam Street is reported in feet; the rest in metres.
    # Thresholds are in the same unit as the levels in each row, so
    # converting all of them together keeps the comparisons unchanged.
    df["unit_original"] = df["unit"]
    feet = df["unit"].str.strip().str.lower() == "ft"
    df.loc[feet, LEVEL_COLUMNS] = (
        df.loc[feet, LEVEL_COLUMNS] * FEET_TO_METRES
    )
    df["unit"] = "m"

    # The same reading can appear in two reports (e.g. a corrected
    # re-issue); keep the most recently published one.
    df = (
        df.sort_values(["timestamp", "station", "published"])
        .drop_duplicates(["timestamp", "station"], keep="last")
    )

    # Some reports print a station's levels but leave its thresholds
    # blank (Thalgahagoda in most of 2021). Thresholds are station
    # constants, revised only rarely, so take them from the same
    # station's nearest report in time.
    df = df.sort_values(["station", "timestamp"])
    missing = df[THRESHOLD_COLUMNS].isna().any(axis=1)
    filled = df.groupby("station")[THRESHOLD_COLUMNS].transform(
        lambda s: s.ffill().bfill()
    )
    df[THRESHOLD_COLUMNS] = df[THRESHOLD_COLUMNS].fillna(filled)
    df["thresholds_filled"] = missing & df[THRESHOLD_COLUMNS].notna().all(axis=1)
    print(f"Filled missing thresholds on {int(df['thresholds_filled'].sum())} "
          "station rows from the same station's nearest report")

    has_reading = (
        df["water_level_curr"].notna()
        & df["minor_flood_level"].notna()
        & df["major_flood_level"].notna()
    )

    # Nullable: unknown when the station has no reading
    df["flood_now"] = (
        (df["water_level_curr"] >= df["minor_flood_level"])
        .astype("Int64")
        .where(has_reading)
    )
    df["major_flood_now"] = (
        (df["water_level_curr"] >= df["major_flood_level"])
        .astype("Int64")
        .where(has_reading)
    )

    return df


def basin_label(station_flags, n_reported, n_stations):
    """1 if any station floods, 0 only if every station reported and
    none floods, unknown otherwise."""
    any_flood = station_flags.fillna(0).astype(int).max()
    if any_flood == 1:
        return 1
    if n_reported == n_stations:
        return 0
    return pd.NA


def build_basin_labels(df):
    """One row per (basin, report time)."""
    rows = []

    for (basin, timestamp), group in df.groupby(["basin", "timestamp"]):
        n_reported = int(group["flood_now"].notna().sum())
        n_stations = N_STATIONS[basin]

        rows.append({
            "basin": basin,
            "timestamp": timestamp,
            "flood_now": basin_label(
                group["flood_now"], n_reported, n_stations
            ),
            "major_flood_now": basin_label(
                group["major_flood_now"], n_reported, n_stations
            ),
            "n_stations_reported": n_reported,
            "n_stations_flooding": int(
                group["flood_now"].fillna(0).sum()
            ),
        })

    labels = pd.DataFrame(rows)

    for column in ["flood_now", "major_flood_now"]:
        labels[column] = labels[column].astype("Int64")

    return labels.sort_values(["basin", "timestamp"])


def main():
    df = load_station_levels()

    station_columns = [
        "timestamp", "basin", "river", "station", "tributary", "unit", "unit_original",
        "water_level_prev", "water_level_curr", "alert_level",
        "minor_flood_level", "major_flood_level", "rising_falling",
        "reported_rainfall_mm", "flood_now", "major_flood_now",
        "thresholds_filled",
        "timestamp_source", "published", "source_file",
    ]
    df[station_columns].to_csv(STATION_OUTPUT_FILE, index=False)

    basin_labels = build_basin_labels(df)
    basin_labels.to_csv(OUTPUT_FILE, index=False)

    print("Done.")
    print(f"Station rows: {len(df)} -> {STATION_OUTPUT_FILE}")
    print(f"Report times: {len(basin_labels)} -> {OUTPUT_FILE}")

    print("\nFlood / major flood labels per basin (<NA> = unknown):")
    for column in ["flood_now", "major_flood_now"]:
        print(
            basin_labels.groupby("basin")[column]
            .value_counts(dropna=False)
            .unstack()
            .to_string()
        )

    print("\nTimestamp range (Sri Lanka time):")
    print(
        basin_labels["timestamp"].min(),
        "to",
        basin_labels["timestamp"].max()
    )


if __name__ == "__main__":
    main()
