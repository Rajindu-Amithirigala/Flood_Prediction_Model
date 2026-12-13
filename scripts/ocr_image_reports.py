"""Read the station rows from DMC water-level reports that are images.

About 300 reports (mostly Aug 2024 - Jun 2025) were published as JPEG or
PNG files with a .pdf name, and a few as scanned PDFs, so the PDF parser
cannot read them. They use the same Irrigation Department table. This
script runs OCR on each page, places every word in a column by its
position under the header, and writes rows for the stations the parser
keeps (STATION_BASIN) in the same format as water_levels.csv.

Every row is checked before it is kept:
  - the station's thresholds must be ones it has used at least
    MIN_THRESHOLD_USES times in the PDF reports
  - the current water level must read as a number with a decimal point,
    less than MAX_JUMP from the earlier reading when that one is readable
  - the printed remark (Normal / Alert / Minor Flood / Major Flood) must
    agree with the level and thresholds
Rows that fail go to ocr_review.csv instead, with the reason.

Raw OCR output is cached per file, so re-running only re-parses.
"""

import argparse
import difflib
import hashlib
import json
import re
import sys

import numpy as np
import pandas as pd
import pdfplumber

from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_water_level_dataset import (  # noqa: E402
    FIELDS,
    STATION_ALIASES,
    STATION_BASIN,
    parse_timestamp,
    published_time,
    resolve_timestamp,
)


ROOT = Path(__file__).resolve().parents[1]
REPORT_DIR = ROOT / "data/raw/dmc_reports"
UNREADABLE_FILE = ROOT / "data/intermediate/unreadable_reports.csv"
PDF_LEVELS_FILE = ROOT / "data/final/water_levels.csv"
CACHE_DIR = ROOT / "data/intermediate/ocr_cache_fullpage"
# earlier pass over the top of the page only (Kelani rows); used for a
# station the full-page pass misses, when it exists
FALLBACK_CACHE_DIR = ROOT / "data/intermediate/ocr_cache"
OUTPUT_FILE = ROOT / "data/intermediate/ocr_water_levels.csv"
REVIEW_FILE = ROOT / "data/intermediate/ocr_review.csv"

# whole page: Attanagalu Oya is the last row of the table
TOP_FRACTION = 1.0
# small images are enlarged first; OCR misses decimal points otherwise
MIN_WIDTH = 2400

STATIONS = list(STATION_BASIN)

# a threshold set seen fewer times than this in the PDFs is more likely
# a typo than a real change
MIN_THRESHOLD_USES = 5

SQUASHED_ALIASES = {
    re.sub(r"[^a-z]", "", k): v for k, v in STATION_ALIASES.items()
}
# OCR sometimes misses a station name but reads the river next to it
TRIBUTARY_STATIONS = {
    "gurugodaoya": "Holombuwa",
    "seethawakaganga": "Deraniyagala",
    "kehelgamuoya": "Norwood",
}

# the largest real change between a report's two readings in the PDF
# data is about 2.7 m; anything bigger is a misread digit
MAX_JUMP = 3.0

NUMBER_COLUMNS = ["alert", "minor", "major", "prev", "curr", "rain"]


def pdf_reference():
    """Units and (alert, minor, major) sets each station has used in the
    PDF reports, as printed (Nagalagam Street in feet)."""
    pdf = pd.read_csv(PDF_LEVELS_FILE)
    cols = ["alert_level", "minor_flood_level", "major_flood_level"]
    for c in cols:
        pdf[c] = pd.to_numeric(pdf[c], errors="coerce")
    pdf = pdf.dropna(subset=cols)
    counts = pdf.groupby(["station", *cols]).size()
    counts = counts[counts >= MIN_THRESHOLD_USES].reset_index()
    thresholds = {
        st: set(map(tuple, g[cols].to_numpy()))
        for st, g in counts.groupby("station")
    }
    units = pdf.groupby("station")["unit"].agg(
        lambda u: u.str.strip().str.lower().mode().iat[0]
    ).to_dict()
    return units, thresholds


# --------------------------------------------------------------------------
# OCR
# --------------------------------------------------------------------------

def load_page(path):
    """First page as an RGB image, from an image file or a scanned PDF."""
    with open(path, "rb") as f:
        is_pdf = f.read(5) == b"%PDF-"
    if is_pdf:
        with pdfplumber.open(path) as pdf:
            return pdf.pages[0].to_image(resolution=300).original.convert("RGB")
    return Image.open(path).convert("RGB")


def run_ocr(engine, path):
    """Word boxes for the top of the page: [x0, y0, x1, y1, text, score],
    in the coordinates of the page scaled to at least MIN_WIDTH wide."""
    page = load_page(path)
    if page.width < MIN_WIDTH:
        scale = MIN_WIDTH / page.width
        page = page.resize(
            (MIN_WIDTH, round(page.height * scale)), Image.LANCZOS
        )
    top = page.crop((0, 0, page.width, int(page.height * TOP_FRACTION)))
    # pages are always upright; the angle classifier only flipped single
    # cells upside down ("0.98" read as "86'0")
    result, _ = engine(np.array(top), use_cls=False)

    boxes = []
    for corners, text, score in result or []:
        xs = [p[0] for p in corners]
        ys = [p[1] for p in corners]
        boxes.append([min(xs), min(ys), max(xs), max(ys), text, float(score)])
    return boxes


def cached_ocr(engine, path):
    cache = CACHE_DIR / (path.name + ".json")
    if cache.exists():
        return json.loads(cache.read_text())
    boxes = run_ocr(engine, path)
    cache.write_text(json.dumps(boxes))
    return boxes


# --------------------------------------------------------------------------
# Parsing
# --------------------------------------------------------------------------

def centre(box):
    return (box[0] + box[2]) / 2, (box[1] + box[3]) / 2


def squash(text):
    return re.sub(r"[^a-z]", "", text.lower())


def find_header_value(boxes, label):
    """Text just right of a label such as 'DATE :' on the same line."""
    for box in boxes:
        if squash(box[4]).startswith(label):
            # the value may be inside the same box ("DATE : 24-Oct-2024")
            rest = re.split(r":", box[4], maxsplit=1)
            if len(rest) == 2 and rest[1].strip():
                return rest[1].strip()
            _, y = centre(box)
            height = box[3] - box[1]
            right = [
                b for b in boxes
                if b[0] > box[2] and abs(centre(b)[1] - y) < height
            ]
            if right:
                return min(right, key=lambda b: b[0])[4].strip()
    return None


def clean_date(text):
    if not text:
        return None
    # OCR reads the letter O in "Oct" as a zero
    text = re.sub(r"(?<=-)0(?=ct)", "O", text.replace(" ", ""))
    m = re.search(r"\d{1,2}-[A-Za-z]{3}-\d{4}", text)
    return m.group(0) if m else None


def column_centres(boxes):
    """x position of each column, from the header words."""
    def first_x(pattern, nth=0):
        hits = sorted(
            (centre(b)[0] for b in boxes if re.search(pattern, b[4], re.I)),
        )
        return hits[nth] if len(hits) > nth else None

    cols = {
        "alert": first_x(r"^alert$"),
        "minor": first_x(r"^minor"),
        "major": first_x(r"^major"),
        # 2020 layout: "Water Level before 1hr" / "Water Level at 12.00"
        "prev": first_x(r"level\s*at|before"),
        "curr": first_x(r"level\s*at|before", 1),
        "remarks": first_x(r"remark"),
        "rain": first_x(r"rf|mm\s*at"),
    }
    # "Water Level Rising or Falling" sits between remarks and rainfall
    cols["rising"] = first_x(r"rising|falling")
    return cols


def match_names(boxes, names):
    """First box whose text is close to each name (OCR slips such as
    'Hanvella' or 'Han wella')."""
    found = {}
    for box in boxes:
        key = squash(box[4])
        if len(key) < 5:
            continue
        close = difflib.get_close_matches(key, names, n=1, cutoff=0.8)
        # OCR can merge neighbouring cells: "Seethawaka Ganga Deraniyagala"
        inside = [n for n in names if len(n) >= 7 and n in key]
        hit = close[0] if close else (inside[0] if inside else None)
        if hit and names[hit] not in found:
            found[names[hit]] = box
    return found


def parse_number(text):
    text = text.replace(",", ".").replace("O", "0").replace("o", "0")
    text = text.replace(" ", "")
    m = re.fullmatch(r"-?\d+\.\d+", text)
    return float(m.group(0)) if m else None


def parse_rows(boxes):
    cols = column_centres(boxes)
    missing = [k for k in ("alert", "minor", "major", "prev", "curr") if cols[k] is None]
    if missing:
        return None, f"header columns not found: {missing}"

    spacing = np.median(np.diff(sorted(
        cols[k] for k in ("alert", "minor", "major", "prev", "curr")
    )))
    placed = {k: v for k, v in cols.items() if v is not None}

    stations = match_names(boxes, SQUASHED_ALIASES)
    for name, box in match_names(boxes, TRIBUTARY_STATIONS).items():
        stations.setdefault(name, box)

    # tolerance from the typical text height on the page, not the name
    # box: a two-line name ("Kalawellawa / (Millakanda)") sits ~half a
    # line above the middle of its row
    text_height = np.median([b[3] - b[1] for b in boxes])
    rows = {}
    for name, sbox in stations.items():
        _, y = centre(sbox)
        height = max(sbox[3] - sbox[1], 0.7 * text_height)
        cells = {}
        for b in boxes:
            bx, by = centre(b)
            if abs(by - y) > 0.8 * height or b[0] <= sbox[2]:
                continue
            col = min(placed, key=lambda k: abs(placed[k] - bx))
            if abs(placed[col] - bx) > 0.6 * spacing:
                continue
            cells.setdefault(col, []).append(b[4])
        rows[name] = {k: " ".join(v) for k, v in cells.items()}
    return rows, None


STATUSES = ["Normal", "Alert", "Minor Flood", "Major Flood"]


def status(level, alert, minor, major):
    if level >= major:
        return "Major Flood"
    if level >= minor:
        return "Minor Flood"
    if level >= alert:
        return "Alert"
    return "Normal"


def check_row(name, cells, known_thresholds):
    """Parsed numbers and a list of problems (empty = accepted)."""
    values = {k: parse_number(cells.get(k, "")) for k in NUMBER_COLUMNS}
    problems = []

    # the earlier reading is optional: only the current one feeds labels
    for k in ("alert", "minor", "major", "curr"):
        if values[k] is None:
            problems.append(f"{k} unreadable: {cells.get(k, '')!r}")
    if problems:
        return values, problems

    thresholds = (values["alert"], values["minor"], values["major"])
    if thresholds not in known_thresholds.get(name, set()):
        problems.append(f"unknown thresholds {thresholds}")

    if values["prev"] is not None and abs(values["curr"] - values["prev"]) > MAX_JUMP:
        problems.append(f"jump {values['prev']} -> {values['curr']}")

    remark = cells.get("remarks", "").strip()
    expected = status(values["curr"], *thresholds)
    # tolerate OCR misspellings ("Minor Flond", "Norma!"); a remark that
    # matches no status at all is treated as unreadable
    read_as = difflib.get_close_matches(
        squash(remark), [squash(s) for s in STATUSES], n=1, cutoff=0.75
    )
    if read_as and read_as[0] != squash(expected):
        problems.append(f"remark {remark!r} but level says {expected!r}")

    return values, problems


def read_report(boxes, fname, units, known_thresholds):
    date_str = clean_date(find_header_value(boxes, "date"))
    time_str = find_header_value(boxes, "time")
    observed = parse_timestamp(date_str, time_str)
    published = published_time(fname)
    timestamp, source = resolve_timestamp(observed, published)

    rows, error = parse_rows(boxes)
    if error:
        return [], [{"file": fname, "station": None, "problem": error}]

    kept, review = [], []
    for name in STATIONS:
        if name not in rows:
            review.append({"file": fname, "station": name,
                           "problem": "station row not found"})
            continue
        values, problems = check_row(name, rows[name], known_thresholds)
        if problems:
            review.append({"file": fname, "station": name,
                           "problem": "; ".join(problems),
                           "cells": json.dumps(rows[name])})
            continue
        kept.append({
            "timestamp": timestamp.isoformat() if timestamp else None,
            "timestamp_source": source,
            "published": published.isoformat() if published else None,
            "date": date_str,
            "time": time_str,
            "river_basin": STATION_BASIN[name],
            "basin": STATION_BASIN[name],
            "tributary": None,
            "station": name,
            "unit": units[name],
            "alert_level": values["alert"],
            "minor_flood_level": values["minor"],
            "major_flood_level": values["major"],
            "water_level_prev": values["prev"],
            "water_level_curr": values["curr"],
            "remarks": rows[name].get("remarks"),
            "rising_falling": rows[name].get("rising"),
            "reported_rainfall_mm": values["rain"],
            "source_file": fname,
        })
    return kept, review


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------

def image_report_files():
    unreadable = pd.read_csv(UNREADABLE_FILE)
    wanted = unreadable["reason"].isin(["not_a_pdf", "scanned_no_text"])
    return sorted(unreadable.loc[wanted, "file"])


def main():
    parser = argparse.ArgumentParser(
        description="OCR the Kelani rows of image-only DMC reports"
    )
    parser.add_argument("--limit", type=int, help="only the first N files")
    parser.add_argument("files", nargs="*", help="specific report files")
    args = parser.parse_args()

    from rapidocr_onnxruntime import RapidOCR
    engine = RapidOCR()
    units, known_thresholds = pdf_reference()
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    files = args.files or image_report_files()
    if args.limit:
        files = files[: args.limit]

    kept, review = [], []
    seen = {}
    for i, fname in enumerate(files, 1):
        path = REPORT_DIR / fname
        # the same file is sometimes re-posted under a later time; its
        # printed time is the original, so a second copy would only be
        # "corrected" into a fake reading
        digest = hashlib.md5(path.read_bytes()).hexdigest()
        if digest in seen:
            review.append({"file": fname, "station": None,
                           "problem": f"duplicate of {seen[digest]}"})
            continue
        seen[digest] = fname
        try:
            boxes = cached_ocr(engine, path)
        except Exception as e:  # not an image, damaged file, ...
            review.append({"file": fname, "station": None,
                           "problem": f"could not open: {type(e).__name__}"})
            continue
        rows, problems = read_report(boxes, fname, units, known_thresholds)
        fallback = FALLBACK_CACHE_DIR / (fname + ".json")
        missed = {p["station"] for p in problems if p["station"]}
        if missed and fallback.exists():
            more, _ = read_report(json.loads(fallback.read_text()), fname,
                                  units, known_thresholds)
            more = [r for r in more if r["station"] in missed]
            got = {r["station"] for r in more}
            rows += more
            problems = [p for p in problems if p["station"] not in got]
        kept += rows
        review += problems
        if i % 25 == 0:
            print(f"  {i}/{len(files)} files")

    out = pd.DataFrame(kept, columns=FIELDS)
    out.to_csv(OUTPUT_FILE, index=False)
    pd.DataFrame(review, columns=["file", "station", "problem", "cells"]).to_csv(
        REVIEW_FILE, index=False
    )

    n_files = out["source_file"].nunique()
    print(f"Files: {len(files)}, with at least one station read: {n_files}")
    print(f"Station rows kept: {len(out)} of {len(STATIONS) * len(files)}")
    print(out.groupby("basin")["source_file"].agg(["size", "nunique"])
          .rename(columns={"size": "rows", "nunique": "files"}).to_string())
    print(f"Rows sent to review: {len(review)} -> {REVIEW_FILE.relative_to(ROOT)}")
    print(out["timestamp_source"].value_counts().to_string())


if __name__ == "__main__":
    main()
