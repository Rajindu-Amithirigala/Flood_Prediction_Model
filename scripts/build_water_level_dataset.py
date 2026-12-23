import pdfplumber
import re
import csv
import os
import pandas as pd
from datetime import datetime, timedelta
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

# Spellings match the IMERG station names in download_imerg.py
STATION_ALIASES = {
    "n' street": "Nagalagam Street",
    "nagalagam street": "Nagalagam Street",
    "hanwella": "Hanwella",
    "glencourse": "Glencourse",
    "kitulgala": "Kitulgala",
    "kithulgala": "Kitulgala",
    "holombuwa": "Holombuwa",
    "deraniyagala": "Deraniyagala",
    "norwood": "Norwood",
    # Kalu Ganga
    "putupaula": "Putupaula",
    "ellagawa": "Ellagawa",
    "ratnapura": "Ratnapura",
    "rathnapura": "Ratnapura",
    "magura": "Magura",
    "kalawellawa (millakanda)": "Kalawellawa",
    "kalawellawa": "Kalawellawa",
    "millakanda": "Kalawellawa",
    # Nilwala Ganga
    "thalgahagoda": "Thalgahagoda",
    "panadugama": "Panadugama",
    "pitabeddara": "Pitabeddara",
    "urawa": "Urawa",
    # Gin Ganga
    "baddegama": "Baddegama",
    "thawalama": "Thawalama",
    "tawalama": "Thawalama",
    # Attanagalu Oya
    "dunamale": "Dunamale",
}

# Southwest wet-zone basins kept by the parser: same monsoons as the
# Kelani, and together about 7x its flood episodes
STATION_BASIN = {
    "Nagalagam Street": "Kelani Ganga",
    "Hanwella": "Kelani Ganga",
    "Glencourse": "Kelani Ganga",
    "Kitulgala": "Kelani Ganga",
    "Holombuwa": "Kelani Ganga",
    "Deraniyagala": "Kelani Ganga",
    "Norwood": "Kelani Ganga",
    "Putupaula": "Kalu Ganga",
    "Ellagawa": "Kalu Ganga",
    "Ratnapura": "Kalu Ganga",
    "Magura": "Kalu Ganga",
    "Kalawellawa": "Kalu Ganga",
    "Thalgahagoda": "Nilwala Ganga",
    "Panadugama": "Nilwala Ganga",
    "Pitabeddara": "Nilwala Ganga",
    "Urawa": "Nilwala Ganga",
    "Baddegama": "Gin Ganga",
    "Thawalama": "Gin Ganga",
    "Dunamale": "Attanagalu Oya",
}
KELANI = "Kelani Ganga"


FIELDS = [
    "timestamp",
    "timestamp_source",
    "published",
    "date",
    "time",
    "river_basin",
    "basin",
    "tributary",
    "station",
    "unit",
    "alert_level",
    "minor_flood_level",
    "major_flood_level",
    "water_level_prev",
    "water_level_curr",
    "remarks",
    "rising_falling",
    "reported_rainfall_mm",
    "source_file",
]


def get_date_time(page_text):
    date_m = re.search(
        r"DATE\s*:\s*([\d]{1,2}-\w{3}-\d{4})",
        page_text
    )

    # Seen in the reports: "3:30 PM", "03.30 A.M", "03.30 pm",
    # "12:30 P.M", "12:00 Noon"
    time_m = re.search(
        r"TIME\s*:\s*(\d{1,2}\s*[:.]\s*\d{2}"
        r"(?:\s*(?:[AP]\.?\s*M\.?|Noon|Midnight))?)",
        page_text,
        re.IGNORECASE,
    )

    return (
        date_m.group(1) if date_m else None,
        time_m.group(1).strip() if time_m else None
    )


def parse_timestamp(date_str, time_str):
    """Observation time printed in the PDF (Sri Lanka local time)."""
    if not date_str or not time_str:
        return None

    m = re.match(
        r"(\d{1,2})\s*[:.]\s*(\d{2})\s*(.*)$",
        time_str
    )

    if not m:
        return None

    hour, minute = int(m.group(1)), int(m.group(2))
    suffix = re.sub(r"[\s.]", "", m.group(3)).upper()

    if suffix == "NOON":
        suffix = "PM"
    elif suffix == "MIDNIGHT":
        suffix = "AM"

    if suffix in ("AM", "PM"):
        if not 1 <= hour <= 12:
            return None
        hour = hour % 12 + (12 if suffix == "PM" else 0)
    elif suffix or hour > 23:
        return None
    # no AM/PM: read as a 24-hour clock; resolve_timestamp checks it

    try:
        day = datetime.strptime(date_str, "%d-%b-%Y")
    except ValueError:
        return None

    return day.replace(hour=hour, minute=minute)


def published_time(fname):
    """Publication time from the DMC index, kept in the filename
    by download_dmc.py as YYYY-MM-DD_HH-MM_..."""
    try:
        return datetime.strptime(fname[:16], "%Y-%m-%d_%H-%M")
    except ValueError:
        return None


# The index time is usually the observation time, sometimes a few
# hours later, and sometimes up to an hour earlier (06:00 listed for
# a 06:30 reading)
MIN_PUBLISH_LAG = timedelta(hours=-1)
MAX_PUBLISH_LAG = timedelta(hours=8)


def resolve_timestamp(observed, published):
    """Pick the observation time, correcting the slips that occur in
    the PDFs: AM/PM swapped, or the date off by a day or more.
    Returns (timestamp, source)."""

    if observed is None:
        if published is None:
            return None, "missing"
        return published, "publication_time"

    if published is None:
        return observed, "pdf_unverified"

    same_day = datetime.combine(
        published.date(),
        observed.time()
    )

    candidates = [
        (observed, "pdf"),
        (observed - timedelta(hours=12), "pdf_ampm_fixed"),
        (observed + timedelta(hours=12), "pdf_ampm_fixed"),
        (observed - timedelta(hours=24), "pdf_date_fixed"),
        (observed + timedelta(hours=24), "pdf_date_fixed"),
        (same_day, "pdf_date_fixed"),
        (same_day - timedelta(hours=12), "pdf_date_fixed"),
        (same_day + timedelta(hours=12), "pdf_date_fixed"),
    ]

    for candidate, source in candidates:
        if MIN_PUBLISH_LAG <= published - candidate <= MAX_PUBLISH_LAG:
            return candidate, source

    return observed, "pdf_unverified"

def is_valid_pdf(path):
    try:
        with open(path, "rb") as f:
            return f.read(5) == b"%PDF-"
    except OSError:
        return False


def clean(value):
    if value is None:
        return ""

    return re.sub(
        r"\s+",
        " ",
        str(value)
    ).strip()


def canonical_station(raw_name):
    key = clean(raw_name).lower()

    return STATION_ALIASES.get(key)


def normalize_header(value):
    value = clean(value).lower()
    value = value.replace("\n", " ")
    value = re.sub(r"\s+", " ", value)

    return value


def build_column_map(header_rows):

    if not header_rows:
        raise ValueError("No header rows found")

    max_columns = max(
        len(row)
        for row in header_rows
    )

    combined_headers = []

    for column_index in range(max_columns):

        parts = []

        for row in header_rows:

            if column_index >= len(row):
                continue

            value = normalize_header(
                row[column_index]
            )

            if value:
                parts.append(value)

        combined_headers.append(
            " ".join(parts)
        )

    column_map = {}
    water_level_columns = []

    for i, header in enumerate(
        combined_headers
    ):

        if (
            "river basin" in header
            or header.strip() == "river"
        ):
            column_map["river_basin"] = i

        if (
            "tributory" in header
            or "tributary" in header
        ):
            column_map["tributary"] = i

        if (
            "gauging station" in header
            or header.strip() == "station"
        ):
            column_map["station"] = i

        if header.strip() == "unit":
            column_map["unit"] = i

        if "alert level" in header:
            column_map["alert_level"] = i

        if (
            "minor" in header
            and "flood" in header
        ):
            column_map["minor_flood_level"] = i

        if (
            "major" in header
            and "flood" in header
        ):
            column_map["major_flood_level"] = i

        # Collect both water-level columns ("Water Level at 6:00 am";
        # some Dec 2026 reports drop the "at": "Water Level 5:00 am").
        if (
            "water level" in header
            and (
                "before" in header
                or " at " in f" {header} "
                or re.search(r"water level \d{1,2}[:.]\d{2}", header)
            )
        ):
            water_level_columns.append(i)

        if "remarks" in header:
            column_map["remarks"] = i

        if (
            "rising" in header
            or "falling" in header
        ):
            column_map["rising_falling"] = i

        if (
            "rf" in header
            or "rainfall" in header
        ):
            column_map["rainfall"] = i

    if len(water_level_columns) >= 2:

        column_map["water_level_prev"] = (
            water_level_columns[0]
        )

        column_map["water_level_curr"] = (
            water_level_columns[1]
        )

    return column_map

def is_water_level_table(table):

    if not table:
        return False

    header_text = " ".join(
        clean(cell).lower()
        for row in table[:2]
        for cell in row
        if cell
    )

    required_terms = [
        "gauging station",
        "alert level",
        "minor flood",
        "major flood",
    ]

    return all(
        term in header_text
        for term in required_terms
    )


def get_cell(row, column_map, field):

    index = column_map.get(field)

    if index is None:
        return ""

    if index >= len(row):
        return ""

    return clean(row[index])

def get_file_signature(path): #for files with different signatures
    with open(path, "rb") as f:
        return f.read(8)

def parse_file(fpath):

    rows_out = []
    warnings = []

    if not is_valid_pdf(fpath):
        return [], [f"invalid pdf : {get_file_signature(fpath)}"]

    fname = os.path.basename(fpath)

    with pdfplumber.open(fpath) as pdf:

        if len(pdf.pages) == 0:
            raise ValueError(
                "PDF has no pages"
            )

        timestamp = None
        date = None
        time = None

        for page in pdf.pages:

            page_text = (
                page.extract_text() or ""
            )

            if timestamp is None:

                page_date, page_time = (
                    get_date_time(page_text)
                )

                if page_date:
                    date = page_date

                if page_time:
                    time = page_time

                timestamp = parse_timestamp(
                    date,
                    time
                )

            tables = page.extract_tables()

            if not tables:
                continue

            for table in tables:
            
                if not table or len(table) < 3:
                    continue
            
                if not is_water_level_table(table):
                    continue
            
                header_rows = table[:2]
                
                try:
                    column_map = (
                        build_column_map(
                            header_rows
                        )
                    )

                except ValueError:
                    continue

                required_columns = {
                    "station",
                    "unit",
                    "alert_level",
                    "minor_flood_level",
                    "major_flood_level",
                    "water_level_prev",
                    "water_level_curr",
                }

                missing_columns = (
                    required_columns
                    - set(column_map.keys())
                )

                if missing_columns:

                    warnings.append(
                        "Missing expected columns: "
                        + ", ".join(
                            sorted(
                                missing_columns
                            )
                        )
                    )

                    continue

                current_basin = ""
                
                for row in table[2:]:
                
                    if not row:
                        continue
                
                    raw_basin = get_cell(
                        row,
                        column_map,
                        "river_basin"
                    )
                
                    if raw_basin:
                        current_basin = raw_basin
                
                    river_basin = current_basin
                
                    raw_station = get_cell(
                        row,
                        column_map,
                        "station"
                    )
                
                    if not raw_station:
                        continue
                
                    station = canonical_station(
                        raw_station
                    )

                    if station is None:
                        continue

                    rows_out.append({

                        "date": date,

                        "time": time,

                        "river_basin": river_basin,

                        "basin": STATION_BASIN[station],

                        "tributary": get_cell(
                            row,
                            column_map,
                            "tributary"
                        ),

                        "station": station,

                        "unit": get_cell(
                            row,
                            column_map,
                            "unit"
                        ),

                        "alert_level": get_cell(
                            row,
                            column_map,
                            "alert_level"
                        ),

                        "minor_flood_level": get_cell(
                            row,
                            column_map,
                            "minor_flood_level"
                        ),

                        "major_flood_level": get_cell(
                            row,
                            column_map,
                            "major_flood_level"
                        ),

                        "water_level_prev": get_cell(
                            row,
                            column_map,
                            "water_level_prev"
                        ),

                        "water_level_curr": get_cell(
                            row,
                            column_map,
                            "water_level_curr"
                        ),

                        "remarks": get_cell(
                            row,
                            column_map,
                            "remarks"
                        ),

                        "rising_falling": get_cell(
                            row,
                            column_map,
                            "rising_falling"
                        ),

                        "reported_rainfall_mm": get_cell(
                            row,
                            column_map,
                            "rainfall"
                        ),

                        "source_file": fname,
                    })

    if not date:
        warnings.append(
            "no date found"
        )

    if not time:
        warnings.append(
            "no time found"
        )

    if date and time and not timestamp:
        warnings.append(
            "date/time found but could not "
            f"be parsed: '{date}' '{time}'"
        )

    published = published_time(fname)
    resolved, source = resolve_timestamp(timestamp, published)

    if source not in ("pdf", "missing"):
        warnings.append(
            f"timestamp {source}: pdf='{date} {time}' "
            f"published={published}"
        )

    for row in rows_out:
        row["timestamp"] = (
            resolved.isoformat() if resolved else None
        )
        row["timestamp_source"] = source
        row["published"] = (
            published.isoformat() if published else None
        )

    return rows_out, warnings

def test(input_dir):
    #test start
    pdfs = []
    
    val = 2020
    while val<2026:
        for pdf in os.listdir(input_dir):
            if str(val) in pdf:
                pdfs.append(pdf)
                val+=1
                break
    return pdfs
    #test end
    
def main(
    input_dir,
    water_level_csv,
    output_csv,
    log_csv
):
    #test_pdfs = test(input_dir) #comment out to run a test on a small batch
    
    os.makedirs(
        os.path.dirname(output_csv),
        exist_ok=True
    )

    os.makedirs(
        os.path.dirname(log_csv),
        exist_ok=True
    )


    water_level_df = pd.read_csv(
        water_level_csv
    )

    water_level_files = set(
        water_level_df["filename"]
        .dropna()
        .astype(str)
        .str.strip()
    )

    print(
        f"Found {len(water_level_files)} "
        "PDFs in water-level CSV"
    )

    pdf_files = [
        f
        for f in os.listdir(input_dir)
        if (
            f.lower().endswith(".pdf")
            and f in water_level_files #change to "test_pdfs" for the small batch test
        )
    ]

    print(
        f"Found {len(pdf_files)} matching PDFs "
        f"in {input_dir}"
    )

    available_files = set(
        os.listdir(input_dir)
    )

    missing_files = (
        water_level_files
        - available_files
    )

    if missing_files:

        print(
            f"WARNING: "
            f"{len(missing_files)} files "
            "listed in CSV were not found."
        )

    all_rows = []
    log_entries = []

    ok_count = 0
    warn_count = 0
    fail_count = 0

    for i, fname in enumerate(
        pdf_files,
        1
    ):

        fpath = os.path.join(
            input_dir,
            fname
        )

        try:

            rows, warnings = parse_file(fpath)

            all_rows.extend(rows)

            if warnings:

                warn_count += 1

                for warning in warnings:

                    log_entries.append({
                        "file": fname,
                        "level": "WARNING",
                        "message": warning,
                    })

            else:

                ok_count += 1

            # kept as "Kelani": build_training_table.py finds the
            # unreadable Kelani reports through this message
            if not any(r["basin"] == KELANI for r in rows):

                log_entries.append({
                    "file": fname,
                    "level": "WARNING",
                    "message": (
                        "parsed successfully but "
                        "produced zero Kelani rows"
                    ),
                })

        except Exception as exc:

            fail_count += 1

            log_entries.append({
                "file": fname,
                "level": "ERROR",
                "message": (
                    f"{type(exc).__name__}: {exc}"
                ),
            })

        if i % 200 == 0:

            print(
                f"  ...{i}/{len(pdf_files)} "
                f"processed "
                f"({fail_count} failures so far)"
            )


    with open(
        output_csv,
        "w",
        newline="",
        encoding="utf-8"
    ) as f:

        writer = csv.DictWriter(
            f,
            fieldnames=FIELDS
        )

        writer.writeheader()
        writer.writerows(all_rows)


    with open(
        log_csv,
        "w",
        newline="",
        encoding="utf-8"
    ) as f:

        writer = csv.DictWriter(
            f,
            fieldnames=[
                "file",
                "level",
                "message"
            ]
        )

        writer.writeheader()
        writer.writerows(log_entries)

    print(
        f"\nDone. "
        f"{ok_count} clean, "
        f"{warn_count} with warnings, "
        f"{fail_count} failed outright."
    )

    print(
        f"Total station rows extracted: {len(all_rows)} "
        f"({sum(r['basin'] == KELANI for r in all_rows)} Kelani)"
    )

    print(
        f"Output: {output_csv}"
    )

    print(
        f"Log: {log_csv}"
    )


if __name__ == "__main__":

    main(
        ROOT / "data/raw/dmc_reports",
        ROOT / "data/intermediate/water_level_files.csv",
        ROOT / "data/final/water_levels.csv",
        ROOT / "data/intermediate/parse_log.csv"
    )