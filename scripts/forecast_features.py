import numpy as np
import pandas as pd

from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FORECAST_FILE = ROOT / "data/raw/forecasts/jma_gsm_previous_runs.csv"

HORIZONS = [6, 12, 24]

# Lead hours after the query time still taken from the run ~1 day before
# the forecast hour. Beyond this the run ~2 days before is used, so every
# run used started at least 6 h before the query time (JMA GSM runs are
# out a few hours after they start).
MAX_DAY1_LEAD = 18


def load_forecasts(path=FORECAST_FILE):
    """Hourly forecast rain (mm) per station, from the run ~1 day and
    ~2 days before each hour, plus each station's model grid cell."""
    fc = pd.read_csv(path, parse_dates=["time"])
    day1 = fc.pivot_table(index="time", columns="station",
                          values="precipitation_previous_day1")
    day2 = fc.pivot_table(index="time", columns="station",
                          values="precipitation_previous_day2")
    cells = fc.groupby("station")[["grid_lat", "grid_lon"]].first()
    return day1, day2, cells


def forecast_next(forecasts, stations, query_utc, hours):
    """Forecast rain (mm) for the `hours` after each query time, averaged
    over the distinct model grid cells under the stations (several
    stations share a 0.5 degree cell; each cell counts once). NaN if any
    hour is missing. Uses only runs started before the query time."""
    day1, day2, cells = forecasts
    stations = [s for s in stations if s in cells.index]
    one_per_cell = list(
        cells.loc[stations].reset_index()
        .drop_duplicates(["grid_lat", "grid_lon"])["station"]
    )
    near = day1[one_per_cell].mean(axis=1, skipna=False)
    far = day2[one_per_cell].mean(axis=1, skipna=False)

    start = pd.DatetimeIndex(query_utc).floor("h")
    total = np.zeros(len(start))
    for lead in range(1, hours + 1):
        source = near if lead <= MAX_DAY1_LEAD else far
        total = total + source.reindex(start + pd.Timedelta(hours=lead)).to_numpy()
    return total
