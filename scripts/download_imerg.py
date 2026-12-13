import argparse
import calendar
import csv
import io
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta
 
import pandas as pd
 
SHORT_NAME = "GPM_3IMERGHHE"   # IMERG Early run, half-hourly, 0.1 degree
VERSION = "07"
 
# Decimal degrees converted from the 2020 DMC report coordinates (DMS)
STATIONS = {
    "Nagalagam Street": (6.9597, 79.8768),
    "Hanwella":         (6.9109, 80.0842),
    "Glencourse":       (6.9736, 80.1842),
    "Holombuwa":        (7.1852, 80.2648),
    "Deraniyagala":     (6.9231, 80.3390),
    "Kitulgala":        (6.9903, 80.4139),
    "Norwood":          (6.8356, 80.6147),
    # Kalu Ganga (Magura has no coordinates in the reports)
    "Putupaula":        (6.6144, 80.0623),
    "Ellagawa":         (6.7317, 80.2178),
    "Ratnapura":        (6.6787, 80.3972),
    "Kalawellawa":      (6.6306, 80.1605),
    # Nilwala Ganga (Thalgahagoda has no coordinates in the reports)
    "Panadugama":       (6.1333, 80.4833),
    "Pitabeddara":      (6.2134, 80.4763),
    "Urawa":            (6.2366, 80.5717),
    # Gin Ganga
    "Baddegama":        (6.1736, 80.1759),
    "Thawalama":        (6.3426, 80.3320),
    # Attanagalu Oya
    "Dunamale":         (7.1167, 80.0818),
}
 
# small box around the basins, only used to narrow the catalogue search
BBOX = (79.7, 5.9, 80.8, 7.3)  # west, south, east, north
 
# retries per granule, parallel workers
RETRIES = 3
WORKERS = 8
 
 
def extract_point_values(ds, stations=STATIONS):
    """ds: xarray Dataset (the 'Grid' group of one IMERG file).
    Returns list of (timestamp_utc, station, rate_mm_per_hr).
    Pure function so it can be tested without network access."""
    rows = []
    # IMERG stores time as seconds since 1980-01-06 using a 'julian' calendar,
    # which xarray can only decode with the extra 'cftime' package. We read the
    # raw number instead (decode_times=False) and convert it ourselves. Rounding
    # to 30 min removes any leap-second offset (GPS-style epoch vs UTC).
    secs = float(ds["time"].values[0])
    t = (pd.Timestamp("1980-01-06") + pd.to_timedelta(secs, unit="s")).round("30min")
    for name, (lat, lon) in stations.items():
        val = ds["precipitation"].sel(lat=lat, lon=lon, method="nearest")
        v = float(val.values.squeeze())  # NaN if fill value (masked by xarray)
        rows.append((t.isoformat(), name, v))
    return rows
 
 
def read_one_granule(granule):
    """Open one granule remotely, read the station pixels, close it."""
    import earthaccess
    import xarray as xr
 
    last_err = None
    for attempt in range(1, RETRIES + 1):
        try:
            try:  # silence earthaccess's per-file progress bars (they flood the console)
                fobj = earthaccess.open([granule], pqdm_kwargs={"disable": True})[0]
            except TypeError:  # older earthaccess without pqdm_kwargs
                fobj = earthaccess.open([granule])[0]
            try:
                ds = xr.open_dataset(fobj, engine="h5netcdf", group="Grid",
                                     decode_times=False)
                rows = extract_point_values(ds)
                ds.close()
                return rows, None
            finally:
                try:
                    fobj.close()
                except Exception:
                    pass
        except Exception as e:  # noqa: BLE001 - we log and retry
            last_err = f"{type(e).__name__}: {e}"
            time.sleep(2 * attempt)
    return None, last_err
 
 
def month_ranges(start: date, end: date):
    y, m = start.year, start.month
    while (y, m) <= (end.year, end.month):
        first = date(y, m, 1)
        last = date(y, m, calendar.monthrange(y, m)[1])
        yield max(first, start), min(last, end)
        m += 1
        if m == 13:
            y, m = y + 1, 1
 
 
def process_month(m_start: date, m_end: date, out_dir: str, log_path: str):
    import earthaccess
 
    out_csv = os.path.join(out_dir, f"imerg_early_{m_start:%Y-%m}.csv")
    # a header-only file (~100 bytes) means an earlier run failed: do not skip it
    if os.path.exists(out_csv) and os.path.getsize(out_csv) > 500:
        print(f"[skip] {out_csv} already exists")
        return
 
    # search is in UTC; use whole days
    t0 = f"{m_start.isoformat()}T00:00:00Z"
    t1 = f"{m_end.isoformat()}T23:59:59Z"
    granules = earthaccess.search_data(
        short_name=SHORT_NAME, version=VERSION,
        temporal=(t0, t1), bounding_box=BBOX, count=-1,
    )
    expected = ((m_end - m_start).days + 1) * 48
    print(f"[{m_start:%Y-%m}] found {len(granules)} granules (expected ~{expected})")
 
    all_rows, failures = [], []
    started = time.time()
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futs = {pool.submit(read_one_granule, g): g for g in granules}
        for i, fut in enumerate(as_completed(futs), 1):
            rows, err = fut.result()
            if rows is not None:
                all_rows.extend(rows)
            else:
                failures.append((futs[fut], err))
            if i % 50 == 0:
                rate = i / (time.time() - started)
                print(f"   {i}/{len(granules)} granules  ({rate:.1f}/s, {len(failures)} failed)")
 
    if not all_rows:
        first_err = failures[0][1] if failures else "no granules found"
        sys.exit(f"[{m_start:%Y-%m}] ZERO rows read ({len(failures)} failed). "
                 f"First error: {first_err}\nNothing written. Fix this before re-running.")
 
    df = pd.DataFrame(all_rows, columns=["timestamp_utc", "station", "rate_mm_per_hr"])
    df = df.sort_values(["timestamp_utc", "station"]).reset_index(drop=True)
    df["rainfall_mm"] = df["rate_mm_per_hr"] * 0.5
    os.makedirs(out_dir, exist_ok=True)
    df.to_csv(out_csv, index=False)
 
    with open(log_path, "a") as f:
        f.write(f"{datetime.now().isoformat()} {m_start:%Y-%m} granules_found={len(granules)} "
                f"expected={expected} failed={len(failures)} rows={len(df)}\n")
        for g, err in failures:
            f.write(f"   FAILED {g['meta']['concept-id']}: {err}\n")
    elapsed = time.time() - started
    print(f"[{m_start:%Y-%m}] wrote {len(df)} rows -> {out_csv}  ({len(failures)} failed granules)")
    print(f"[{m_start:%Y-%m}] SPEED: {len(granules) / elapsed:.2f} granules/s "
          f"({elapsed:.0f}s for {len(granules)} granules, {WORKERS} workers) "
          f"-> full ~110,000 granules would take ~{110000 / (len(granules) / elapsed) / 3600:.1f} h")
 
 
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", required=True, help="YYYY-MM-DD (UTC)")
    ap.add_argument("--end", required=True, help="YYYY-MM-DD (UTC)")
    ap.add_argument("--out", required=True, help="output directory")
    ap.add_argument("--workers", type=int, default=8, help="parallel downloads (try 8, 16)")
    args = ap.parse_args()
    globals()["WORKERS"] = args.workers
 
    import earthaccess
    auth = earthaccess.login(strategy="all", persist=True)
    if not getattr(auth, "authenticated", True):
        sys.exit("Earthdata login failed")
 
    os.makedirs(args.out, exist_ok=True)
    log_path = os.path.join(args.out, "download_log.txt")
    start = date.fromisoformat(args.start)
    end = date.fromisoformat(args.end)
 
    # --- preflight: read ONE granule and stop immediately if it fails ---------
    probe = earthaccess.search_data(
        short_name=SHORT_NAME, version=VERSION,
        temporal=(f"{start.isoformat()}T00:00:00Z", f"{start.isoformat()}T01:00:00Z"),
        bounding_box=BBOX, count=1,
    )
    if not probe:
        sys.exit("Preflight: search returned no granules for the start date.")
    rows, err = read_one_granule(probe[0])
    if rows is None:
        hint = ""
        if err and "403" in err:
            hint = ("\n\n403 = logged in, but your Earthdata account has not authorised the "
                    "GES DISC archive.\nFix: urs.earthdata.nasa.gov -> Applications -> "
                    "Authorized Apps -> Approve More Applications ->\n"
                    "approve 'NASA GESDISC DATA ARCHIVE', then run this again.")
        sys.exit(f"Preflight failed: {err}{hint}")
    print(f"Preflight OK. Sample values: {rows[:2]}")
    for ms, me in month_ranges(start, end):
        process_month(ms, me, args.out, log_path)
    print("Done. Check download_log.txt for any failed granules.")
 
 
if __name__ == "__main__":
    main()