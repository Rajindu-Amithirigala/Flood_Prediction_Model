"""Baseline flood models for the Kelani basin.

For each horizon (6 / 12 / 24 h), compare:
  persistence      river level now (river_pct_max), no training
  hanwella_level   Hanwella level now, the best single gauge, no training
  rain_threshold   basin-mean 24 h rainfall, no training
  logreg_A / B     L2 logistic regression
  hgb_A / B        shallow gradient-boosted trees
where A = rainfall only and B = A + river state.

Evaluation is grouped cross-validation on the training period (before
2026): the per-episode cv_fold blocks are merged into 5 contiguous folds
with similar flood counts, and one fold is held out at a time.
Out-of-fold predictions are pooled and scored on
  all     every row with a known label
  onset   rows where the basin is not flooding yet (flood_now == 0)
The onset subset is the real early-warning question: persistence scores
well on "all" just by recognising floods already in progress.

Metrics: PR-AUC (average precision; compare to the base rate) and recall
at a 5 % false-alarm rate, each with a 90 % interval from resampling
whole time blocks (the cv_fold blocks, cut between flood episodes of all
basins), since rows inside an episode are not independent.

The 2026 test set is scored only with --final-test. Run that once, at
the end, after all choices have been made on cross-validation.
"""

import argparse

from itertools import combinations

import numpy as np
import pandas as pd

from pathlib import Path
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


ROOT = Path(__file__).resolve().parents[1]
TABLE_FILE = ROOT / "data/final/training_table.parquet"
RESULTS_FILE = ROOT / "data/final/baseline_results.csv"

# the training table holds every basin; these baselines stay Kelani-only
BASIN = "Kelani Ganga"

HORIZONS = [6, 12, 24]
FALSE_ALARM_RATE = 0.05
N_BOOT = 1000
SEED = 0

N_FOLDS = 5

# few, weakly overlapping inputs: with ~100 positives, many correlated
# rainfall columns made logistic weights flip sign at random
RAIN_COLS = [
    "rain_6h_basin_mean",   # burst
    "rain_24h_basin_mean",  # event
    "rain_48h_basin_mean",  # multi-day event
    "rain_7d_basin_mean",   # antecedent wetness
]
# Holombuwa is first over minor flood level in 10 of 18 episode starts;
# Hanwella and Glencourse levels were the best single onset signals.
# Rates of change were dropped: reports are hours apart, so they are noisy
# and lowered onset scores. Chosen on the CV data, so treat small gains
# over the persistence baselines as optimistic.
RIVER_COLS = [
    "river_pct_max",
    "river_pct_hanwella",
    "river_pct_glencourse",
    "river_pct_holombuwa",
]

FEATURES = {
    # no season_sin / season_cos: one sine pair has a single yearly peak,
    # but Kelani floods come in two monsoons (May-Jun, Nov-Dec); in CV
    # it lowered every model
    "A": RAIN_COLS,
    "B": RAIN_COLS + RIVER_COLS,
}


def logreg():
    # median imputation plus a missing flag: a station is sometimes
    # missing from a report
    return make_pipeline(
        SimpleImputer(strategy="median", add_indicator=True),
        StandardScaler(),
        LogisticRegression(C=0.1, class_weight="balanced", max_iter=2000),
    )


def hgb():
    # kept small on purpose: about 100 positives in total
    return HistGradientBoostingClassifier(
        max_depth=3,
        learning_rate=0.05,
        max_iter=150,
        min_samples_leaf=20,
        l2_regularization=1.0,
        class_weight="balanced",
        random_state=SEED,
    )


MODELS = {"logreg": logreg, "hgb": hgb}


def balanced_folds(table, n_folds=N_FOLDS):
    """Merge the per-episode cv_fold blocks into n_folds contiguous groups
    with flood counts as even as possible.

    Holding out one small episode barely changes the model, while holding
    out the largest one (late 2025) weakens it a lot; pooled out-of-fold
    scores then mix models of very different strength and every trained
    model is penalised. Even groups keep the fold models comparable.
    """
    train = table[table["cv_fold"].notna()]
    floods = train.groupby("cv_fold")["flood_now"].sum().sort_index()
    blocks = floods.index.to_list()
    running = np.concatenate([[0], np.cumsum(floods.to_numpy(dtype=float))])

    best, best_cost = None, np.inf
    for cuts in combinations(range(1, len(blocks)), n_folds - 1):
        edges = (0, *cuts, len(blocks))
        sizes = np.diff(running[list(edges)])
        cost = np.dot(sizes, sizes)
        if cost < best_cost:
            best, best_cost = edges, cost

    mapping = {}
    for group, (a, b) in enumerate(zip(best, best[1:])):
        for block in blocks[a:b]:
            mapping[block] = group
    return table["cv_fold"].map(mapping).astype("Int64")


def load_table():
    table = pd.read_parquet(TABLE_FILE)
    table = table[table["basin"] == BASIN].reset_index(drop=True)
    if table.empty:
        raise SystemExit(
            f"No '{BASIN}' rows: the training table now labels the Kelani "
            "as 'Kelani Upper' and 'Kelani Lower'. These whole-Kelani "
            "baselines are kept for the record; use train_pooled.py."
        )
    table["episode_block"] = table["cv_fold"]
    table["cv_fold"] = balanced_folds(table)
    # rainfall is heavily skewed; log1p helps logistic regression and
    # does not change tree splits
    for col in RAIN_COLS:
        table[col] = np.log1p(table[col])
    return table


def known_rows(table, target):
    return table[table[target].notna()].copy()


def out_of_fold(data, target, make_model, features):
    """Hold out one cv_fold (group of flood episodes) at a time."""
    preds = pd.Series(np.nan, index=data.index)
    y = data[target].astype(int)
    for fold in sorted(data["cv_fold"].unique()):
        held = data["cv_fold"] == fold
        if y[~held].nunique() < 2:
            continue
        model = make_model()
        model.fit(data.loc[~held, features], y[~held])
        preds[held] = model.predict_proba(data.loc[held, features])[:, 1]
    return preds


def recall_at_false_alarm(y, score, rate=FALSE_ALARM_RATE):
    negatives = score[y == 0]
    if len(negatives) == 0 or (y == 1).sum() == 0:
        return np.nan
    threshold = np.quantile(negatives, 1 - rate)
    return float((score[y == 1] > threshold).mean())


def metrics(y, score):
    y = np.asarray(y)
    score = np.asarray(score)
    if (y == 1).sum() == 0 or (y == 0).sum() == 0:
        return np.nan, np.nan
    return average_precision_score(y, score), recall_at_false_alarm(y, score)


def episode_bootstrap(y, score, groups, rng):
    """90 % interval for both metrics, resampling whole folds."""
    y, score, groups = map(np.asarray, (y, score, groups))
    folds = np.unique(groups)
    index = {f: np.flatnonzero(groups == f) for f in folds}
    draws = []
    for _ in range(N_BOOT):
        pick = rng.choice(folds, size=len(folds), replace=True)
        rows = np.concatenate([index[f] for f in pick])
        draws.append(metrics(y[rows], score[rows]))
    draws = np.array(draws, dtype=float)
    low = np.nanpercentile(draws, 5, axis=0)
    high = np.nanpercentile(draws, 95, axis=0)
    return low, high


def score_rows(name, horizon, subset, y, score, groups, rng):
    pr_auc, recall = metrics(y, score)
    row = {
        "horizon_h": horizon,
        "subset": subset,
        "model": name,
        "rows": len(y),
        "floods": int(np.sum(y)),
        "base_rate": float(np.mean(y)),
        "pr_auc": pr_auc,
        "recall_at_5pct_fa": recall,
    }
    if groups is not None:
        low, high = episode_bootstrap(y, score, groups, rng)
        row.update(pr_auc_lo=low[0], pr_auc_hi=high[0],
                   recall_lo=low[1], recall_hi=high[1])
    return row


def baseline_scores(data):
    return {
        "persistence": data["river_pct_max"].fillna(0),
        "hanwella_level": data["river_pct_hanwella"].fillna(0),
        "rain_threshold": data["rain_24h_basin_mean"],
    }


def evaluate_cv(table, rng):
    train = table[table["split"] == "train"]
    rows = []
    for horizon in HORIZONS:
        target = f"flood_next_{horizon}h"
        data = known_rows(train, target)
        scores = baseline_scores(data)
        for model_name, make_model in MODELS.items():
            for set_name, features in FEATURES.items():
                scores[f"{model_name}_{set_name}"] = out_of_fold(
                    data, target, make_model, features
                )
        # pooling check: ranks rows exactly like rain_threshold within a
        # fold, so any gap to rain_threshold is the cost of pooling fold
        # models, not of the model. Judge trained models against this.
        scores["cv_reference"] = out_of_fold(
            data, target, logreg, ["rain_24h_basin_mean"]
        )

        y = data[target].astype(int)
        onset = data["flood_now"] == 0
        for name, score in scores.items():
            ok = score.notna()
            for subset, mask in (("all", ok), ("onset", ok & onset)):
                rows.append(score_rows(
                    name, horizon, subset, y[mask], score[mask],
                    data.loc[mask, "episode_block"], rng,
                ))
    return pd.DataFrame(rows)


def evaluate_test(table, rng):
    """Fit on all training rows, score 2026 once."""
    train = table[table["split"] == "train"]
    test = table[table["split"] == "test"]
    rows = []
    for horizon in HORIZONS:
        target = f"flood_next_{horizon}h"
        fit_on = known_rows(train, target)
        data = known_rows(test, target)
        scores = baseline_scores(data)
        for model_name, make_model in MODELS.items():
            for set_name, features in FEATURES.items():
                model = make_model()
                model.fit(fit_on[features], fit_on[target].astype(int))
                scores[f"{model_name}_{set_name}"] = pd.Series(
                    model.predict_proba(data[features])[:, 1], index=data.index
                )

        y = data[target].astype(int)
        onset = data["flood_now"] == 0
        for name, score in scores.items():
            for subset, mask in (("all", score.notna()), ("onset", onset)):
                rows.append(score_rows(
                    name, horizon, subset, y[mask], score[mask], None, rng,
                ))
    return pd.DataFrame(rows)


def show(results, title):
    print(f"\n=== {title} ===")
    for (horizon, subset), part in results.groupby(["horizon_h", "subset"]):
        first = part.iloc[0]
        print(f"\n{horizon} h, {subset}: {first['rows']} rows, "
              f"{first['floods']} floods, base rate {first['base_rate']:.3f}")
        cols = ["model", "pr_auc", "recall_at_5pct_fa"]
        if "pr_auc_lo" in part:
            part = part.assign(
                pr_auc_90=part["pr_auc_lo"].map("{:.2f}".format)
                + "-" + part["pr_auc_hi"].map("{:.2f}".format),
            )
            cols.append("pr_auc_90")
        print(part[cols].to_string(index=False, float_format="{:.3f}".format))


def main():
    parser = argparse.ArgumentParser(
        description="Baseline flood models for the Kelani basin"
    )
    parser.add_argument(
        "--final-test", action="store_true",
        help="also score the 2026 held-out test set (run once, at the end)",
    )
    args = parser.parse_args()

    rng = np.random.default_rng(SEED)
    table = load_table()

    results = evaluate_cv(table, rng)
    results.insert(0, "evaluation", "cv_2020_2025")
    show(results, f"{N_FOLDS}-fold episode-grouped CV, 2020-2025")

    if args.final_test:
        test_results = evaluate_test(table, rng)
        test_results.insert(0, "evaluation", "test_2026")
        show(test_results, "Held-out test, 2026")
        results = pd.concat([results, test_results], ignore_index=True)

    results.to_csv(RESULTS_FILE, index=False)
    print(f"\nSaved {RESULTS_FILE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
