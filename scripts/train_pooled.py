import argparse

import numpy as np
import pandas as pd

from pathlib import Path

from build_flood_labels import STATION_LABEL_BASIN
from train_baselines import (
    FALSE_ALARM_RATE,
    HORIZONS,
    MODELS,
    N_FOLDS,
    SEED,
    balanced_folds,
    known_rows,
    score_rows,
)


ROOT = Path(__file__).resolve().parents[1]
TABLE_FILE = ROOT / "data/final/training_table.parquet"
RESULTS_FILE = ROOT / "data/final/pooled_results.csv"

KELANI = "Kelani Ganga"
BASIN_NAMES = sorted(set(STATION_LABEL_BASIN.values()))

# same four rain windows as the Kelani baselines, but each row's own basin
RAIN_COLS = [
    "rain_6h_basin_mean",
    "rain_24h_basin_mean",
    "rain_48h_basin_mean",
    "rain_7d_basin_mean",
]
# station-specific gauges (Hanwella, ...) do not exist in every basin, so
# the river state is summarised the same way for all of them
RIVER_COLS = [
    "river_pct_max",
    "river_pct_mean",
    "river_frac_flooding",
]
SUMMARY_PCT = ("river_pct_max", "river_pct_mean")
# JMA forecast rain for the next 6 / 12 / 24 h (forecast_features.py)
FORECAST_COLS = ["fc_rain_next6h", "fc_rain_next12h", "fc_rain_next24h"]


def prepare_features(table):
    """Derived model inputs, the same for training and live use: basin
    summaries of the gauges, a flag per basin (fixed list, so one live
    basin still gets every column) and log1p on the skewed rain columns."""
    table = table.copy()
    station_cols = [c for c in table.columns if c.startswith("river_pct_")
                    and c not in SUMMARY_PCT]
    table["river_pct_mean"] = table[station_cols].mean(axis=1)
    reported = table["n_stations_reported"].replace(0, np.nan)
    table["river_frac_flooding"] = table["river_n_flooding"] / reported

    # basin base rates differ a lot (Kelani floods are rare), so each
    # model gets a basin indicator
    basin_cols = []
    for basin in BASIN_NAMES:
        col = "is_" + basin.lower().replace(" ", "_")
        table[col] = (table["basin"] == basin).astype(float)
        basin_cols.append(col)

    for col in RAIN_COLS + FORECAST_COLS:
        table[col] = np.log1p(table[col])
    rate_cols = [c for c in table.columns if c.startswith("river_rate_")]
    return table, basin_cols, station_cols, rate_cols


def load_table():
    table, basin_cols, station_cols, rate_cols = prepare_features(
        pd.read_parquet(TABLE_FILE))
    table["episode_block"] = table["cv_fold"]
    table["cv_fold"] = balanced_folds(table)
    return table, basin_cols, station_cols, rate_cols


# Rain-only models train on rows where the basin is not flooding yet.
# Trained on every row they mostly learn "a wet week means it is still
# flooded", which says nothing about onset: in CV that put them below the
# plain 24 h rain threshold on onset rows (all basins, 12 h: 0.07 vs 0.16;
# onset-trained 0.13). River-state models do better on all rows (a high
# but falling river is informative), so B keeps them.
ONSET_ONLY = {"A": True, "B": False, "C": False, "D": False, "E": False}


def out_of_fold(data, target, make_model, features, onset_only=False):
    """Hold out one cv_fold at a time; optionally fit only on rows that
    are not flooding now. Every held-out row is still scored."""
    preds = pd.Series(np.nan, index=data.index)
    y = data[target].astype(int)
    can_fit = (data["flood_now"] == 0) if onset_only \
        else pd.Series(True, index=data.index)
    for fold in sorted(data["cv_fold"].unique()):
        held = data["cv_fold"] == fold
        fit = ~held & can_fit
        if y[fit].nunique() < 2:
            continue
        model = make_model()
        model.fit(data.loc[fit, features], y[fit])
        preds[held] = model.predict_proba(data.loc[held, features])[:, 1]
    return preds


def feature_sets(basin_cols, station_cols, rate_cols):
    c = RAIN_COLS + RIVER_COLS + basin_cols + station_cols
    return {
        "A": RAIN_COLS + basin_cols,
        "B": RAIN_COLS + RIVER_COLS + basin_cols,
        "C": c,
        # D: C plus each gauge's rate of change (percentage points per
        # hour since its previous report)
        "D": c + rate_cols,
        # E: D plus the JMA rain forecast. Coarse (0.5 degree) and weak
        # over the small upper-Kelani catchments, but it added 0.02-0.07
        # onset PR-AUC elsewhere in CV
        "E": c + rate_cols + FORECAST_COLS,
    }


# fixed before the 2026 test was run, from the CV results: nothing else
# is scored on 2026
TEST_MODELS = [("logreg", "C"), ("hgb", "C")]

# the ensemble averages the logreg and hgb probabilities on this feature
# set. In CV it matched or beat the better of the two in most basins
# (all basins, onset: 0.44 / 0.52 / 0.54 at 6 / 12 / 24 h vs 0.40 /
# 0.50 / 0.51 for hgb E): the two models make different mistakes.
ENSEMBLE_SET = "E"


def evaluate_cv(table, basin_cols, station_cols, rate_cols, rng):
    # C adds each gauge's own level (% of its minor flood level), empty
    # on other basins' rows: trees split on the gaps, logistic regression
    # gets a missing flag. Basin summaries alone hide which gauge rises
    # first; in CV this raised onset PR-AUC in every basin.
    features = feature_sets(basin_cols, station_cols, rate_cols)
    train = table[table["split"] == "train"]
    rows = []
    for horizon in HORIZONS:
        target = f"flood_next_{horizon}h"
        data = known_rows(train, target)
        scores = {
            "persistence": data["river_pct_max"].fillna(0),
            "rain_threshold": data["rain_24h_basin_mean"],
        }
        for model_name, make_model in MODELS.items():
            for set_name, cols in features.items():
                scores[f"pooled_{model_name}_{set_name}"] = out_of_fold(
                    data, target, make_model, cols, ONSET_ONLY[set_name]
                )
        scores[f"pooled_ensemble_{ENSEMBLE_SET}"] = (
            scores[f"pooled_logreg_{ENSEMBLE_SET}"]
            + scores[f"pooled_hgb_{ENSEMBLE_SET}"]
        ) / 2

        y = data[target].astype(int)
        onset = data["flood_now"] == 0
        for basin in ["all basins"] + sorted(data["basin"].unique()):
            in_basin = (data["basin"] == basin) if basin != "all basins" \
                else pd.Series(True, index=data.index)
            for name, score in scores.items():
                ok = score.notna() & in_basin
                for subset, mask in (("all", ok), ("onset", ok & onset)):
                    row = score_rows(
                        name, horizon, subset, y[mask], score[mask],
                        data.loc[mask, "episode_block"], rng,
                    )
                    row["basin"] = basin
                    rows.append(row)
    return pd.DataFrame(rows)


def evaluate_test(table, basin_cols, station_cols, rate_cols, rng):
    """Fit on all 2020-2025 rows, score 2026 once."""
    features = feature_sets(basin_cols, station_cols, rate_cols)
    train = table[table["split"] == "train"]
    test = table[table["split"] == "test"]
    rows = []
    for horizon in HORIZONS:
        target = f"flood_next_{horizon}h"
        fit_on = known_rows(train, target)
        data = known_rows(test, target)
        scores = {"persistence": data["river_pct_max"].fillna(0)}
        for model_name, set_name in TEST_MODELS:
            cols = features[set_name]
            fit = fit_on[fit_on["flood_now"] == 0] if ONSET_ONLY[set_name] \
                else fit_on
            model = MODELS[model_name]()
            model.fit(fit[cols], fit[target].astype(int))
            scores[f"pooled_{model_name}_{set_name}"] = pd.Series(
                model.predict_proba(data[cols])[:, 1], index=data.index)

        y = data[target].astype(int)
        onset = data["flood_now"] == 0
        for basin in ["all basins"] + sorted(data["basin"].unique()):
            in_basin = (data["basin"] == basin) if basin != "all basins" \
                else pd.Series(True, index=data.index)
            for name, score in scores.items():
                for subset, mask in (("all", in_basin), ("onset", in_basin & onset)):
                    row = score_rows(name, horizon, subset, y[mask],
                                     score[mask], None, rng)
                    row["basin"] = basin
                    rows.append(row)
    return pd.DataFrame(rows)


def show(results):
    cols = ["model", "pr_auc", "recall_at_5pct_fa"]
    if "pr_auc_lo" in results:
        results = results.assign(
            pr_auc_90=results["pr_auc_lo"].map("{:.2f}".format)
            + "-" + results["pr_auc_hi"].map("{:.2f}".format),
        )
        cols.append("pr_auc_90")
    for (basin, horizon, subset), part in results.groupby(
            ["basin", "horizon_h", "subset"], sort=False):
        first = part.iloc[0]
        print(f"\n{basin}, {horizon} h, {subset}: {first['rows']} rows, "
              f"{first['floods']} floods, base rate {first['base_rate']:.3f}")
        print(part[cols].to_string(index=False, float_format="{:.3f}".format))


def main():
    parser = argparse.ArgumentParser(
        description="Pooled flood models trained on all basins, scored on "
                    f"{N_FOLDS}-fold time-block CV (2020-2025)"
    )
    parser.add_argument(
        "--final-test", action="store_true",
        help="also score the 2026 held-out test set (run once, at the end)",
    )
    args = parser.parse_args()

    rng = np.random.default_rng(SEED)
    table, basin_cols, station_cols, rate_cols = load_table()
    results = evaluate_cv(table, basin_cols, station_cols, rate_cols, rng)
    results.insert(0, "evaluation", "cv_2020_2025")
    show(results)

    if args.final_test:
        test_results = evaluate_test(table, basin_cols, station_cols,
                                     rate_cols, rng)
        test_results.insert(0, "evaluation", "test_2026")
        print("\n=== Held-out test, 2026 ===")
        show(test_results)
        results = pd.concat([results, test_results], ignore_index=True)

    results.to_csv(RESULTS_FILE, index=False)
    print(f"\nRecall at a {FALSE_ALARM_RATE:.0%} false-alarm rate. "
          f"Saved {RESULTS_FILE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
