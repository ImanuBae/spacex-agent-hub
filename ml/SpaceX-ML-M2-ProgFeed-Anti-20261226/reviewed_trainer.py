#!/usr/bin/env python3
"""M2 source-only external programming assessment experiment (ProgFeed).

Scope & Provenance
------------------
- NEW M2 source-only genuine external programming assessment experiment.
  Not product training, not model deployment, and no production model export.
- External source: author-published ProgFeed GitHub dataset (UMass,
  research-consented deidentified adult learners only, CC BY 4.0, pinned commit
  ``e020c7c013187dba7b4130991eadc539d115526a``).
- Official dictionary documents per-test statuses and timestamps; no learner
  code, free text, surveys, absolute timestamps, or PII are used or stored.
- Projected local CSV splits must have exact columns:
  ``learner_id,item_id,lab_id,event_index,correct``.
- ``item_id`` and ``lab_id`` are treated strictly as proxy tasks, not validated
  knowledge components. Metrics evaluate next-batch correctness prediction only
  and make no mastery claim or target metric claim.

Models Compared (Fit-Only Parameters, Strictly Prior Event Batches)
-------------------------------------------------------------------
1. ``baseline_smoothed_item_recent_prior``:
   Bounded L2 logistic regression over fit-standardized smoothed item rate
   (fit-only lookup, global-rate fallback for unseen items) and recent learner
   prior rate (strictly prior event batches).
2. ``baseline_rasch_item_difficulty_prior``:
   Bounded L2 Rasch-like logistic model with fit-only item difficulty parameters
   (unseen-item fallback = 0.0) and fit-standardized learner prior log-odds
   (no learner identity feature, no user ID embedding).
3. ``candidate_pfa_additive``:
   Distinct PFA-like additive bounded L2 logistic model using strictly prior
   event-batch counts (log prior successes/fails per user, item, and lab;
   log prior same-lab count), learner prior rate, and current item difficulty
   frozen from the fit-only Rasch model.

All predictions for a learner's ``event_index`` batch are produced before ANY
outcome in that batch updates learner history. Each learner's first event batch
is excluded from scored rows while still updating subsequent history.

Exact Command Examples
----------------------
1. Run built-in synthetic self-tests (tie handling, ROC AUC, leakage prevention,
   CSV validation, split overlap, and overwrite refusal):

    python progfeed_m2_experiment.py --self-test

2. Fit models on FIT and select on DEV (writes immutable ``fit_receipt.json``,
   refuses overwrite and refuses audit/held-out files):

    python progfeed_m2_experiment.py fit \\
        --fit data/fit.csv \\
        --dev data/dev.csv \\
        --out-dir artifacts/m2_fit

3. Sealed one-shot audit on held-out TEST using frozen receipt only (verifies
   receipt integrity, FIT/DEV SHA-256 hashes, disjoint learner sets, refuses
   report overwrite, no refitting or tuning):

    python progfeed_m2_experiment.py audit \\
        --receipt artifacts/m2_fit/fit_receipt.json \\
        --fit data/fit.csv \\
        --dev data/dev.csv \\
        --test data/test.csv \\
        --report artifacts/m2_audit/audit_report.json
"""

from __future__ import annotations

import argparse
from collections import deque
import csv
from dataclasses import dataclass
import hashlib
import json
import math
from pathlib import Path
import random
import re
import sys
import tempfile
from typing import Any, Sequence


SCHEMA_VERSION = "progfeed-m2-v1"
EXPECTED_COLUMNS = ("learner_id", "item_id", "lab_id", "event_index", "correct")

MIN_LEARNERS_PER_SPLIT = 20
MIN_ROWS_PER_SPLIT = 200

FIXED_SEED = 20261226
ITEM_SMOOTHING_ALPHA = 10.0
LEARNER_PRIOR_ALPHA = 5.0
RECENT_BATCH_WINDOW = 5

DENSE_L2_LAMBDA = 1.0
RASCH_PRIOR_L2_LAMBDA = 1.0
RASCH_ITEM_L2_LAMBDA = 2.0
WEIGHT_BOUND = 10.0
MAX_GRAD_ITERS = 400
GRAD_TOL = 1e-7
PROB_CLIP_EPS = 1e-15

MIN_DEV_AUC_GAIN = 0.01
MAX_DEV_BRIER_REGRESSION = 0.002

MODEL_BASELINE_SMOOTHED = "baseline_smoothed_item_recent_prior"
MODEL_BASELINE_RASCH = "baseline_rasch_item_difficulty_prior"
MODEL_CANDIDATE_PFA = "candidate_pfa_additive"
BASELINE_MODELS = (MODEL_BASELINE_SMOOTHED, MODEL_BASELINE_RASCH)
ALL_MODELS = (MODEL_BASELINE_SMOOTHED, MODEL_BASELINE_RASCH, MODEL_CANDIDATE_PFA)

SMOOTHED_FEATURES = (
    "smoothed_item_rate",
    "recent_learner_prior_rate",
)
RASCH_PRIOR_FEATURES = ("learner_prior_logit",)
PFA_FEATURES = (
    "frozen_item_difficulty",
    "learner_prior_rate",
    "log_user_prior_succ",
    "log_user_prior_fail",
    "log_item_prior_succ",
    "log_item_prior_fail",
    "log_lab_prior_succ",
    "log_lab_prior_fail",
    "log_same_lab_prior_count",
)

PROVENANCE: dict[str, str] = {
    "experiment": "M2 source-only genuine external programming assessment experiment",
    "dataset_source": (
        "ProgFeed GitHub (UMass, research-consented deidentified adult learners only)"
    ),
    "license": "CC BY 4.0",
    "pinned_source_commit": "e020c7c013187dba7b4130991eadc539d115526a",
    "data_policy": (
        "Projected per-test statuses and nonnegative learner event_index only; "
        "no learner code, free text, surveys, absolute timestamps, or PII."
    ),
    "scope_notice": (
        "item_id and lab_id are proxy tasks, not validated knowledge components. "
        "Research evaluation only: no mastery claim, no target metric claim, "
        "and no production model export."
    ),
}


class ValidationError(ValueError):
    """Raised on any schema, integrity, leakage, threshold, or path violation."""


@dataclass(frozen=True)
class EventRow:
    learner_id: str
    item_id: str
    lab_id: str
    event_index: int
    correct: int


@dataclass(frozen=True)
class ValidatedSplit:
    total_rows: int
    learners: frozenset[str]
    items: frozenset[str]
    labs: frozenset[str]
    learner_batches: tuple[tuple[tuple[EventRow, ...], ...], ...]


@dataclass(frozen=True)
class SequentialExample:
    item_key: str
    is_unseen_item: bool
    y: int
    smoothed_item_rate: float
    recent_learner_prior_rate: float
    learner_prior_rate: float
    learner_prior_logit: float
    log_user_prior_succ: float
    log_user_prior_fail: float
    log_item_prior_succ: float
    log_item_prior_fail: float
    log_lab_prior_succ: float
    log_lab_prior_fail: float
    log_same_lab_prior_count: float


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        while True:
            chunk = fh.read(65536)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def canonical_json_sha256(obj: Any) -> str:
    encoded = json.dumps(
        obj,
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def hash_item_key(item_id: str) -> str:
    return hashlib.sha256(f"progfeed-item-v1:{item_id}".encode("utf-8")).hexdigest()


def safe_sigmoid(z: float) -> float:
    if z >= 0.0:
        ez = math.exp(-z)
        return 1.0 / (1.0 + ez)
    ez = math.exp(z)
    return ez / (1.0 + ez)


def safe_softplus(z: float) -> float:
    if z > 0.0:
        return z + math.log1p(math.exp(-z))
    return math.log1p(math.exp(z))


def safe_logit(p: float) -> float:
    clipped = min(max(p, 1e-6), 1.0 - 1e-6)
    return math.log(clipped / (1.0 - clipped))


def clip_bound(val: float, bound: float = WEIGHT_BOUND) -> float:
    if val > bound:
        return bound
    if val < -bound:
        return -bound
    return val


def ensure_existing_file(path: Path, label: str) -> Path:
    if not path.exists() or not path.is_file():
        raise ValidationError(f"{label} does not exist or is not a regular file: {path}")
    return path.resolve()


def guard_no_audit_input_in_fit(path: Path, role: str) -> None:
    stem_lower = path.stem.lower()
    tokens = [tok for tok in re.split(r"[^a-z0-9]+", stem_lower) if tok]
    token_set = set(tokens)
    forbidden_tokens = {"audit", "heldout", "holdout", "sealed"}
    if (
        (token_set & forbidden_tokens)
        or {"held", "out"}.issubset(token_set)
        or stem_lower in {"test", "eval"}
        or (
            tokens
            and (tokens[0] == "test" or tokens[-1] == "test")
            and "fit" not in token_set
            and "dev" not in token_set
        )
    ):
        raise ValidationError(
            f"Refusing potential audit/held-out file for --{role}: {path.name!r}"
        )


def write_json_exclusive(path: Path, data: dict[str, Any]) -> None:
    if path.exists() or path.is_symlink():
        raise ValidationError(f"Refusing to overwrite existing output: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, indent=2, sort_keys=True, allow_nan=False) + "\n"
    try:
        with path.open("x", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
    except FileExistsError as exc:
        raise ValidationError(f"Refusing to overwrite existing output: {path}") from exc


def load_and_validate_split(
    path: Path,
    split_name: str,
    *,
    min_learners: int = MIN_LEARNERS_PER_SPLIT,
    min_rows: int = MIN_ROWS_PER_SPLIT,
) -> ValidatedSplit:
    ensure_existing_file(path, f"{split_name} CSV")

    rows_by_learner: dict[str, list[EventRow]] = {}
    last_event_index: dict[str, int] = {}
    seen_event_items: set[tuple[str, int, str]] = set()
    items: set[str] = set()
    labs: set[str] = set()
    classes: set[int] = set()
    total_rows = 0

    with path.open("r", encoding="utf-8", newline="") as fh:
        reader = csv.reader(fh)
        header = next(reader, None)
        if header is None:
            raise ValidationError(f"{split_name} CSV is empty.")
        if tuple(header) != EXPECTED_COLUMNS:
            raise ValidationError(
                f"{split_name} CSV header mismatch: expected {list(EXPECTED_COLUMNS)}, "
                f"got {header}"
            )

        for line_no, raw in enumerate(reader, start=2):
            if len(raw) != 5:
                raise ValidationError(
                    f"{split_name} CSV line {line_no}: expected 5 columns, got {len(raw)}"
                )
            learner_id, item_id, lab_id, raw_event_idx, raw_correct = raw
            for col_name, col_val in (
                ("learner_id", learner_id),
                ("item_id", item_id),
                ("lab_id", lab_id),
            ):
                if not col_val or col_val.strip() != col_val:
                    raise ValidationError(
                        f"{split_name} CSV line {line_no}: invalid {col_name} value"
                    )

            if not (raw_event_idx.isascii() and raw_event_idx.isdigit()):
                raise ValidationError(
                    f"{split_name} CSV line {line_no}: event_index must be a "
                    f"nonnegative integer, got {raw_event_idx!r}"
                )
            event_index = int(raw_event_idx)

            if raw_correct not in ("0", "1"):
                raise ValidationError(
                    f"{split_name} CSV line {line_no}: correct must be 0 or 1, "
                    f"got {raw_correct!r}"
                )
            correct = int(raw_correct)

            prev_idx = last_event_index.get(learner_id)
            if prev_idx is not None and event_index < prev_idx:
                raise ValidationError(
                    f"{split_name} CSV line {line_no}: non-monotonic event_index "
                    f"({event_index} < {prev_idx}) for learner"
                )
            last_event_index[learner_id] = event_index

            dup_key = (learner_id, event_index, item_id)
            if dup_key in seen_event_items:
                raise ValidationError(
                    f"{split_name} CSV line {line_no}: duplicate (learner_id, "
                    f"event_index, item_id) entry"
                )
            seen_event_items.add(dup_key)

            row = EventRow(
                learner_id=learner_id,
                item_id=item_id,
                lab_id=lab_id,
                event_index=event_index,
                correct=correct,
            )
            rows_by_learner.setdefault(learner_id, []).append(row)
            items.add(item_id)
            labs.add(lab_id)
            classes.add(correct)
            total_rows += 1

    if total_rows < min_rows:
        raise ValidationError(
            f"{split_name} split has insufficient rows: {total_rows} < {min_rows}"
        )
    if len(rows_by_learner) < min_learners:
        raise ValidationError(
            f"{split_name} split has insufficient learners: "
            f"{len(rows_by_learner)} < {min_learners}"
        )
    if classes != {0, 1}:
        raise ValidationError(
            f"{split_name} split must contain both classes {{0, 1}}, got {sorted(classes)}"
        )

    # Group each learner's rows into ordered contiguous event_index batches.
    # Sort learners by opaque ID and tied items within a batch by item_id so
    # floating-point summation is deterministic and tie-order invariant.
    learner_batches_list: list[tuple[tuple[EventRow, ...], ...]] = []
    for learner_id in sorted(rows_by_learner.keys()):
        learner_rows = rows_by_learner[learner_id]
        batches: list[tuple[EventRow, ...]] = []
        current_idx = learner_rows[0].event_index
        current_group: list[EventRow] = []
        for row in learner_rows:
            if row.event_index != current_idx:
                current_group.sort(key=lambda r: r.item_id)
                batches.append(tuple(current_group))
                current_idx = row.event_index
                current_group = [row]
            else:
                current_group.append(row)
        current_group.sort(key=lambda r: r.item_id)
        batches.append(tuple(current_group))
        learner_batches_list.append(tuple(batches))

    return ValidatedSplit(
        total_rows=total_rows,
        learners=frozenset(rows_by_learner.keys()),
        items=frozenset(items),
        labs=frozenset(labs),
        learner_batches=tuple(learner_batches_list),
    )


def verify_disjoint_learners(
    split_a: ValidatedSplit,
    name_a: str,
    split_b: ValidatedSplit,
    name_b: str,
) -> None:
    overlap = split_a.learners & split_b.learners
    if overlap:
        raise ValidationError(
            f"Learner overlap detected between {name_a} and {name_b}: "
            f"{len(overlap)} shared learner(s)"
        )


def compute_fit_item_priors(
    fit_split: ValidatedSplit,
) -> tuple[float, dict[str, float]]:
    total_succ = 0
    total_n = 0
    item_succ: dict[str, int] = {}
    item_n: dict[str, int] = {}

    for batches in fit_split.learner_batches:
        for batch in batches:
            for row in batch:
                total_n += 1
                total_succ += row.correct
                ikey = hash_item_key(row.item_id)
                item_n[ikey] = item_n.get(ikey, 0) + 1
                item_succ[ikey] = item_succ.get(ikey, 0) + row.correct

    if total_n == 0:
        raise ValidationError("FIT split contains no rows.")
    global_rate = total_succ / total_n
    smoothed_rates: dict[str, float] = {}
    for ikey in sorted(item_n.keys()):
        n_i = item_n[ikey]
        s_i = item_succ[ikey]
        smoothed_rates[ikey] = (
            s_i + ITEM_SMOOTHING_ALPHA * global_rate
        ) / (n_i + ITEM_SMOOTHING_ALPHA)
    return global_rate, smoothed_rates


def extract_sequential_examples(
    split: ValidatedSplit,
    split_name: str,
    fit_global_rate: float,
    fit_item_smoothed_rates: dict[str, float],
) -> tuple[list[SequentialExample], dict[str, Any]]:
    """Build strictly leak-free sequential rows, excluding each learner's first event.

    For every learner, each event_index batch is processed in two strict phases:
      1. Emit features for all rows in the batch (only when batch_idx >= 1) using
         ONLY fit-frozen lookups and learner history from strictly earlier batches.
      2. Update learner history with ALL outcomes in the batch after Phase 1.
    """
    examples: list[SequentialExample] = []
    eligible_learners = 0
    unseen_item_rows = 0
    eligible_pos = 0
    eligible_neg = 0

    for batches in split.learner_batches:
        user_succ = 0
        user_fail = 0
        recent_batches: deque[tuple[int, int]] = deque(maxlen=RECENT_BATCH_WINDOW)
        item_succ: dict[str, int] = {}
        item_fail: dict[str, int] = {}
        lab_succ: dict[str, int] = {}
        lab_fail: dict[str, int] = {}
        learner_had_scored = False

        for batch_idx, batch in enumerate(batches):
            # Phase 1: strictly pre-outcome feature computation (skip first event batch).
            if batch_idx >= 1:
                learner_had_scored = True
                user_total = user_succ + user_fail
                learner_prior_rate = (
                    user_succ + LEARNER_PRIOR_ALPHA * fit_global_rate
                ) / (user_total + LEARNER_PRIOR_ALPHA)
                learner_prior_logit = safe_logit(learner_prior_rate)

                rec_succ = sum(s for s, _ in recent_batches)
                rec_total = sum(n for _, n in recent_batches)
                recent_learner_prior_rate = (
                    rec_succ + LEARNER_PRIOR_ALPHA * fit_global_rate
                ) / (rec_total + LEARNER_PRIOR_ALPHA)

                log_user_succ = math.log1p(user_succ)
                log_user_fail = math.log1p(user_fail)

                for row in batch:
                    ikey = hash_item_key(row.item_id)
                    smoothed_rate = fit_item_smoothed_rates.get(ikey)
                    is_unseen = smoothed_rate is None
                    if is_unseen:
                        smoothed_rate = fit_global_rate
                        unseen_item_rows += 1

                    i_s = item_succ.get(row.item_id, 0)
                    i_f = item_fail.get(row.item_id, 0)
                    l_s = lab_succ.get(row.lab_id, 0)
                    l_f = lab_fail.get(row.lab_id, 0)

                    if row.correct == 1:
                        eligible_pos += 1
                    else:
                        eligible_neg += 1

                    examples.append(
                        SequentialExample(
                            item_key=ikey,
                            is_unseen_item=is_unseen,
                            y=row.correct,
                            smoothed_item_rate=smoothed_rate,
                            recent_learner_prior_rate=recent_learner_prior_rate,
                            learner_prior_rate=learner_prior_rate,
                            learner_prior_logit=learner_prior_logit,
                            log_user_prior_succ=log_user_succ,
                            log_user_prior_fail=log_user_fail,
                            log_item_prior_succ=math.log1p(i_s),
                            log_item_prior_fail=math.log1p(i_f),
                            log_lab_prior_succ=math.log1p(l_s),
                            log_lab_prior_fail=math.log1p(l_f),
                            log_same_lab_prior_count=math.log1p(l_s + l_f),
                        )
                    )

            # Phase 2: update learner history with all outcomes of this event_index batch.
            batch_succ = 0
            for row in batch:
                if row.correct == 1:
                    user_succ += 1
                    batch_succ += 1
                    item_succ[row.item_id] = item_succ.get(row.item_id, 0) + 1
                    lab_succ[row.lab_id] = lab_succ.get(row.lab_id, 0) + 1
                else:
                    user_fail += 1
                    item_fail[row.item_id] = item_fail.get(row.item_id, 0) + 1
                    lab_fail[row.lab_id] = lab_fail.get(row.lab_id, 0) + 1
            recent_batches.append((batch_succ, len(batch)))

        if learner_had_scored:
            eligible_learners += 1

    eligible_rows = len(examples)
    if eligible_rows == 0:
        raise ValidationError(
            f"{split_name} split has zero eligible rows after excluding first events."
        )
    if eligible_pos == 0 or eligible_neg == 0:
        raise ValidationError(
            f"{split_name} eligible rows must contain both classes {{0, 1}} "
            f"(pos={eligible_pos}, neg={eligible_neg})."
        )

    summary: dict[str, Any] = {
        "total_rows": split.total_rows,
        "unique_learners": len(split.learners),
        "unique_items": len(split.items),
        "unique_labs": len(split.labs),
        "eligible_rows": eligible_rows,
        "excluded_first_event_rows": split.total_rows - eligible_rows,
        "eligible_learners": eligible_learners,
        "row_coverage": eligible_rows / split.total_rows,
        "learner_coverage": eligible_learners / len(split.learners),
        "eligible_positive_rate": eligible_pos / eligible_rows,
        "unseen_item_rows": unseen_item_rows,
        "unseen_item_share": unseen_item_rows / eligible_rows,
    }
    return examples, summary


def fit_standardizer(
    matrix: Sequence[Sequence[float]],
    feature_names: Sequence[str],
) -> dict[str, Any]:
    n = len(matrix)
    d = len(feature_names)
    if n == 0 or d == 0:
        raise ValidationError("Cannot fit standardizer on empty feature matrix.")
    means = [0.0] * d
    for row in matrix:
        for j in range(d):
            means[j] += row[j]
    means = [m / n for m in means]

    variances = [0.0] * d
    for row in matrix:
        for j in range(d):
            diff = row[j] - means[j]
            variances[j] += diff * diff
    stds = [math.sqrt(v / n) for v in variances]
    stds = [s if s >= 1e-12 else 1.0 for s in stds]
    return {
        "feature_names": list(feature_names),
        "means": means,
        "stds": stds,
    }


def apply_standardizer(
    matrix: Sequence[Sequence[float]],
    standardizer: dict[str, Any],
) -> list[list[float]]:
    means: list[float] = standardizer["means"]
    stds: list[float] = standardizer["stds"]
    d = len(means)
    return [[(row[j] - means[j]) / stds[j] for j in range(d)] for row in matrix]


def fit_dense_logistic_l2(
    z_matrix: Sequence[Sequence[float]],
    y_values: Sequence[int],
    *,
    l2_lambda: float = DENSE_L2_LAMBDA,
    weight_bound: float = WEIGHT_BOUND,
    max_iters: int = MAX_GRAD_ITERS,
    grad_tol: float = GRAD_TOL,
) -> dict[str, Any]:
    """Deterministic projected batch gradient L2 logistic regression."""
    n = len(z_matrix)
    if n == 0:
        raise ValidationError("Cannot fit logistic regression on zero rows.")
    d = len(z_matrix[0])

    bias = 0.0
    weights = [0.0] * d
    inv_n = 1.0 / n
    reg_scale = l2_lambda * inv_n

    def objective(b: float, w: Sequence[float]) -> float:
        total = 0.0
        for k in range(n):
            row = z_matrix[k]
            eta = b
            for j in range(d):
                eta += w[j] * row[j]
            total += safe_softplus(eta) - y_values[k] * eta
        reg = 0.5 * reg_scale * sum(val * val for val in w)
        return total * inv_n + reg

    loss = objective(bias, weights)
    step = 1.0
    converged = False
    iters_done = 0

    for it in range(1, max_iters + 1):
        iters_done = it
        g_bias = 0.0
        g_weights = [0.0] * d

        for k in range(n):
            row = z_matrix[k]
            eta = bias
            for j in range(d):
                eta += weights[j] * row[j]
            diff = safe_sigmoid(eta) - y_values[k]
            g_bias += diff
            for j in range(d):
                g_weights[j] += diff * row[j]

        g_bias *= inv_n
        for j in range(d):
            g_weights[j] = g_weights[j] * inv_n + reg_scale * weights[j]

        # Projected gradient infinity norm on [-weight_bound, weight_bound].
        pg_max = 0.0
        if not ((bias >= weight_bound and g_bias < 0.0) or (bias <= -weight_bound and g_bias > 0.0)):
            pg_max = max(pg_max, abs(g_bias))
        for j in range(d):
            wj = weights[j]
            gj = g_weights[j]
            if not ((wj >= weight_bound and gj < 0.0) or (wj <= -weight_bound and gj > 0.0)):
                pg_max = max(pg_max, abs(gj))

        if pg_max <= grad_tol:
            converged = True
            break

        accepted = False
        cur_step = step
        for _ in range(40):
            cand_bias = clip_bound(bias - cur_step * g_bias, weight_bound)
            cand_weights = [
                clip_bound(weights[j] - cur_step * g_weights[j], weight_bound)
                for j in range(d)
            ]
            progress = g_bias * (bias - cand_bias)
            for j in range(d):
                progress += g_weights[j] * (weights[j] - cand_weights[j])
            if progress <= 0.0:
                break
            cand_loss = objective(cand_bias, cand_weights)
            if cand_loss <= loss - 1e-4 * progress:
                bias = cand_bias
                weights = cand_weights
                loss = cand_loss
                step = min(4.0, cur_step * 1.25)
                accepted = True
                break
            cur_step *= 0.5

        if not accepted:
            converged = True
            break

    return {
        "bias": bias,
        "weights": weights,
        "iterations": iters_done,
        "converged": converged,
        "final_objective": loss,
    }


def predict_dense_logistic(
    z_matrix: Sequence[Sequence[float]],
    bias: float,
    weights: Sequence[float],
) -> list[float]:
    d = len(weights)
    probs: list[float] = []
    for row in z_matrix:
        eta = bias
        for j in range(d):
            eta += weights[j] * row[j]
        probs.append(safe_sigmoid(eta))
    return probs


def fit_rasch_logistic_l2(
    z_prior: Sequence[float],
    item_keys: Sequence[str],
    y_values: Sequence[int],
    all_fit_item_keys: Sequence[str],
    *,
    prior_l2_lambda: float = RASCH_PRIOR_L2_LAMBDA,
    item_l2_lambda: float = RASCH_ITEM_L2_LAMBDA,
    weight_bound: float = WEIGHT_BOUND,
    max_iters: int = MAX_GRAD_ITERS,
    grad_tol: float = GRAD_TOL,
) -> tuple[dict[str, Any], dict[str, float]]:
    """Deterministic diagonally-preconditioned projected batch GD Rasch model.

    Model: logit(P(y=1)) = bias + w_prior * z_prior - item_difficulty[item_key]
    Unseen items fall back to item_difficulty = 0.0.
    """
    n = len(y_values)
    if n == 0:
        raise ValidationError("Cannot fit Rasch model on zero rows.")

    active_keys = sorted(set(item_keys))
    key_to_idx = {ikey: idx for idx, ikey in enumerate(active_keys)}
    m = len(active_keys)
    item_indices = [key_to_idx[ikey] for ikey in item_keys]

    item_counts = [0] * m
    sum_z_sq = 0.0
    for k in range(n):
        item_counts[item_indices[k]] += 1
        sum_z_sq += z_prior[k] * z_prior[k]

    h_bias = 0.25 * n
    h_prior = 0.25 * sum_z_sq + prior_l2_lambda
    h_items = [0.25 * cnt + item_l2_lambda for cnt in item_counts]

    bias = 0.0
    w_prior = 0.0
    difficulties = [0.0] * m

    def objective(b0: float, wp: float, diff_vec: Sequence[float]) -> float:
        total = 0.0
        for k in range(n):
            eta = b0 + wp * z_prior[k] - diff_vec[item_indices[k]]
            total += safe_softplus(eta) - y_values[k] * eta
        reg = 0.5 * prior_l2_lambda * wp * wp + 0.5 * item_l2_lambda * sum(
            d_val * d_val for d_val in diff_vec
        )
        return total + reg

    loss = objective(bias, w_prior, difficulties)
    alpha = 1.0
    converged = False
    iters_done = 0

    for it in range(1, max_iters + 1):
        iters_done = it
        g_bias = 0.0
        g_prior = prior_l2_lambda * w_prior
        g_items = [item_l2_lambda * difficulties[idx] for idx in range(m)]

        for k in range(n):
            idx = item_indices[k]
            eta = bias + w_prior * z_prior[k] - difficulties[idx]
            err = safe_sigmoid(eta) - y_values[k]
            g_bias += err
            g_prior += err * z_prior[k]
            g_items[idx] -= err

        d_bias = g_bias / h_bias
        d_prior = g_prior / h_prior
        d_items = [g_items[idx] / h_items[idx] for idx in range(m)]

        max_step = 0.0
        if not ((bias >= weight_bound and d_bias < 0.0) or (bias <= -weight_bound and d_bias > 0.0)):
            max_step = max(max_step, abs(d_bias))
        if not (
            (w_prior >= weight_bound and d_prior < 0.0)
            or (w_prior <= -weight_bound and d_prior > 0.0)
        ):
            max_step = max(max_step, abs(d_prior))
        for idx in range(m):
            bi = difficulties[idx]
            di = d_items[idx]
            if not ((bi >= weight_bound and di < 0.0) or (bi <= -weight_bound and di > 0.0)):
                if abs(di) > max_step:
                    max_step = abs(di)

        if max_step <= grad_tol:
            converged = True
            break

        accepted = False
        cur_alpha = alpha
        for _ in range(40):
            cand_bias = clip_bound(bias - cur_alpha * d_bias, weight_bound)
            cand_prior = clip_bound(w_prior - cur_alpha * d_prior, weight_bound)
            cand_items = [
                clip_bound(difficulties[idx] - cur_alpha * d_items[idx], weight_bound)
                for idx in range(m)
            ]
            progress = g_bias * (bias - cand_bias) + g_prior * (w_prior - cand_prior)
            for idx in range(m):
                progress += g_items[idx] * (difficulties[idx] - cand_items[idx])
            if progress <= 0.0:
                break
            cand_loss = objective(cand_bias, cand_prior, cand_items)
            if cand_loss <= loss - 1e-4 * progress:
                bias = cand_bias
                w_prior = cand_prior
                difficulties = cand_items
                loss = cand_loss
                alpha = min(2.0, cur_alpha * 1.2)
                accepted = True
                break
            cur_alpha *= 0.5

        if not accepted:
            converged = True
            break

    item_difficulties = {ikey: 0.0 for ikey in sorted(all_fit_item_keys)}
    for idx, ikey in enumerate(active_keys):
        item_difficulties[ikey] = difficulties[idx]

    model_params: dict[str, Any] = {
        "bias": bias,
        "w_learner_prior_logit": w_prior,
        "unseen_item_difficulty": 0.0,
        "iterations": iters_done,
        "converged": converged,
        "final_objective": loss / n,
    }
    return model_params, item_difficulties


def predict_rasch_logistic(
    z_prior: Sequence[float],
    item_keys: Sequence[str],
    bias: float,
    w_prior: float,
    item_lookup: dict[str, dict[str, float]],
    unseen_item_difficulty: float = 0.0,
) -> list[float]:
    probs: list[float] = []
    for k, ikey in enumerate(item_keys):
        entry = item_lookup.get(ikey)
        difficulty = (
            unseen_item_difficulty if entry is None else entry["rasch_difficulty"]
        )
        eta = bias + w_prior * z_prior[k] - difficulty
        probs.append(safe_sigmoid(eta))
    return probs


def build_smoothed_matrix(examples: Sequence[SequentialExample]) -> list[list[float]]:
    return [
        [ex.smoothed_item_rate, ex.recent_learner_prior_rate]
        for ex in examples
    ]


def build_rasch_prior_matrix(examples: Sequence[SequentialExample]) -> list[list[float]]:
    return [[ex.learner_prior_logit] for ex in examples]


def build_pfa_matrix(
    examples: Sequence[SequentialExample],
    item_lookup: dict[str, dict[str, float]],
    unseen_item_difficulty: float = 0.0,
) -> list[list[float]]:
    rows: list[list[float]] = []
    for ex in examples:
        entry = item_lookup.get(ex.item_key)
        difficulty = (
            unseen_item_difficulty if entry is None else entry["rasch_difficulty"]
        )
        rows.append(
            [
                difficulty,
                ex.learner_prior_rate,
                ex.log_user_prior_succ,
                ex.log_user_prior_fail,
                ex.log_item_prior_succ,
                ex.log_item_prior_fail,
                ex.log_lab_prior_succ,
                ex.log_lab_prior_fail,
                ex.log_same_lab_prior_count,
            ]
        )
    return rows


def compute_roc_auc_tie_correct(
    y_true: Sequence[int],
    y_prob: Sequence[float],
) -> float:
    """Exact Mann-Whitney U ROC AUC with average-rank tie handling."""
    n = len(y_true)
    if n == 0 or n != len(y_prob):
        raise ValidationError("Invalid prediction/label vector lengths for ROC AUC.")
    n_pos = sum(1 for y in y_true if y == 1)
    n_neg = n - n_pos
    if n_pos == 0 or n_neg == 0:
        raise ValidationError("ROC AUC requires both positive and negative classes.")

    order = sorted(range(n), key=lambda idx: y_prob[idx])
    rank_sum_pos = 0.0
    i = 0
    while i < n:
        score = y_prob[order[i]]
        j = i + 1
        while j < n and y_prob[order[j]] == score:
            j += 1
        avg_rank = 0.5 * ((i + 1) + j)
        pos_in_group = 0
        for k in range(i, j):
            if y_true[order[k]] == 1:
                pos_in_group += 1
        rank_sum_pos += pos_in_group * avg_rank
        i = j

    return (rank_sum_pos - 0.5 * n_pos * (n_pos + 1)) / (n_pos * n_neg)


def compute_metrics(
    y_true: Sequence[int],
    y_prob: Sequence[float],
) -> dict[str, float]:
    n = len(y_true)
    if n == 0 or n != len(y_prob):
        raise ValidationError("Invalid prediction/label lengths for metrics.")
    auc = compute_roc_auc_tie_correct(y_true, y_prob)
    brier_sum = 0.0
    logloss_sum = 0.0
    for y, p in zip(y_true, y_prob):
        if not math.isfinite(p):
            raise ValidationError("Non-finite prediction encountered.")
        diff = p - y
        brier_sum += diff * diff
        p_clip = min(max(p, PROB_CLIP_EPS), 1.0 - PROB_CLIP_EPS)
        if y == 1:
            logloss_sum -= math.log(p_clip)
        else:
            logloss_sum -= math.log(1.0 - p_clip)
    return {
        "auc": auc,
        "brier": brier_sum / n,
        "logloss": logloss_sum / n,
    }


def evaluate_all_models_from_frozen(
    examples: Sequence[SequentialExample],
    item_lookup: dict[str, dict[str, float]],
    models_spec: dict[str, Any],
    model_names: Sequence[str] = ALL_MODELS,
) -> dict[str, dict[str, float]]:
    y_true = [ex.y for ex in examples]
    item_keys = [ex.item_key for ex in examples]
    metrics: dict[str, dict[str, float]] = {}
    if MODEL_BASELINE_SMOOTHED in model_names:
        m1 = models_spec[MODEL_BASELINE_SMOOTHED]
        z1 = apply_standardizer(build_smoothed_matrix(examples), m1["standardizer"])
        metrics[MODEL_BASELINE_SMOOTHED] = compute_metrics(
            y_true, predict_dense_logistic(z1, m1["bias"], m1["weights"]))
    m2 = models_spec[MODEL_BASELINE_RASCH]
    if MODEL_BASELINE_RASCH in model_names:
        z2 = [row[0] for row in apply_standardizer(build_rasch_prior_matrix(examples), m2["standardizer"])]
        metrics[MODEL_BASELINE_RASCH] = compute_metrics(y_true, predict_rasch_logistic(
            z2, item_keys, m2["bias"], m2["w_learner_prior_logit"], item_lookup, m2["unseen_item_difficulty"]))
    if MODEL_CANDIDATE_PFA in model_names:
        m3 = models_spec[MODEL_CANDIDATE_PFA]
        z3 = apply_standardizer(build_pfa_matrix(examples, item_lookup, m2["unseen_item_difficulty"]), m3["standardizer"])
        metrics[MODEL_CANDIDATE_PFA] = compute_metrics(
            y_true, predict_dense_logistic(z3, m3["bias"], m3["weights"]))
    if set(metrics) != set(model_names):
        raise ValidationError("Unknown frozen model selection")
    return metrics


def validate_eligible_counts(summary: dict[str, Any], label: str, min_learners: int, min_rows: int) -> None:
    if summary["eligible_learners"] < min_learners or summary["eligible_rows"] < min_rows:
        raise ValidationError(f"{label} has insufficient eligible learners or scored rows after first-event exclusion")

def select_model_on_dev(
    dev_metrics: dict[str, dict[str, float]],
) -> dict[str, Any]:
    strongest_baseline = min(
        BASELINE_MODELS,
        key=lambda name: (
            -dev_metrics[name]["auc"],
            dev_metrics[name]["brier"],
            dev_metrics[name]["logloss"],
            name,
        ),
    )
    base_m = dev_metrics[strongest_baseline]
    cand_m = dev_metrics[MODEL_CANDIDATE_PFA]

    auc_gain = cand_m["auc"] - base_m["auc"]
    brier_delta = cand_m["brier"] - base_m["brier"]
    meets_auc = auc_gain >= MIN_DEV_AUC_GAIN
    meets_brier = brier_delta <= MAX_DEV_BRIER_REGRESSION
    candidate_selected = meets_auc and meets_brier
    selected_model = (
        MODEL_CANDIDATE_PFA if candidate_selected else strongest_baseline
    )

    return {
        "strongest_baseline": strongest_baseline,
        "selected_model": selected_model,
        "candidate_selected": candidate_selected,
        "auc_gain_vs_strongest_baseline": auc_gain,
        "brier_delta_vs_strongest_baseline": brier_delta,
        "meets_auc_threshold": meets_auc,
        "meets_brier_threshold": meets_brier,
        "min_dev_auc_gain": MIN_DEV_AUC_GAIN,
        "max_dev_brier_regression": MAX_DEV_BRIER_REGRESSION,
    }


def build_recipe_dict() -> dict[str, Any]:
    return {
        "fixed_seed": FIXED_SEED,
        "min_learners_per_split": MIN_LEARNERS_PER_SPLIT,
        "min_rows_per_split": MIN_ROWS_PER_SPLIT,
        "first_event_policy": "exclude_from_scored_rows_update_history",
        "tie_policy": "predict_entire_event_index_batch_before_any_update",
        "item_smoothing_alpha": ITEM_SMOOTHING_ALPHA,
        "learner_prior_alpha": LEARNER_PRIOR_ALPHA,
        "recent_batch_window": RECENT_BATCH_WINDOW,
        "dense_l2_lambda": DENSE_L2_LAMBDA,
        "rasch_prior_l2_lambda": RASCH_PRIOR_L2_LAMBDA,
        "rasch_item_l2_lambda": RASCH_ITEM_L2_LAMBDA,
        "weight_bound": WEIGHT_BOUND,
        "max_grad_iters": MAX_GRAD_ITERS,
        "grad_tol": GRAD_TOL,
        "selection_rule": {
            "min_dev_auc_gain": MIN_DEV_AUC_GAIN,
            "max_dev_brier_regression": MAX_DEV_BRIER_REGRESSION,
        },
        "models": list(ALL_MODELS),
    }


def fit_pipeline(
    fit_path: Path,
    dev_path: Path,
    out_dir: Path,
    *,
    min_learners: int = MIN_LEARNERS_PER_SPLIT,
    min_rows: int = MIN_ROWS_PER_SPLIT,
) -> Path:
    guard_no_audit_input_in_fit(fit_path, "fit")
    guard_no_audit_input_in_fit(dev_path, "dev")

    resolved_fit = ensure_existing_file(fit_path, "FIT")
    resolved_dev = ensure_existing_file(dev_path, "DEV")
    if resolved_fit == resolved_dev:
        raise ValidationError("FIT and DEV paths must be distinct files.")

    if out_dir.exists() and not out_dir.is_dir():
        raise ValidationError(f"--out-dir exists and is not a directory: {out_dir}")
    receipt_path = out_dir / "fit_receipt.json"
    if receipt_path.exists() or receipt_path.is_symlink():
        raise ValidationError(
            f"Refusing to overwrite existing receipt: {receipt_path}"
        )

    fit_hash = file_sha256(resolved_fit)
    dev_hash = file_sha256(resolved_dev)

    fit_split = load_and_validate_split(
        resolved_fit, "FIT", min_learners=min_learners, min_rows=min_rows
    )
    dev_split = load_and_validate_split(
        resolved_dev, "DEV", min_learners=min_learners, min_rows=min_rows
    )
    verify_disjoint_learners(fit_split, "FIT", dev_split, "DEV")

    fit_global_rate, fit_item_smoothed_rates = compute_fit_item_priors(fit_split)
    fit_examples, fit_summary = extract_sequential_examples(
        fit_split, "FIT", fit_global_rate, fit_item_smoothed_rates
    )
    dev_examples, dev_summary = extract_sequential_examples(
        dev_split, "DEV", fit_global_rate, fit_item_smoothed_rates
    )

    validate_eligible_counts(fit_summary, "FIT", min_learners, min_rows)
    validate_eligible_counts(dev_summary, "DEV", min_learners, min_rows)
    y_fit = [ex.y for ex in fit_examples]
    fit_item_keys = [ex.item_key for ex in fit_examples]

    # Fit Model 1: smoothed item rate + recent learner prior rate
    x1_fit = build_smoothed_matrix(fit_examples)
    std1 = fit_standardizer(x1_fit, SMOOTHED_FEATURES)
    z1_fit = apply_standardizer(x1_fit, std1)
    m1_fit = fit_dense_logistic_l2(z1_fit, y_fit)
    m1_spec = {
        "standardizer": std1,
        "bias": m1_fit["bias"],
        "weights": m1_fit["weights"],
        "iterations": m1_fit["iterations"],
        "converged": m1_fit["converged"],
        "final_objective": m1_fit["final_objective"],
    }

    # Fit Model 2: Rasch-like item difficulty + learner prior
    x2_fit = build_rasch_prior_matrix(fit_examples)
    std2 = fit_standardizer(x2_fit, RASCH_PRIOR_FEATURES)
    z2_fit = [row[0] for row in apply_standardizer(x2_fit, std2)]
    m2_fit, rasch_difficulties = fit_rasch_logistic_l2(
        z2_fit,
        fit_item_keys,
        y_fit,
        sorted(fit_item_smoothed_rates.keys()),
    )
    m2_spec = {
        "standardizer": std2,
        "bias": m2_fit["bias"],
        "w_learner_prior_logit": m2_fit["w_learner_prior_logit"],
        "unseen_item_difficulty": m2_fit["unseen_item_difficulty"],
        "iterations": m2_fit["iterations"],
        "converged": m2_fit["converged"],
        "final_objective": m2_fit["final_objective"],
    }

    item_lookup: dict[str, dict[str, float]] = {
        ikey: {
            "smoothed_rate": fit_item_smoothed_rates[ikey],
            "rasch_difficulty": rasch_difficulties[ikey],
        }
        for ikey in sorted(fit_item_smoothed_rates.keys())
    }

    # Fit Model 3: PFA-like additive candidate using frozen Rasch item difficulty
    x3_fit = build_pfa_matrix(
        fit_examples, item_lookup, m2_spec["unseen_item_difficulty"]
    )
    std3 = fit_standardizer(x3_fit, PFA_FEATURES)
    z3_fit = apply_standardizer(x3_fit, std3)
    m3_fit = fit_dense_logistic_l2(z3_fit, y_fit)
    m3_spec = {
        "standardizer": std3,
        "bias": m3_fit["bias"],
        "weights": m3_fit["weights"],
        "iterations": m3_fit["iterations"],
        "converged": m3_fit["converged"],
        "final_objective": m3_fit["final_objective"],
    }

    models_spec = {
        MODEL_BASELINE_SMOOTHED: m1_spec,
        MODEL_BASELINE_RASCH: m2_spec,
        MODEL_CANDIDATE_PFA: m3_spec,
    }

    fit_metrics = evaluate_all_models_from_frozen(
        fit_examples, item_lookup, models_spec
    )
    dev_metrics = evaluate_all_models_from_frozen(
        dev_examples, item_lookup, models_spec
    )
    selection = select_model_on_dev(dev_metrics)

    payload: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "provenance": PROVENANCE,
        "recipe": build_recipe_dict(),
        "inputs": {
            "fit_sha256": fit_hash,
            "dev_sha256": dev_hash,
            "fit_split_summary": fit_summary,
            "dev_split_summary": dev_summary,
        },
        "fit_global_rate": fit_global_rate,
        "item_lookup_hash_scheme": "sha256('progfeed-item-v1:' + item_id)",
        "item_lookup": item_lookup,
        "models": models_spec,
        "fit_metrics_by_model": fit_metrics,
        "dev_evaluation": {
            "split_summary": dev_summary,
            "metrics_by_model": dev_metrics,
            "selection": selection,
        },
    }

    receipt = {
        "receipt_payload_sha256": canonical_json_sha256(payload),
        "payload": payload,
    }
    write_json_exclusive(receipt_path, receipt)
    return receipt_path


def load_and_verify_receipt(receipt_path: Path) -> tuple[dict[str, Any], str, str]:
    resolved_receipt = ensure_existing_file(receipt_path, "receipt")
    receipt_file_hash = file_sha256(resolved_receipt)
    try:
        raw = json.loads(resolved_receipt.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ValidationError(f"Invalid JSON in receipt: {exc}") from exc

    if not isinstance(raw, dict) or set(raw.keys()) != {
        "receipt_payload_sha256",
        "payload",
    }:
        raise ValidationError("Receipt JSON has unexpected top-level structure.")

    claimed_hash = raw["receipt_payload_sha256"]
    payload = raw["payload"]
    if not isinstance(claimed_hash, str) or not isinstance(payload, dict):
        raise ValidationError("Receipt payload or hash has invalid type.")

    actual_hash = canonical_json_sha256(payload)
    if actual_hash != claimed_hash:
        raise ValidationError(
            "Receipt integrity check failed: payload hash does not match."
        )
    if payload.get("recipe") != build_recipe_dict():
        raise ValidationError("Frozen recipe mismatch")
    if payload.get("schema_version") != SCHEMA_VERSION:
        raise ValidationError(
            f"Unsupported receipt schema_version: {payload.get('schema_version')!r}"
        )
    return payload, receipt_file_hash, actual_hash


def audit_pipeline(
    receipt_path: Path,
    fit_path: Path,
    dev_path: Path,
    test_path: Path,
    report_path: Path,
    *,
    min_learners: int = MIN_LEARNERS_PER_SPLIT,
    min_rows: int = MIN_ROWS_PER_SPLIT,
) -> Path:
    resolved_receipt = ensure_existing_file(receipt_path, "receipt")
    resolved_fit = ensure_existing_file(fit_path, "FIT")
    resolved_dev = ensure_existing_file(dev_path, "DEV")
    resolved_test = ensure_existing_file(test_path, "TEST")
    resolved_report = report_path.resolve()

    if resolved_fit == resolved_dev:
        raise ValidationError("FIT and DEV paths must be distinct files.")
    if resolved_test in (resolved_fit, resolved_dev, resolved_receipt):
        raise ValidationError(
            "TEST path must be distinct from FIT, DEV, and receipt paths."
        )
    if resolved_report in (
        resolved_fit,
        resolved_dev,
        resolved_test,
        resolved_receipt,
    ):
        raise ValidationError("Report path must be distinct from all input paths.")
    if report_path.exists() or report_path.is_symlink():
        raise ValidationError(
            f"Refusing to overwrite existing audit report: {report_path}"
        )

    payload, receipt_file_hash, payload_hash = load_and_verify_receipt(resolved_receipt)

    fit_hash = file_sha256(resolved_fit)
    dev_hash = file_sha256(resolved_dev)
    test_hash = file_sha256(resolved_test)

    expected_fit_hash = payload["inputs"]["fit_sha256"]
    expected_dev_hash = payload["inputs"]["dev_sha256"]
    if fit_hash != expected_fit_hash:
        raise ValidationError("FIT file SHA-256 does not match fit_receipt.json.")
    if dev_hash != expected_dev_hash:
        raise ValidationError("DEV file SHA-256 does not match fit_receipt.json.")
    if test_hash in (fit_hash, dev_hash):
        raise ValidationError("TEST file content hash matches FIT or DEV.")

    fit_split = load_and_validate_split(
        resolved_fit, "FIT", min_learners=min_learners, min_rows=min_rows
    )
    dev_split = load_and_validate_split(
        resolved_dev, "DEV", min_learners=min_learners, min_rows=min_rows
    )
    test_split = load_and_validate_split(
        resolved_test, "TEST", min_learners=min_learners, min_rows=min_rows
    )

    verify_disjoint_learners(fit_split, "FIT", dev_split, "DEV")
    verify_disjoint_learners(fit_split, "FIT", test_split, "TEST")
    verify_disjoint_learners(dev_split, "DEV", test_split, "TEST")

    # Confirm receipt split counts match verified FIT/DEV files.
    for split_obj, key_name in (
        (fit_split, "fit_split_summary"),
        (dev_split, "dev_split_summary"),
    ):
        rec_summary = payload["inputs"][key_name]
        if (
            split_obj.total_rows != rec_summary["total_rows"]
            or len(split_obj.learners) != rec_summary["unique_learners"]
        ):
            raise ValidationError(f"Receipt split summary mismatch for {key_name}.")

    # Score sealed TEST using frozen receipt parameters ONLY (zero refitting/tuning).
    fit_global_rate: float = payload["fit_global_rate"]
    item_lookup: dict[str, dict[str, float]] = payload["item_lookup"]
    fit_item_smoothed_rates = {
        ikey: entry["smoothed_rate"] for ikey, entry in item_lookup.items()
    }
    test_examples, test_summary = extract_sequential_examples(
        test_split, "TEST", fit_global_rate, fit_item_smoothed_rates
    )

    validate_eligible_counts(test_summary, "TEST", min_learners, min_rows)
    selection = payload["dev_evaluation"]["selection"]
    if selection != select_model_on_dev(payload["dev_evaluation"]["metrics_by_model"]):
        raise ValidationError("Frozen DEV selection mismatch")
    strongest_baseline = selection["strongest_baseline"]
    selected_model = selection["selected_model"]
    # Do not evaluate the rejected candidate or the unused baseline on the sealed set.
    test_metrics = evaluate_all_models_from_frozen(
        test_examples, item_lookup, payload["models"],
        tuple(dict.fromkeys((strongest_baseline, selected_model))),
    )

    base_test = test_metrics[strongest_baseline]
    sel_test = test_metrics[selected_model]

    report: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "provenance": PROVENANCE,
        "verification": {
            "receipt_file_sha256": receipt_file_hash,
            "receipt_payload_sha256": payload_hash,
            "fit_sha256": fit_hash,
            "dev_sha256": dev_hash,
            "test_sha256": test_hash,
            "disjoint_learners_verified": True,
            "frozen_receipt_only_no_refit": True,
            "no_production_model_export": True,
        },
        "selection_from_receipt": {
            "strongest_baseline": strongest_baseline,
            "selected_model": selected_model,
            "candidate_selected": selection["candidate_selected"],
        },
        "test_split_summary": test_summary,
        "test_metrics_by_model": test_metrics,
        "test_comparison": {
            "strongest_baseline_name": strongest_baseline,
            "strongest_baseline_metrics": base_test,
            "selected_model_name": selected_model,
            "selected_model_metrics": sel_test,
            "selected_minus_strongest_baseline": {
                "auc_delta": sel_test["auc"] - base_test["auc"],
                "brier_delta": sel_test["brier"] - base_test["brier"],
                "logloss_delta": sel_test["logloss"] - base_test["logloss"],
            },
        },
    }

    write_json_exclusive(report_path, report)
    return report_path


def _write_synthetic_csv(
    path: Path,
    rows: Sequence[tuple[str, str, str, int, int]],
) -> None:
    with path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(EXPECTED_COLUMNS)
        for row in rows:
            writer.writerow(row)


def _generate_synthetic_split(
    prefix: str,
    rng: random.Random,
    *,
    num_learners: int = 24,
    include_unseen_item: bool = False,
) -> list[tuple[str, str, str, int, int]]:
    rows: list[tuple[str, str, str, int, int]] = []
    known_items = [
        ("item_a1", "lab_1", -0.8),
        ("item_a2", "lab_1", 0.2),
        ("item_b1", "lab_2", -0.4),
        ("item_b2", "lab_2", 0.7),
        ("item_c1", "lab_3", 0.1),
    ]
    for u_idx in range(num_learners):
        learner_id = f"{prefix}_u{u_idx:03d}"
        ability = -1.2 + 2.4 * (u_idx / max(1, num_learners - 1))
        prior_lab_succ = 0
        # 5 event batches per learner, 2 tied items per batch = 10 rows/learner (240 rows total).
        for ev_idx in range(5):
            if include_unseen_item and ev_idx == 4:
                batch_items = [
                    ("item_unseen_x1", "lab_3", 0.0),
                    ("item_a2", "lab_1", 0.2),
                ]
            else:
                first_item = known_items[(ev_idx * 2) % len(known_items)]
                second_item = known_items[(ev_idx * 2 + 1) % len(known_items)]
                batch_items = [first_item, second_item]

            batch_outcomes: list[int] = []
            for item_id, lab_id, diff in batch_items:
                logit = ability - diff + 0.25 * math.log1p(prior_lab_succ)
                p = safe_sigmoid(logit)
                y = 1 if rng.random() < p else 0
                rows.append((learner_id, item_id, lab_id, ev_idx, y))
                batch_outcomes.append(y)
            prior_lab_succ += sum(batch_outcomes)
    return rows


def run_self_test() -> None:
    """Synthetic self-tests for AUC, tie handling, leakage prevention, and split overlap."""
    # 1. Tie-correct ROC AUC checks.
    assert math.isclose(
        compute_roc_auc_tie_correct([0, 1, 0, 1], [0.5, 0.5, 0.5, 0.5]),
        0.5,
        abs_tol=1e-12,
    ), "All-tied AUC must equal 0.5"
    assert math.isclose(
        compute_roc_auc_tie_correct([0, 1, 0, 1], [0.1, 0.5, 0.5, 0.9]),
        0.875,
        abs_tol=1e-12,
    ), "Partial-tie AUC mismatch"
    assert math.isclose(
        compute_roc_auc_tie_correct([0, 0, 1, 1], [0.1, 0.2, 0.8, 0.9]),
        1.0,
        abs_tol=1e-12,
    ), "Perfect separation AUC must equal 1.0"
    assert math.isclose(
        compute_roc_auc_tie_correct([1, 1, 0, 0], [0.1, 0.2, 0.8, 0.9]),
        0.0,
        abs_tol=1e-12,
    ), "Inverted AUC must equal 0.0"

    # 2. Same-event leakage prevention, first-event exclusion, and tie-order invariance.
    with tempfile.TemporaryDirectory() as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)
        base_rows = [
            # event_index=0 (first event batch: must be excluded from scored rows, updates history)
            ("u1", "i1", "l1", 0, 1),
            ("u1", "i2", "l1", 0, 0),
            # event_index=1 (tied batch: flipping i2 must NOT alter i1 or i3 features)
            ("u1", "i1", "l1", 1, 1),
            ("u1", "i2", "l1", 1, 0),
            ("u1", "i3", "l2", 1, 1),
            # event_index=2 (future event: flipping must NOT alter event_index=1)
            ("u1", "i1", "l1", 2, 0),
            ("u1", "i2", "l1", 3, 0),  # Keep an eligible negative class in both variants.
        ]
        flipped_same_and_future = [
            ("u1", "i2", "l1", 0, 0),  # reversed tie order at event_index=0
            ("u1", "i1", "l1", 0, 1),
            ("u1", "i3", "l2", 1, 1),  # reversed tie order at event_index=1
            ("u1", "i2", "l1", 1, 1),  # flipped same-event outcome on i2 (0 -> 1)
            ("u1", "i1", "l1", 1, 1),
            ("u1", "i1", "l1", 2, 1),  # flipped future outcome at event_index=2 (0 -> 1)
            ("u1", "i2", "l1", 3, 0),
        ]
        p_a = tmp_dir / "leak_a.csv"
        p_b = tmp_dir / "leak_b.csv"
        _write_synthetic_csv(p_a, base_rows)
        _write_synthetic_csv(p_b, flipped_same_and_future)

        sp_a = load_and_validate_split(p_a, "LEAK_A", min_learners=1, min_rows=2)
        sp_b = load_and_validate_split(p_b, "LEAK_B", min_learners=1, min_rows=2)
        g_rate, sm_rates = compute_fit_item_priors(sp_a)
        ex_a, sum_a = extract_sequential_examples(sp_a, "LEAK_A", g_rate, sm_rates)
        ex_b, _ = extract_sequential_examples(sp_b, "LEAK_B", g_rate, sm_rates)

        # First event batch had 2 rows -> 7 - 2 = 5 eligible rows.
        assert sum_a["eligible_rows"] == 5, "First event batch must be excluded"
        assert sum_a["excluded_first_event_rows"] == 2

        # Examples 0, 1, 2 correspond to event_index=1 (sorted by item_id: i1, i2, i3).
        for idx in (0, 1, 2):
            a_ev = ex_a[idx]
            b_ev = ex_b[idx]
            assert a_ev.item_key == b_ev.item_key
            assert a_ev.smoothed_item_rate == b_ev.smoothed_item_rate
            assert a_ev.recent_learner_prior_rate == b_ev.recent_learner_prior_rate
            assert a_ev.learner_prior_rate == b_ev.learner_prior_rate
            assert a_ev.log_user_prior_succ == b_ev.log_user_prior_succ
            assert a_ev.log_user_prior_fail == b_ev.log_user_prior_fail
            assert a_ev.log_item_prior_succ == b_ev.log_item_prior_succ
            assert a_ev.log_item_prior_fail == b_ev.log_item_prior_fail
            assert a_ev.log_lab_prior_succ == b_ev.log_lab_prior_succ
            assert a_ev.log_lab_prior_fail == b_ev.log_lab_prior_fail
            assert a_ev.log_same_lab_prior_count == b_ev.log_same_lab_prior_count
        # Event_index=2 (idx=3) MUST reflect the flipped event_index=1 outcome.
        assert ex_b[3].log_user_prior_succ > ex_a[3].log_user_prior_succ

        # 3. Strict CSV validation fail-closed checks.
        bad_order = tmp_dir / "bad_order.csv"
        _write_synthetic_csv(
            bad_order,
            [("u1", "i1", "l1", 2, 1), ("u1", "i2", "l1", 1, 0)],
        )
        try:
            load_and_validate_split(bad_order, "BAD_ORDER", min_learners=1, min_rows=2)
            raise AssertionError("Non-monotonic event_index must fail closed")
        except ValidationError:
            pass

        bad_dup = tmp_dir / "bad_dup.csv"
        _write_synthetic_csv(
            bad_dup,
            [("u1", "i1", "l1", 0, 1), ("u1", "i1", "l1", 0, 0)],
        )
        try:
            load_and_validate_split(bad_dup, "BAD_DUP", min_learners=1, min_rows=2)
            raise AssertionError("Duplicate (learner_id, event_index, item_id) must fail closed")
        except ValidationError:
            pass

        bad_small = tmp_dir / "bad_small.csv"
        _write_synthetic_csv(bad_small, base_rows)
        try:
            load_and_validate_split(bad_small, "BAD_SMALL")
            raise AssertionError("Split below 20 learners / 200 rows must fail closed")
        except ValidationError:
            pass

        # 4. End-to-end fit + audit + determinism + overwrite refusal + overlap refusal.
        rng = random.Random(FIXED_SEED)
        fit_rows = _generate_synthetic_split("fit", rng, num_learners=26, include_unseen_item=False)
        dev_rows = _generate_synthetic_split("dev", rng, num_learners=26, include_unseen_item=True)
        test_rows = _generate_synthetic_split("tst", rng, num_learners=26, include_unseen_item=True)

        fit_csv = tmp_dir / "fit.csv"
        dev_csv = tmp_dir / "dev.csv"
        test_csv = tmp_dir / "test.csv"
        _write_synthetic_csv(fit_csv, fit_rows)
        _write_synthetic_csv(dev_csv, dev_rows)
        _write_synthetic_csv(test_csv, test_rows)

        # Fit must refuse audit/test-named files.
        try:
            fit_pipeline(fit_csv, test_csv, tmp_dir / "out_refused")
            raise AssertionError("fit must refuse test/audit input file")
        except ValidationError:
            pass

        out_fit_1 = tmp_dir / "out_fit_1"
        out_fit_2 = tmp_dir / "out_fit_2"
        receipt_1 = fit_pipeline(fit_csv, dev_csv, out_fit_1)
        receipt_2 = fit_pipeline(fit_csv, dev_csv, out_fit_2)

        receipt_text_1 = receipt_1.read_text(encoding="utf-8")
        receipt_text_2 = receipt_2.read_text(encoding="utf-8")
        assert receipt_text_1 == receipt_text_2, "fit_receipt.json must be deterministic"

        # Ensure no raw learner IDs or raw item IDs leak into fit_receipt.json.
        assert "fit_u000" not in receipt_text_1
        assert "dev_u000" not in receipt_text_1
        assert "item_a1" not in receipt_text_1

        # Fit must refuse overwrite.
        try:
            fit_pipeline(fit_csv, dev_csv, out_fit_1)
            raise AssertionError("fit must refuse overwriting fit_receipt.json")
        except ValidationError:
            pass

        # Audit must fail closed when TEST shares a learner with FIT.
        overlap_rows = list(test_rows)
        overlap_rows[0] = ("fit_u000", "item_a1", "lab_1", 0, 1)
        overlap_csv = tmp_dir / "overlap_test.csv"
        _write_synthetic_csv(overlap_csv, overlap_rows)
        try:
            audit_pipeline(
                receipt_1, fit_csv, dev_csv, overlap_csv, tmp_dir / "rep_overlap.json"
            )
            raise AssertionError("audit must fail closed on learner overlap")
        except ValidationError:
            pass

        # Audit must fail closed when TEST is same path as FIT or DEV.
        try:
            audit_pipeline(
                receipt_1, fit_csv, dev_csv, dev_csv, tmp_dir / "rep_samepath.json"
            )
            raise AssertionError("audit must fail closed when TEST == DEV path")
        except ValidationError:
            pass

        # Valid one-shot sealed audit.
        report_path = tmp_dir / "audit_report.json"
        audit_pipeline(receipt_1, fit_csv, dev_csv, test_csv, report_path)
        report_text = report_path.read_text(encoding="utf-8")
        report_data = json.loads(report_text)
        assert "tst_u000" not in report_text
        assert "fit_u000" not in report_text
        assert "item_a1" not in report_text
        assert report_data["test_split_summary"]["unseen_item_share"] > 0.0
        assert set(report_data["test_metrics_by_model"].keys()) == {report_data["selection_from_receipt"]["strongest_baseline"], report_data["selection_from_receipt"]["selected_model"]}

        # Audit must refuse overwrite.
        try:
            audit_pipeline(receipt_1, fit_csv, dev_csv, test_csv, report_path)
            raise AssertionError("audit must refuse overwriting existing report")
        except ValidationError:
            pass

    print("SELF-TEST PASSED: AUC ties, leakage prevention, CSV validation, overlap & overwrite guards verified.")


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="progfeed_m2_experiment.py",
        description=(
            "M2 source-only ProgFeed programming assessment experiment "
            "(fit receipt generation and sealed one-shot audit)."
        ),
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Run built-in synthetic validation checks and exit.",
    )
    subparsers = parser.add_subparsers(dest="command")

    fit_parser = subparsers.add_parser(
        "fit",
        help="Fit baselines & candidate on FIT, select on DEV, write immutable fit_receipt.json.",
    )
    fit_parser.add_argument("--fit", required=True, type=Path, help="Path to fit.csv.")
    fit_parser.add_argument("--dev", required=True, type=Path, help="Path to dev.csv.")
    fit_parser.add_argument(
        "--out-dir",
        required=True,
        type=Path,
        help="Output directory for immutable fit_receipt.json (refuses overwrite).",
    )

    audit_parser = subparsers.add_parser(
        "audit",
        help="Verify frozen receipt and evaluate sealed held-out TEST once.",
    )
    audit_parser.add_argument(
        "--receipt", required=True, type=Path, help="Path to fit_receipt.json."
    )
    audit_parser.add_argument("--fit", required=True, type=Path, help="Path to fit.csv.")
    audit_parser.add_argument("--dev", required=True, type=Path, help="Path to dev.csv.")
    audit_parser.add_argument("--test", required=True, type=Path, help="Path to sealed test.csv.")
    audit_parser.add_argument(
        "--report",
        required=True,
        type=Path,
        help="Unique output JSON report path (refuses overwrite).",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    try:
        if args.self_test:
            if args.command is not None:
                raise ValidationError("--self-test cannot be combined with a subcommand.")
            run_self_test()
            return 0

        if args.command == "fit":
            receipt_path = fit_pipeline(args.fit, args.dev, args.out_dir)
            print(f"Wrote immutable fit receipt: {receipt_path}")
            return 0

        if args.command == "audit":
            report_path = audit_pipeline(
                args.receipt, args.fit, args.dev, args.test, args.report
            )
            print(f"Wrote sealed audit report: {report_path}")
            return 0

        parser.print_help(sys.stderr)
        return 2
    except ValidationError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
