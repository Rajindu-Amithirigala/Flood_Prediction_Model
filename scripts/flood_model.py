import json

import joblib
import pandas as pd

from pathlib import Path

from train_pooled import prepare_features


ROOT = Path(__file__).resolve().parents[1]
MODELS_DIR = ROOT / "models"
CARD_FILE = MODELS_DIR / "model_card.json"


def model_file(horizon):
    return MODELS_DIR / f"flood_ensemble_{horizon}h.joblib"


def load_card():
    return json.loads(CARD_FILE.read_text(encoding="utf-8"))


def predict(rows, horizon, card=None):
    """Flood-in-the-next-`horizon`-hours scores for training-table-style
    rows (one per basin and report time, columns as build_training_table
    writes them). Returns probability, the basin's alert threshold, the
    alert flag and the confidence label from the model card."""
    card = card or load_card()
    bundle = joblib.load(model_file(horizon))
    features = bundle["features"]

    prepared, *_ = prepare_features(rows)
    X = prepared.reindex(columns=features)  # missing inputs -> NaN
    probability = (bundle["logreg"].predict_proba(X)[:, 1]
                   + bundle["hgb"].predict_proba(X)[:, 1]) / 2

    basin_rules = card["horizons"][str(horizon)]["basins"]
    out = pd.DataFrame({
        "basin": rows["basin"].to_numpy(),
        "time_sl": rows["time_sl"].to_numpy(),
        "probability": probability,
    })
    out["threshold"] = out["basin"].map(
        lambda b: basin_rules[b]["model_threshold"])
    out["alert"] = out["probability"] >= out["threshold"]

    # basins where the model is no better than a rain threshold alert on
    # rain instead (see the card); the probability is still reported
    for basin, rule in basin_rules.items():
        if rule.get("alert_rule") == "rain_threshold":
            mask = out["basin"] == basin
            rain = rows.loc[mask.to_numpy(), rule["rain_column"]].to_numpy()
            out.loc[mask, "alert"] = rain >= rule["rain_threshold_mm"]
    out["alert"] = out["alert"].fillna(False).astype(bool)
    out["confidence"] = out["basin"].map(
        lambda b: basin_rules[b]["confidence"])
    out["probability"] = out["probability"].astype(float).round(4)
    return out
