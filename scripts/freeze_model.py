import json

import joblib
import numpy as np
import pandas as pd

from datetime import datetime
from pathlib import Path
from sklearn.metrics import average_precision_score

from flood_model import CARD_FILE, MODELS_DIR, model_file
from train_baselines import FALSE_ALARM_RATE, HORIZONS, known_rows, logreg, hgb
from train_pooled import (
    ENSEMBLE_SET,
    feature_sets,
    load_table,
    out_of_fold,
)


# Basins where the model was no better than a plain 24 h rain threshold
# in CV (onset PR-AUC 0.13-0.16 vs 0.19-0.27): their alerts use the rain
# threshold and are marked low confidence. Kelani Upper floods are short
# spikes on small gauges; even perfect rain only lifted the model to ~0.35.
RAIN_RULE_BASINS = {"Kelani Upper"}
RAIN_RULE_COLUMN = "rain_24h_basin_mean"

# a basin's model counts as "medium" confidence below this CV onset PR-AUC
# at the 12 h horizon, "high" at or above it
HIGH_CONFIDENCE_PR_AUC = 0.45


def threshold_at(scores, y, rate=FALSE_ALARM_RATE):
    """Score above which `rate` of the no-flood rows would alarm."""
    negatives = scores[y == 0]
    return float(np.quantile(negatives, 1 - rate))


def recall_above(scores, y, threshold):
    pos = scores[y == 1]
    return float((pos >= threshold).mean()) if len(pos) else float("nan")


def basin_rules(data, target, score):
    """Per basin: alert threshold at the false-alarm rate, from the
    out-of-fold CV scores, and what it catches."""
    y = data[target].astype(int)
    onset = data["flood_now"] == 0
    rules = {}
    for basin in sorted(data["basin"].unique()):
        b = (data["basin"] == basin) & score.notna()
        thr = threshold_at(score[b].to_numpy(), y[b].to_numpy())
        o = b & onset
        rule = {
            "model_threshold": round(thr, 4),
            "cv_onset_pr_auc": round(float(average_precision_score(
                y[o], score[o])), 3),
            "cv_recall_all": round(recall_above(
                score[b].to_numpy(), y[b].to_numpy(), thr), 3),
            "cv_recall_onset": round(recall_above(
                score[o].to_numpy(), y[o].to_numpy(), thr), 3),
            "cv_onset_floods": int(y[o].sum()),
        }
        if basin in RAIN_RULE_BASINS:
            rain = np.expm1(data.loc[b, RAIN_RULE_COLUMN]).to_numpy()
            rain_thr = threshold_at(rain, y[b].to_numpy())
            rule.update({
                "alert_rule": "rain_threshold",
                "rain_column": RAIN_RULE_COLUMN,
                "rain_threshold_mm": round(rain_thr, 1),
                "cv_rain_recall_onset": round(recall_above(
                    np.expm1(data.loc[o, RAIN_RULE_COLUMN]).to_numpy(),
                    y[o].to_numpy(), rain_thr), 3),
                "confidence": "low",
            })
        else:
            rule["alert_rule"] = "model"
        rules[basin] = rule
    return rules


def main():
    table, basin_cols, station_cols, rate_cols = load_table()
    features = feature_sets(basin_cols, station_cols, rate_cols)[ENSEMBLE_SET]
    train = table[table["split"] == "train"]
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    card = {
        "model": f"pooled ensemble {ENSEMBLE_SET}: mean of logistic "
                 "regression and gradient-boosted trees probabilities",
        "frozen_at": datetime.now().isoformat(timespec="seconds"),
        "fitted_on": "all labelled report times 2020-05 to 2026-12 "
                     "(the 2026 test had already been used)",
        "thresholds_from": "out-of-fold CV scores, 2020-2025, at a "
                           f"{FALSE_ALARM_RATE:.0%} false-alarm rate per basin",
        "honest_check": "none yet: score the live forecasts logged from "
                        "2027 on before changing anything",
        "features": features,
        "log1p_columns": "applied inside prepare_features (train_pooled.py)",
        "horizons": {},
    }

    for horizon in HORIZONS:
        target = f"flood_next_{horizon}h"

        # thresholds from CV (out-of-fold), on the training years only
        data = known_rows(train, target)
        score = (out_of_fold(data, target, logreg, features)
                 + out_of_fold(data, target, hgb, features)) / 2
        rules = basin_rules(data, target, score)
        for rule in rules.values():
            rule.setdefault(
                "confidence",
                "high" if rule["cv_onset_pr_auc"] >= HIGH_CONFIDENCE_PR_AUC
                else "medium")

        # final models on every labelled row, 2026 included
        fit_on = known_rows(table, target)
        models = {}
        for name, make in (("logreg", logreg), ("hgb", hgb)):
            model = make()
            model.fit(fit_on[features], fit_on[target].astype(int))
            models[name] = model
        joblib.dump({**models, "features": features, "horizon": horizon},
                    model_file(horizon))

        card["horizons"][str(horizon)] = {
            "fitted_rows": int(len(fit_on)),
            "fitted_floods": int(fit_on[target].astype(int).sum()),
            "basins": rules,
        }
        print(f"\n{horizon} h: fitted on {len(fit_on)} rows "
              f"({int(fit_on[target].astype(int).sum())} floods) -> "
              f"{model_file(horizon).name}")
        print(pd.DataFrame(rules).T[[
            "alert_rule", "confidence", "model_threshold", "cv_onset_pr_auc",
            "cv_recall_onset", "cv_recall_all", "cv_onset_floods",
        ]].to_string())

    CARD_FILE.write_text(json.dumps(card, indent=2), encoding="utf-8")
    print(f"\nModel card -> {CARD_FILE}")


if __name__ == "__main__":
    main()
