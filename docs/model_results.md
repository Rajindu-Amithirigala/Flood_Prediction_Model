# Flood model results

Status on 2026-12-23. All scores are **onset PR-AUC**: scored only on report
times when the basin is not flooding yet, which is the early-warning
question. Onset floods are 1-4 % of those rows, so guessing scores about
0.01-0.04. Unless marked "test 2026", scores come from cross-validation on
2020-2025 with 5 time blocks shared by all basins (one storm never sits in
both training and validation).

The 2026 held-out test was used once, on 23 Dec 2026, for pooled logreg C /
hgb C. Everything chosen after that was chosen on CV only, so those numbers
are somewhat optimistic. The next honest check is the live forecasts logged
from 2027 on.

## Frozen model

`scripts/freeze_model.py` writes `models/flood_ensemble_{6,12,24}h.joblib` and
`models/model_card.json`; `scripts/flood_model.py` loads them and predicts.

- **Model:** the mean of a logistic regression and gradient-boosted trees
  probability, one model for all basins (feature set E below).
- **Fitted on:** every labelled report time, May 2020 to Dec 2026.
- **Alert thresholds:** per basin, set so that 5 % of no-flood report
  times would alarm (from out-of-fold CV scores).
- **Kelani Upper:** alerts on IMERG rain instead (about 40 mm in 24 h),
  marked low confidence; the model is no better there.

CV onset PR-AUC and share of onset floods caught at the alert threshold:

| Basin | 6 h | 12 h | 24 h | Caught at 12 h | Confidence |
|---|---|---|---|---|---|
| Kalu Ganga | 0.66 | 0.77 | 0.79 | 86 % | high |
| Kelani Lower (Hanwella, Nagalagam St) | 0.65 | 0.73 | 0.60 | 96 % | high |
| Attanagalu Oya | 0.66 | 0.69 | 0.60 | 80 % | high |
| Gin Ganga | 0.38 | 0.56 | 0.62 | 72 % | high from 12 h |
| Nilwala Ganga | 0.24 | 0.21 | 0.23 | 33 % | medium |
| Kelani Upper (rain rule) | - | - | - | 39 % | low |
| All basins | 0.43 | 0.52 | 0.53 | - | |

Persistence (river level now) scores 0.28 / 0.29 / 0.32 on all basins.

## Labels and data

- One row per (basin, DMC report time). A basin is flooding if any of its
  gauges is at or above minor flood level; not flooding only if every gauge
  reported. Targets: flood at any report in the next 6 / 12 / 24 h.
- The Kelani is two label basins. Its upper gauges (Holombuwa above all)
  flood in short spikes a few hours after local rain; Hanwella and
  Nagalagam Street flood slowly from the whole basin. One "any gauge" label
  mixed the two and nothing beat persistence on it.
- Missing thresholds are filled from the same station's nearest report
  (Thalgahagoda left them blank in most of 2021). Nilwala unknown labels
  fell from 173 to 94; its scores did not change.
- Rain inputs: IMERG Early at the gauge pixels with 4 h latency; the rain
  printed in each DMC report (rain since 9:00 am, window read from the
  header or the report time); JMA rain forecasts for the next 6 / 12 / 24 h
  from runs out before the report time (Open-Meteo Previous Runs API).

## Feature sets

| Set | Inputs |
|---|---|
| A | basin rain (6 h, 24 h, 48 h, 7 d IMERG) + basin flag; trained on not-flooding rows only |
| B | A + river summaries (highest and mean gauge level as % of minor flood, share of gauges flooding) |
| C | B + each gauge's own level |
| D | C + each gauge's rate of change |
| E | D + JMA rain forecast for the next 6 / 12 / 24 h |

## Score history

All basins, onset PR-AUC at 6 / 12 / 24 h:

| Step | Model | Score |
|---|---|---|
| Kelani only (before pooling) | persistence | 0.26 / 0.33 / 0.26 (Kelani) |
| | logreg B | 0.29 / 0.30 / 0.21 (Kelani) |
| Pooled, A trained on every row | logreg A | 0.04 / 0.07 / 0.15 |
| | rain threshold (24 h) | 0.09 / 0.16 / 0.23 |
| Pooled, A on not-flooding rows | logreg A | 0.06 / 0.13 / 0.22 |
| Pooled B | hgb B | 0.36 / 0.40 / 0.43 |
| Pooled C | logreg C | 0.33 / 0.43 / 0.48 |
| | hgb C | 0.39 / 0.44 / 0.44 |
| **Test 2026, pooled C** | persistence | 0.21 / 0.24 / 0.29 |
| | logreg C | 0.28 / 0.37 / 0.44 (Kelani 0.18 / 0.07 / 0.05) |
| | hgb C | 0.43 / 0.45 / 0.45 |
| Kelani split, D | hgb D | 0.41 / 0.48 / 0.49 |
| D + DMC gauge rain (not adopted) | hgb | 0.42 / 0.49 / 0.53 |
| E (D + JMA forecast) | logreg E | 0.32 / 0.46 / 0.51 |
| | hgb E | 0.40 / 0.50 / 0.51 |
| **Ensemble E (frozen)** | mean of logreg E and hgb E | **0.43 / 0.52 / 0.53** |

## What did not help

- **Rain-only models trained on every row** learned "a wet week means it is
  still flooded" and scored below the plain rain threshold on onset rows.
- **Basin-specific rain weights, rain scaled to each basin's climate, the
  wettest pixel or each gauge's own pixel:** no gain.
- **Alert-level features** (level as % of alert level): mixed, hurt the
  Kelani.
- **DMC gauge rain:** small gains at 24 h (0.49 to 0.53 for hgb), inside the
  noise; kept in the table, not in the model.
- **Kelani Upper:** nothing beat a 24 h rain threshold (about 0.27). With
  the rain that actually fell next given to the model (a diagnostic, not
  usable), it reached only about 0.35: its floods are short spikes that the
  reports often miss and a 10 km rain pixel cannot see.

## Rain forecasts

Archived forecasts at fixed lead times on Open-Meteo: JMA from 2020 (0.5
degree); ECMWF IFS, GFS, ICON, GEM from about Feb 2024; ECMWF AIFS from about
2025. Over Kelani Upper since 2024, forecast vs. realised next-24 h rain
correlated 0.65 for ECMWF AIFS, 0.40-0.47 for the others and 0.32 for JMA
(repeating the last 24 h: 0.46). Given perfect next-24 h rain, the model
would reach about 0.49 / 0.58 / 0.63 on all basins, so a better forecast is
the largest remaining gain outside Kelani Upper.

## Next steps

1. Live pipeline: DMC report, IMERG Early, forecast, features, the frozen
   model; log every prediction before the outcome is known.
2. Score the 2027 monsoons against the log; change nothing before that.
3. Switch the live forecast to ECMWF (AIFS) and retrain with it once about
   two seasons are archived.
