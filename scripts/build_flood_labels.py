import pandas as pd

from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

INPUT_FILE = ROOT / "data/final/water_levels.csv"
# Kelani rows read from image-only reports (ocr_image_reports.py)
OCR_FILE = ROOT / "data/intermediate/ocr_water_levels.csv"
STATION_OUTPUT_FILE = ROOT / "data/intermediate/station_levels.csv"
OUTPUT_FILE = ROOT / "data/intermediate/flood_labels.csv"

# the parser also keeps the Kalu, Nilwala, Gin and Attanagalu stations;
# labels are still Kelani-only until the table is built per basin
BASIN = "Kelani Ganga"
N_STATIONS = 7
FEET_TO_METRES = 0.3048

LEVEL_COLUMNS = [
    "water_level_prev",
    "water_level_curr",
    "alert_level",
    "minor_flood_level",
    "major_flood_level",
]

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


def load_station_levels():
    df = pd.read_csv(INPUT_FILE)
    if OCR_FILE.exists():
        ocr = pd.read_csv(OCR_FILE)
        print(f"Adding {len(ocr)} OCR station rows from "
              f"{ocr['source_file'].nunique()} image reports")
        df = pd.concat([df, ocr], ignore_index=True)
    df = df[df["basin"] == BASIN].copy()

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


def basin_label(station_flags, n_reported):
    """1 if any station floods, 0 only if every station reported and
    none floods, unknown otherwise."""
    any_flood = station_flags.fillna(0).astype(int).max()
    if any_flood == 1:
        return 1
    if n_reported == N_STATIONS:
        return 0
    return pd.NA


def build_basin_labels(df):
    rows = []

    for timestamp, group in df.groupby("timestamp"):
        n_reported = int(group["flood_now"].notna().sum())

        rows.append({
            "timestamp": timestamp,
            "flood_now": basin_label(group["flood_now"], n_reported),
            "major_flood_now": basin_label(
                group["major_flood_now"], n_reported
            ),
            "n_stations_reported": n_reported,
            "n_stations_flooding": int(
                group["flood_now"].fillna(0).sum()
            ),
        })

    labels = pd.DataFrame(rows)

    for column in ["flood_now", "major_flood_now"]:
        labels[column] = labels[column].astype("Int64")

    return labels.sort_values("timestamp")


def main():
    df = load_station_levels()

    station_columns = [
        "timestamp", "station", "tributary", "unit", "unit_original",
        "water_level_prev", "water_level_curr", "alert_level",
        "minor_flood_level", "major_flood_level", "rising_falling",
        "reported_rainfall_mm", "flood_now", "major_flood_now",
        "timestamp_source", "published", "source_file",
    ]
    df[station_columns].to_csv(STATION_OUTPUT_FILE, index=False)

    basin_labels = build_basin_labels(df)
    basin_labels.to_csv(OUTPUT_FILE, index=False)

    print("Done.")
    print(f"Station rows: {len(df)} -> {STATION_OUTPUT_FILE}")
    print(f"Report times: {len(basin_labels)} -> {OUTPUT_FILE}")

    print("\nFlood distribution (<NA> = unknown):")
    print(
        basin_labels["flood_now"]
        .value_counts(dropna=False)
        .sort_index()
    )

    print("\nMajor flood distribution:")
    print(
        basin_labels["major_flood_now"]
        .value_counts(dropna=False)
        .sort_index()
    )

    print("\nTimestamp range (Sri Lanka time):")
    print(
        basin_labels["timestamp"].min(),
        "to",
        basin_labels["timestamp"].max()
    )


if __name__ == "__main__":
    main()
