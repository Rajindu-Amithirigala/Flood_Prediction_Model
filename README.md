<p align="center">
  <img src="dashboard/public/logo.png" alt="OyaCast logo" width="110">
</p>

<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/oyacast-wordmark-dark.png">
    <img src="docs/brand/oyacast-wordmark.png" alt="OyaCast" width="300">
  </picture>
</h1>

<p align="center">
  Sri Lanka flood prediction model: flood early warning for six river basins in south-west Sri Lanka, updated every 3 hours.
</p>

<p align="center">
  <a href="https://oya-cast.vercel.app/"><strong>Open the live site: oya-cast.vercel.app</strong></a>
</p>

> **Status: experimental.** The model is trained and frozen, and a live pipeline has run every
> 3 hours since December 2026. This is a research project, **not an official warning service**.
> Always follow the Disaster Management Centre (DMC), the Department of Meteorology and local
> officials.

## What it does

For each river basin, OyaCast answers one question every 3 hours:

> Given the latest river levels, the rain that has fallen and the rain forecast, will this river
> reach flood level in the next 6, 12 or 24 hours?

```text
DMC river level reports ─┐
NASA IMERG rainfall ─────┼─> features ─> frozen model ─> warnings ─> live-data branch ─> dashboard
JMA rain forecast ───────┘
```

On the dashboard, picking a river shows its answer for each window in plain words, how close it
is to its warning level, and the rain that has fallen and is forecast:

<p align="center">
  <img src="docs/screenshots/river-prediction.png" alt="The overview with Nilwala River picked: no flood in the next 6, 12 or 24 hours, far below the warning level, 7 mm of rain in the past 24 hours and 8 mm forecast" width="900">
</p>

## Try it yourself

To see the latest live predictions, open **<https://oya-cast.vercel.app/>**. There is nothing to
install.

To run OyaCast on your own computer, there are three steps, from quickest to most complete. You only
need the first one to run the website with live predictions.

| | What you get | What you need |
|---|---|---|
| [1. Run the dashboard](#1-run-the-dashboard) | The website with the latest live predictions | Git, Node.js 20.9 or newer |
| [2. Run the model](#2-run-the-model) | Your own predictions on your computer | Git, Python 3.13 |
| [3. See your predictions in the dashboard](#3-see-your-predictions-in-the-dashboard) | The website showing your own run | Steps 1 and 2 |

### 1. Run the dashboard

No account or key is needed. The site reads the published predictions from GitHub, so you need to be
online.

1. Install [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org) (20.9 or newer).
2. Open a terminal and download the project:

   ```bash
   git clone https://github.com/Rajindu-Amithirigala/OyaCast-FloodPrediction.git
   cd OyaCast-FloodPrediction
   ```

3. Install the dashboard's packages and start it:

   ```bash
   cd dashboard
   npm install
   npm run dev
   ```

4. Open <http://localhost:3000> in your browser.

Things to try:

- Click a river on the map or in the list to see its 6, 12 and 24 hour outlook.
- Switch the map between flood status, past rain and forecast rain.
- Search for a district with "Find your district".
- Change the language at the top right, or switch to the dark theme.
- Tick off the ready kit on the **Stay safe** page.

Press `Ctrl + C` in the terminal to stop it.

### 2. Run the model

The trained model is already in [`models/`](models), so there is nothing to train.

1. Install [Python 3.13](https://www.python.org/downloads/).
2. In the main project folder (`OyaCast-FloodPrediction`), create a virtual environment and turn it
   on.

   Windows (PowerShell):

   ```powershell
   python -m venv env
   env\Scripts\Activate.ps1
   ```

   macOS or Linux:

   ```bash
   python3.13 -m venv env
   source env/bin/activate
   ```

3. Install the packages:

   ```bash
   pip install -r requirements-live.txt
   ```

4. Download the recent river and rain data the model needs. It is kept on the `live-data` branch:

   ```bash
   git clone --depth 1 --branch live-data https://github.com/Rajindu-Amithirigala/OyaCast-FloodPrediction.git data/live
   ```

5. Run the model on that data:

   ```bash
   cd scripts
   python live_predict.py --offline
   ```

It prints one row per river basin. The main columns are:

| Column | Meaning |
|---|---|
| `flood_now` | 1 if the river was at flood level in its latest report |
| `rain_24h_basin_mean` | Rain in the past 24 hours (mm) |
| `fc_rain_next24h` | Rain forecast for the next 24 hours (mm) |
| `p_6h`, `p_12h`, `p_24h` | The model's score for each window. It is not a percentage chance |
| `alert_6h`, `alert_12h`, `alert_24h` | `True` if the model gives a flood warning for that window |

**To fetch new data first**, leave out `--offline`:

```bash
python live_predict.py
```

This downloads the newest river reports and rain forecast. New satellite rain also needs a free
[NASA Earthdata](https://urs.earthdata.nasa.gov) account. Set your login in the same terminal before
you run it, and never commit it:

```powershell
# Windows (PowerShell)
$env:EARTHDATA_USERNAME = "your-username"
$env:EARTHDATA_PASSWORD = "your-password"
```

```bash
# macOS or Linux
export EARTHDATA_USERNAME="your-username"
export EARTHDATA_PASSWORD="your-password"
```

Without a NASA login the run still makes predictions from the rain data it already has, and ends
with an `IMERG rain` error. That is expected.

### 3. See your predictions in the dashboard

1. In the main project folder, share your results on your own computer, and leave this running:

   ```bash
   python -m http.server 8000 --directory data/live
   ```

2. Open a second terminal in the `dashboard` folder. If the dashboard is already running, stop it
   with `Ctrl + C`. Then start it with your data.

   Windows (PowerShell):

   ```powershell
   $env:LIVE_DATA_URL = "http://localhost:8000"
   npm run dev
   ```

   macOS or Linux:

   ```bash
   LIVE_DATA_URL=http://localhost:8000 npm run dev
   ```

3. Open <http://localhost:3000>. "Last update" now shows the time of your own run. After another
   run, allow up to 5 minutes for the page to pick it up.

### If something goes wrong

| Problem | Fix |
|---|---|
| PowerShell says running scripts is disabled | Run `Set-ExecutionPolicy -Scope Process RemoteSigned`, then turn the environment on again |
| `pip install` fails, or the model does not load | Check that `python --version` shows 3.13. The package versions must match the ones the model was saved with |
| `FileNotFoundError` for `water_levels.csv` | The live data is missing. Do step 4 of [Run the model](#2-run-the-model) |
| `data/live` already exists | You have already downloaded the data. Delete the `data/live` folder to download it again |
| Port 3000 is in use | Start the dashboard with `npm run dev -- -p 3001` and open <http://localhost:3001> |
| The page says "Not updated for ... hours" | The last live run is late, or you are showing an older run of your own |

## Basins covered

| Basin | Stretch | Gauges |
|---|---|---|
| Kelani Lower | Hanwella down to Colombo | Hanwella, Nagalagam Street |
| Kelani Upper | Hill-country streams above Hanwella | Glencourse, Holombuwa, Deraniyagala, Kitulgala, Norwood |
| Kalu Ganga | Ratnapura down to Kalutara | Ratnapura, Ellagawa, Kalawellawa, Putupaula, Magura |
| Gin Ganga | Thawalama down to Baddegama | Thawalama, Baddegama |
| Nilwala Ganga | Pitabeddara down to Matara | Urawa, Pitabeddara, Panadugama, Thalgahagoda |
| Attanagalu Oya | Gampaha District | Dunamale |

The Kelani is split in two because the two parts flood differently. The upper gauges spike a few
hours after local rain, while Hanwella and Nagalagam Street rise slowly with the whole basin.

## Data sources

| Source | Used for |
|---|---|
| [Disaster Management Centre](https://www.dmc.gov.lk), Sri Lanka | Water-level report PDFs (2020 onward): flood labels and current river state |
| NASA GPM IMERG Early run (half-hourly, 0.1°) | Rain that has fallen, read at the gauge pixels with a 4-hour delay, the same in training and live use |
| JMA forecast via the [Open-Meteo](https://open-meteo.com) Previous Runs API (CC BY 4.0) | Rain forecast for the next 6, 12 and 24 hours, using only runs issued before each report |
| geoBoundaries (CC BY 4.0 / ODbL), OpenStreetMap (ODbL) | Dashboard map: island outline, districts, river courses |

## The model

- **Labels:** one row per basin and DMC report time. A basin is flooding if any of its gauges is
  at or above the minor flood level. The targets are a flood at any report in the next 6, 12 or
  24 hours.
- **Model:** a single model for all basins. It averages a logistic regression and gradient-boosted
  trees. The inputs are basin rain (6 h to 7 days), each gauge's level as a share of its flood
  level, each gauge's rate of change, and the JMA forecast.
- **Alerts:** each basin has its own threshold, set so that 5 % of no-flood report times would raise
  an alarm. Kelani Upper uses a rain rule instead, alerting at about 40 mm of basin rain in
  24 hours, because no model beat it there.
- **Validation:** cross-validation on 2020–2025 in 5 time blocks shared by all basins, so a storm
  is never in both training and validation. The 2026 hold-out test was used once
  (23 Dec 2026) and is not used for tuning.

The scores are onset PR-AUC (scored only while the basin is not yet flooding). The last column is
the share of past flood onsets the 12-hour warning caught, using cross-validation:

| Basin | 6 h | 12 h | 24 h | Caught at 12 h | Confidence |
|---|---|---|---|---|---|
| Kalu Ganga | 0.66 | 0.77 | 0.79 | 86 % | high |
| Kelani Lower | 0.65 | 0.73 | 0.60 | 96 % | high |
| Attanagalu Oya | 0.66 | 0.69 | 0.60 | 80 % | high |
| Gin Ganga | 0.38 | 0.56 | 0.62 | 72 % | high from 12 h |
| Nilwala Ganga | 0.24 | 0.21 | 0.23 | 33 % | medium |
| Kelani Upper (rain rule) | – | – | – | 39 % | low |
| **All basins** | **0.43** | **0.52** | **0.53** | | |

Guessing scores about 0.01–0.04, and persistence (the river level now) scores 0.28 / 0.29 / 0.32.
Full results, the history of each step and what did not help are in
[docs/model_results.md](docs/model_results.md).

## Architecture

OyaCast has three parts. An **offline training pipeline** builds the dataset and freezes the model
once. A **live pipeline** runs every 3 hours on GitHub Actions and uses that frozen model. The
**dashboard** only reads what the live pipeline publishes.

```mermaid
flowchart LR
  subgraph SRC["Data sources"]
    DMC["DMC water-level<br/>report PDFs"]
    IMERG["NASA GPM IMERG Early<br/>half-hourly rain"]
    JMA["JMA rain forecast<br/>via Open-Meteo"]
  end

  subgraph TRAIN["Offline: build and train (run once)"]
    direction TB
    T1["Scrape and download reports<br/>scrape_dmc · download_dmc"]
    T2["Parse tables, OCR image reports<br/>build_water_level_dataset · ocr_image_reports"]
    T3["Flood labels per basin<br/>build_flood_labels"]
    T4["Rain and forecast features<br/>rainfall_features · forecast_features"]
    T5["Training table<br/>build_training_table"]
    T6["Cross-validate and pick<br/>train_pooled"]
    T7["Freeze model + thresholds<br/>freeze_model"]
    T1 --> T2 --> T3 --> T5
    T4 --> T5 --> T6 --> T7
  end

  MODEL[("models/<br/>6 h · 12 h · 24 h models<br/>+ model card")]

  subgraph LIVE["Live: GitHub Actions, every 3 h"]
    direction TB
    L1["Fetch new data"]
    L2["Build features<br/>same code as training"]
    L3["Predict 6 / 12 / 24 h<br/>per-basin thresholds"]
    L4["Write outputs"]
    L1 --> L2 --> L3 --> L4
  end

  STATE[("live-data branch<br/>latest.json · history.json<br/>prediction log · recent data")]

  subgraph WEB["Dashboard (Next.js)"]
    direction TB
    W1["Server reads JSON<br/>refreshed every 5 min"]
    W2["Pages in English,<br/>Sinhala, Tamil"]
    W1 --> W2
  end

  DMC --> T1
  IMERG --> T4
  JMA --> T4
  T7 --> MODEL
  DMC --> L1
  IMERG --> L1
  JMA --> L1
  MODEL --> L3
  STATE -- "previous state" --> L1
  L4 --> STATE
  STATE --> W1
  W2 --> USERS(["People near the rivers"])
```

### One live run

```mermaid
sequenceDiagram
  autonumber
  participant GA as GitHub Actions
  participant LP as live_predict.py
  participant SRC as DMC · NASA IMERG · JMA
  participant LD as live-data branch
  participant DB as Dashboard

  GA->>LD: check out the saved state
  GA->>LP: run (login comes from repository secrets)
  LP->>SRC: new DMC reports, IMERG subsets, JMA forecast
  SRC-->>LP: data (a failed source is noted, the run carries on)
  LP->>LP: parse reports, build features, run the frozen model
  LP->>LD: latest.json, history.json, prediction log
  GA->>LD: force-push one commit (keeps the branch small)
  DB->>LD: read latest.json and history.json
  DB-->>DB: show the status, with a notice if data is late or a source failed
```

| Part | Where | What it does |
|---|---|---|
| Training pipeline | [`scripts/`](scripts) | Turns DMC reports since 2020, IMERG rain and JMA forecasts into a labelled table, cross-validates, and freezes the chosen model |
| Frozen model | [`models/`](models) | One model per horizon (6, 12, 24 h), plus a model card with each basin's alert threshold and rule |
| Live pipeline | [`live_predict.py`](scripts/live_predict.py), [`live-predictions.yml`](.github/workflows/live-predictions.yml) | Fetches only the new data, rebuilds features with the training code, predicts, and logs every prediction before its outcome is known |
| Live state | `live-data` branch | The latest outputs and the small rolling data the next run needs; one force-pushed commit |
| Dashboard | [`dashboard/`](dashboard) | Reads the published JSON and explains it in plain language; runs no model and needs no keys |

Design choices that keep it reliable:

- **Same code in training and live use.** The live run calls the same feature functions as
  training, with the same 4-hour IMERG delay and forecast runs issued before the report time, so
  the model never sees data it would not have had.
- **The model is frozen.** Live runs never retrain or retune, so the 2027 monsoons can be scored
  honestly against the prediction log.
- **Fails soft.** If one source is down, the run still predicts with what it has, records the
  failure in `latest.json`, and the dashboard shows a notice instead of stale numbers.
- **Small and free to run.** IMERG is read as small subsets around the gauges (about 1.6 MB a
  day), and the state branch is squashed to one commit each run.
- **Secrets stay in GitHub.** The NASA login is only in the repository's Actions secrets; the
  code, the data and the dashboard hold no keys.

## Live pipeline

The GitHub Actions workflow [`live-predictions.yml`](.github/workflows/live-predictions.yml) runs
every 3 hours, 30 minutes after the usual DMC report times. Each run:

1. downloads any new DMC water-level reports and parses them;
2. fetches IMERG Early as small OPeNDAP subsets (about 1.6 MB a day);
3. fetches the JMA forecast in a single request with retries;
4. builds the features and runs the frozen model in [`models/`](models);
5. writes `latest.json`, `history.json` and a prediction log to the `live-data` branch. The branch
   holds one force-pushed commit, so it stays small.

The NASA Earthdata login is kept in the repository's GitHub Actions secrets and never appears in
the code or the data. Every prediction is logged before its outcome is known, so the 2027
monsoons can be scored honestly.

To run it on your own computer, see [Run the model](#2-run-the-model).

## Dashboard

[`dashboard/`](dashboard) is the OyaCast website, built with Next.js. It only displays the
results; it runs no model. It is written for people living near the rivers: plain words, no
percentages, and clear steps to follow.

<p align="center">
  <img src="docs/screenshots/overview-en.png" alt="OyaCast overview in English: the map of the watched rivers, rain per river, how close each river is to a warning, and the river list" width="900">
</p>

<p align="center">
  <img src="docs/screenshots/overview-si.png" alt="The same overview in Sinhala" width="900">
</p>

<p align="center">
  <img src="docs/screenshots/overview-ta.png" alt="The same overview in Tamil" width="900">
</p>
<p align="center"><sub>The overview in English, Sinhala and Tamil</sub></p>

| Page | What it shows |
|---|---|
| **Overview** | Status at a glance, an interactive map of the island, rain per river, how close each river is to its warning level, warnings by day, and when the next update is due |
| **Rivers** | One card per river: the 6, 12 and 24 hour outlook, closeness to a warning, rain, and how reliable the warning has been |
| **History** | Warnings per river per day, and how close each river came, over the last two weeks |
| **Stay safe** | Emergency numbers, what to do before, during and after a flood, and a ready-kit checklist |
| **About** | How it works, how often each river's warning caught past floods, and data credits |

- **Map:** drag, pinch or use the buttons to move and zoom. Tap a river, gauge or district for
  details, or search for your district in the list. Each river is coloured from cyan to red as
  it nears its warning level, and gauges are marked as diamonds. Tabs switch to rain in the
  past or next 24 hours, shown as a tag on each river that gets darker with more rain.
- **Languages:** the whole site is available in English, Sinhala (සිංහල) and Tamil (தமிழ்).
  See [Languages](#languages) below.
- **Alerts:** amber means a flood warning (be ready), red means flooding now, and green means
  normal. Every status also has an icon and a label, so it never relies on colour alone. A
  notice appears when the data is late or a source failed to update.
- **Design:** the OyaCast palette (Deep Midnight Navy, Oceanic Blue, Hydro Azure, Cyan Surge,
  Rain Mist and Warning Amber), Plus Jakarta Sans and Inter type, light and dark themes, and a
  layout that works on phones.

### Languages

Flood warnings only help if people can read them, so every part of the site can be shown in
English, Sinhala or Tamil:

- **Easy to find:** a language bar sits at the top right of every page (full width on phones).
  One tap switches the page; the choice is saved in the browser, so the site opens in that
  language next time.
- **Everything is translated:** menus, headings, alerts, river and district names, towns and
  gauges on the map, dates and month names, the safety steps and the ready-kit checklist. The
  page language is also set for screen readers and search engines.
- **Readable script:** Sinhala and Tamil use Noto Sans Sinhala and Noto Sans Tamil, with
  slightly wider letter and line spacing so the letters don't crowd together.
- **No extra load for others:** the Sinhala and Tamil fonts are only downloaded when that
  language is on screen.
- **Smooth switch:** the highlight slides to the chosen language and the page fades while it
  redraws. The theme button switches light and dark with a circular reveal. Both animations
  are turned off for anyone who has "reduce motion" set on their device.

The translations are kept in one file per language, and a missing phrase stops the build, so
no page can show a half-translated screen. They have not yet been checked by a native speaker;
corrections are welcome.

See [dashboard/README.md](dashboard/README.md) to run or host it.

## Repository

| Path | Contents |
|---|---|
| `scripts/scrape_dmc.py`, `download_dmc.py` | DMC report index and PDFs |
| `scripts/build_water_level_dataset.py` | Gauge readings from the PDF tables |
| `scripts/ocr_image_reports.py` | OCR for reports that are scanned images |
| `scripts/build_flood_labels.py`, `event_diagnostic.py` | Flood labels per basin, and flood episodes |
| `scripts/download_imerg.py`, `rainfall_features.py` | IMERG rainfall and rolling rain features |
| `scripts/download_forecasts.py`, `forecast_features.py` | JMA forecasts and forecast features |
| `scripts/build_training_table.py` | Training table: labels, river state, rain and forecasts |
| `scripts/train_baselines.py`, `train_pooled.py` | Kelani baselines and the pooled all-basin models |
| `scripts/freeze_model.py`, `flood_model.py` | Freeze the chosen model, then load it and predict |
| `scripts/live_predict.py` | The live pipeline |
| `models/` | Frozen models (6, 12, 24 h) and `model_card.json` |
| `docs/model_results.md` | All results |
| `dashboard/` | The website |

## Known limitations

- DMC reports are irregular: about twice a day outside floods and more often during them.
- Flood onsets are few (14 to 94 per basin and horizon), so the scores are uncertain.
- An IMERG pixel is about 10 km across, too coarse for small streams. This is the main reason
  Kelani Upper and Nilwala score poorly.
- Live rainfall arrives about 4 hours late, and the JMA forecast is coarse (0.5°).
- Model scores are not calibrated probabilities, so the dashboard shows only how close each
  river is to its warning level.

## Next steps

1. Score the 2027 monsoons against the live prediction log, and change nothing before that.
2. Switch the live forecast to ECMWF (AIFS), and retrain once about two seasons have been
   archived. A better forecast is the largest remaining gain.

## License

[MIT](LICENSE). The data belongs to the sources listed above and is used under their terms.
