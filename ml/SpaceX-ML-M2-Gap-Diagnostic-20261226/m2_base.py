#!/usr/bin/env python3
"""Standalone offline Python 3.11 exploratory M2 training program for FORGET-SE.

Source-domain exploratory script ONLY (CC BY 4.0 FORGET-SE dataset).
NOT a fresh independent product test and NEVER approved for production deployment.

Reads only:
    ./forget_se.csv

Writes only:
    ./outputs-m2-v2/metrics.json
    ./outputs-m2-v2/candidate_recipe_weights.json
"""

import collections
import csv
import datetime
import hashlib
import json
import math
import pathlib
import random
import statistics
import sys


INPUT_CSV_PATH = pathlib.Path("./forget_se.csv")
OUTPUT_DIR = pathlib.Path("./outputs-m2-v2")
METRICS_OUTPUT_PATH = OUTPUT_DIR / "metrics.json"
CANDIDATE_OUTPUT_PATH = OUTPUT_DIR / "candidate_recipe_weights.json"

REQUIRED_COLUMNS = ("user_id", "qid", "sequence_id", "log_id", "correct")

SPLIT_SEED_STR = "202612252217"
SPLIT_SEED_INT = 202612252217
FIT_RATIO = 0.60
DEV_RATIO = 0.20
TEST_RATIO = 0.20

MIN_PRIOR_EVENTS = 2
AUC_GATE_THRESHOLD = 0.72

SKILL_MEAN_SMOOTHING = 10.0
TWO_WRONG_SMOOTHING = 10.0

RASCH_L2_GRID = (0.5, 2.0, 8.0, 20.0)
RASCH_NEWTON_ITERS = 25

CANDIDATE_L2_GRID = (0.5, 2.0, 8.0, 20.0)
CANDIDATE_EPOCH_CHECKPOINTS = (2, 4, 6, 8)
CANDIDATE_LR = 0.35
EWMA_ALPHA_SKILL = 0.35
EWMA_ALPHA_USER = 0.25

PROB_EPS = 1e-9

DENSE_FEATURE_NAMES = (
    "ls_smoothed_rate_centered",
    "ls_log1p_wins_scaled",
    "ls_log1p_fails_scaled",
    "ls_has_prior",
    "ls_last_outcome_centered",
    "ls_ewma_centered",
    "ls_wrong_streak_scaled",
    "ls_right_streak_scaled",
    "u_smoothed_rate_centered",
    "u_log1p_wins_scaled",
    "u_log1p_fails_scaled",
    "u_last_outcome_centered",
    "u_ewma_centered",
    "u_two_wrong_flag",
    "u_wrong_streak_scaled",
    "u_right_streak_scaled",
    "lq_has_prior",
    "lq_last_outcome_centered",
    "lq_log1p_wins_scaled",
    "lq_log1p_fails_scaled",
)

ATTRIBUTION_INFO = {
    "dataset_name": "FORGET-SE",
    "source_file": "./forget_se.csv",
    "license": "CC BY 4.0 (Creative Commons Attribution 4.0 International)",
    "attribution_notice": (
        "Uses the public FORGET-SE source-domain dataset licensed under CC BY 4.0. "
        "Retain original dataset attribution whenever reporting or redistributing derived results."
    ),
}

CAVEATS_LIST = [
    (
        "SOURCE-DOMAIN EXPLORATORY ONLY: The FORGET-SE dataset has previously been examined; "
        "all dev and test metrics are exploratory source-domain diagnostics and MUST NOT be "
        "interpreted as a fresh independent product test."
    ),
    (
        "NEVER DEPLOYMENT READY: Candidate recipes and any exported weights are strictly "
        "source-domain exploratory artifacts and are never approved for production deployment "
        "without independent target-domain evaluation and governance sign-off."
    ),
    (
        "ORDER KEY ONLY: log_id is validated strictly as a chronological ordering key and is "
        "never interpreted as elapsed wall-clock time, latency, or forgetting duration."
    ),
    (
        "SIMULTANEOUS TIES: Multiple events sharing identical (user_id, log_id) are grouped "
        "and predicted strictly from prior log_id < current_log_id before any outcomes in the "
        "tie group update learner state."
    ),
    (
        "STRICT BINARY & PREFIX FILTERING: Fractional labels and invalid rows are excluded "
        "prior to splitting. Evaluation is restricted to rows with at least 2 strictly prior "
        "learner events on an identical row set across all algorithms."
    ),
    (
        "PRIVACY / MANIFEST HYGIENE: No raw learner IDs are written to any output file; only "
        "aggregate split counts and SHA-256 split manifest digests are recorded."
    ),
]


def clamp_prob(p: float) -> float:
    assert math.isfinite(p), f"Non-finite probability encountered: {p!r}"
    if p < PROB_EPS:
        return PROB_EPS
    if p > 1.0 - PROB_EPS:
        return 1.0 - PROB_EPS
    return p


def safe_sigmoid(z: float) -> float:
    assert math.isfinite(z), f"Non-finite logit encountered: {z!r}"
    if z >= 0.0:
        if z > 60.0:
            return 1.0 - PROB_EPS
        p = 1.0 / (1.0 + math.exp(-z))
    else:
        if z < -60.0:
            return PROB_EPS
        ez = math.exp(z)
        p = ez / (1.0 + ez)
    return clamp_prob(p)


def safe_logit(p: float) -> float:
    pc = clamp_prob(p)
    val = math.log(pc / (1.0 - pc))
    assert math.isfinite(val), f"Non-finite logit from probability {p!r}"
    return val


def parse_binary_target(raw: str) -> tuple[str, int | None]:
    s = raw.strip()
    if not s:
        return ("rejected_empty_target", None)
    if s == "0":
        return ("ok_int", 0)
    if s == "1":
        return ("ok_int", 1)
    if "." in s and s.count(".") == 1:
        int_part, frac_part = s.split(".")
        if int_part in ("0", "1") and frac_part and all(ch == "0" for ch in frac_part):
            return ("ok_exact_float_binary", int(int_part))
    try:
        val = float(s)
    except ValueError:
        return ("rejected_invalid_target", None)
    if not math.isfinite(val):
        return ("rejected_invalid_target", None)
    if 0.0 < val < 1.0:
        return ("excluded_fractional_label", None)
    return ("rejected_out_of_range_target", None)


def parse_log_id(raw: str) -> tuple[str, object] | None:
    s = raw.strip()
    if not s:
        return None
    digits = s[1:] if s[0] in ("+", "-") else s
    if digits and digits.isdigit():
        return ("int", int(s))
    if "." in s and s.count(".") == 1:
        int_part, frac_part = s.split(".")
        int_digits = int_part[1:] if int_part and int_part[0] in ("+", "-") else int_part
        if int_digits and int_digits.isdigit() and frac_part and all(ch == "0" for ch in frac_part):
            return ("int", int(int_part))
    iso_s = (s[:-1] + "+00:00") if (s.endswith("Z") or s.endswith("z")) else s
    try:
        dt = datetime.datetime.fromisoformat(iso_s)
    except ValueError:
        return None
    if dt.tzinfo is not None:
        return ("datetime_utc", dt.astimezone(datetime.timezone.utc))
    return ("datetime_naive", dt)


def load_and_validate_dataset(csv_path: pathlib.Path) -> tuple[dict[str, list[tuple[object, list[tuple[str, str, int]]]]], dict]:
    if not csv_path.is_file():
        raise FileNotFoundError(f"Required local input file not found: {csv_path}")

    audit = {
        "total_raw_rows": 0,
        "valid_rows": 0,
        "exact_int_binary_rows": 0,
        "exact_float_binary_rows": 0,
        "excluded_fractional_label_rows": 0,
        "rejected_malformed_rows": 0,
        "rejected_missing_field_rows": 0,
        "rejected_invalid_log_id_rows": 0,
        "rejected_invalid_target_rows": 0,
        "validated_log_id_type": None,
        "simultaneous_tie_group_count": 0,
        "simultaneous_tie_row_count": 0,
    }

    user_buckets: dict[str, dict[object, list[tuple[str, str, int, int]]]] = collections.defaultdict(
        lambda: collections.defaultdict(list)
    )
    seen_log_id_kinds: set[str] = set()

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise ValueError("Input CSV has no header row.")
        header_set = set(reader.fieldnames)
        missing_cols = [col for col in REQUIRED_COLUMNS if col not in header_set]
        if missing_cols:
            raise ValueError(f"Input CSV missing required columns: {missing_cols}")

        for row_idx, row in enumerate(reader):
            audit["total_raw_rows"] += 1
            if None in row:
                audit["rejected_malformed_rows"] += 1
                continue

            raw_user = row.get("user_id")
            raw_qid = row.get("qid")
            raw_seq = row.get("sequence_id")
            raw_log_id = row.get("log_id")
            raw_correct = row.get("correct")

            if (
                raw_user is None
                or raw_qid is None
                or raw_seq is None
                or raw_log_id is None
                or raw_correct is None
            ):
                audit["rejected_missing_field_rows"] += 1
                continue

            user_id = raw_user.strip()
            qid = raw_qid.strip()
            seq_id = raw_seq.strip()
            if not user_id or not qid or not seq_id:
                audit["rejected_missing_field_rows"] += 1
                continue

            target_status, target_val = parse_binary_target(raw_correct)
            if target_val is None:
                if target_status == "excluded_fractional_label":
                    audit["excluded_fractional_label_rows"] += 1
                else:
                    audit["rejected_invalid_target_rows"] += 1
                continue

            parsed_log = parse_log_id(raw_log_id)
            if parsed_log is None:
                audit["rejected_invalid_log_id_rows"] += 1
                continue

            log_kind, log_key = parsed_log
            seen_log_id_kinds.add(log_kind)

            if target_status == "ok_int":
                audit["exact_int_binary_rows"] += 1
            else:
                audit["exact_float_binary_rows"] += 1

            audit["valid_rows"] += 1
            user_buckets[user_id][log_key].append((qid, seq_id, target_val, row_idx))

    if audit["valid_rows"] == 0:
        raise ValueError("No valid rows remained after strict validation.")

    assert len(seen_log_id_kinds) == 1, (
        f"Inconsistent validated log_id types detected: {sorted(seen_log_id_kinds)}"
    )
    audit["validated_log_id_type"] = next(iter(seen_log_id_kinds))

    user_sequences: dict[str, list[tuple[object, list[tuple[str, str, int]]]]] = {}
    for user_id, by_log_id in user_buckets.items():
        ordered_groups: list[tuple[object, list[tuple[str, str, int]]]] = []
        prev_key = None
        for log_key in sorted(by_log_id.keys()):
            if prev_key is not None:
                assert log_key > prev_key, "Chronological ordering assertion failed for learner log_id."
            prev_key = log_key
            group_raw = by_log_id[log_key]
            if len(group_raw) > 1:
                audit["simultaneous_tie_group_count"] += 1
                audit["simultaneous_tie_row_count"] += len(group_raw)
            group_raw.sort(key=lambda item: (item[0], item[1], item[3]))
            ordered_groups.append(
                (log_key, [(qid, seq_id, target) for (qid, seq_id, target, _ridx) in group_raw])
            )
        user_sequences[user_id] = ordered_groups

    return user_sequences, audit


def sha256_user_manifest(users: list[str], seed: str) -> str:
    hasher = hashlib.sha256()
    hasher.update(f"manifest:{seed}\n".encode("utf-8"))
    for uid in sorted(users):
        uid_hash = hashlib.sha256(f"{seed}:{uid}".encode("utf-8")).hexdigest()
        hasher.update(uid_hash.encode("ascii"))
        hasher.update(b"\n")
    return hasher.hexdigest()


def split_learners_deterministic(
    user_ids: list[str], seed: str
) -> tuple[set[str], set[str], set[str], dict]:
    unique_users = sorted(set(user_ids))
    n_total = len(unique_users)
    assert n_total >= 5, f"Insufficient unique learners ({n_total}) for 60/20/20 split."

    hashed_pairs = [
        (hashlib.sha256(f"{seed}:{uid}".encode("utf-8")).hexdigest(), uid)
        for uid in unique_users
    ]
    hashed_pairs.sort(key=lambda pair: (pair[0], pair[1]))
    ordered_users = [uid for (_digest, uid) in hashed_pairs]

    n_fit = int(round(n_total * FIT_RATIO))
    n_dev = int(round(n_total * DEV_RATIO))
    n_test = n_total - n_fit - n_dev

    assert n_fit >= 1 and n_dev >= 1 and n_test >= 1, (
        f"Degenerate learner split counts: fit={n_fit}, dev={n_dev}, test={n_test}"
    )

    fit_list = ordered_users[:n_fit]
    dev_list = ordered_users[n_fit : n_fit + n_dev]
    test_list = ordered_users[n_fit + n_dev :]

    fit_set = set(fit_list)
    dev_set = set(dev_list)
    test_set = set(test_list)

    # Strict disjoint learner overlap assertions
    assert fit_set.isdisjoint(dev_set), "Learner overlap detected between fit and dev."
    assert fit_set.isdisjoint(test_set), "Learner overlap detected between fit and test."
    assert dev_set.isdisjoint(test_set), "Learner overlap detected between dev and test."
    assert len(fit_set) + len(dev_set) + len(test_set) == n_total, "Split learner count mismatch."

    fit_hash = sha256_user_manifest(fit_list, seed)
    dev_hash = sha256_user_manifest(dev_list, seed)
    test_hash = sha256_user_manifest(test_list, seed)
    combined_hash = hashlib.sha256(
        f"{seed}|{fit_hash}|{dev_hash}|{test_hash}".encode("ascii")
    ).hexdigest()

    manifest = {
        "seed": seed,
        "method": "sha256_sorted_hash_disjoint_learner_60_20_20",
        "ratios": {"fit": FIT_RATIO, "dev": DEV_RATIO, "test": TEST_RATIO},
        "total_learners": n_total,
        "learner_counts": {"fit": len(fit_set), "dev": len(dev_set), "test": len(test_set)},
        "manifest_hashes_sha256": {
            "fit": fit_hash,
            "dev": dev_hash,
            "test": test_hash,
            "combined": combined_hash,
        },
        "learner_ids_exported": False,
    }
    return fit_set, dev_set, test_set, manifest


class LearnerState:
    """Strictly chronological prefix state for a single learner."""

    __slots__ = (
        "fit_global_mean",
        "last_log_id",
        "total_events",
        "total_wins",
        "total_fails",
        "last_outcome",
        "ewma",
        "wrong_streak",
        "right_streak",
        "skill_stats",
        "item_stats",
    )

    def __init__(self, fit_global_mean: float) -> None:
        self.fit_global_mean = fit_global_mean
        self.last_log_id: object | None = None
        self.total_events = 0
        self.total_wins = 0
        self.total_fails = 0
        self.last_outcome = fit_global_mean
        self.ewma = fit_global_mean
        self.wrong_streak = 0
        self.right_streak = 0
        # sequence_id -> [wins, fails, last_outcome, ewma, wrong_streak, right_streak]
        self.skill_stats: dict[str, list[float]] = {}
        # qid -> [wins, fails, last_outcome]
        self.item_stats: dict[str, list[float]] = {}

    def extract_dense_features(self, qid: str, seq_id: str) -> tuple[float, ...]:
        """Read-only feature extraction from strictly prior learner state."""
        mu = self.fit_global_mean
        s_stat = self.skill_stats.get(seq_id)
        if s_stat is None:
            ls_wins = 0.0
            ls_fails = 0.0
            ls_total = 0.0
            ls_rate_c = 0.0
            ls_has_prior = 0.0
            ls_last_c = 0.0
            ls_ewma_c = 0.0
            ls_wstreak = 0.0
            ls_rstreak = 0.0
        else:
            ls_wins = s_stat[0]
            ls_fails = s_stat[1]
            ls_total = ls_wins + ls_fails
            assert ls_total <= self.total_events, "Learner-skill count exceeds total prior events."
            ls_rate_c = ((ls_wins + 2.0 * mu) / (ls_total + 2.0)) - mu
            ls_has_prior = 1.0
            ls_last_c = s_stat[2] - mu
            ls_ewma_c = s_stat[3] - mu
            ls_wstreak = min(s_stat[4], 5.0) / 5.0
            ls_rstreak = min(s_stat[5], 5.0) / 5.0

        u_wins = float(self.total_wins)
        u_fails = float(self.total_fails)
        u_total = float(self.total_events)
        if self.total_events == 0:
            u_rate_c = 0.0
            u_last_c = 0.0
            u_ewma_c = 0.0
            u_two_wrong = 0.0
            u_wstreak = 0.0
            u_rstreak = 0.0
        else:
            u_rate_c = ((u_wins + 4.0 * mu) / (u_total + 4.0)) - mu
            u_last_c = self.last_outcome - mu
            u_ewma_c = self.ewma - mu
            u_two_wrong = 1.0 if self.wrong_streak >= 2 else 0.0
            u_wstreak = min(float(self.wrong_streak), 5.0) / 5.0
            u_rstreak = min(float(self.right_streak), 5.0) / 5.0

        q_stat = self.item_stats.get(qid)
        if q_stat is None:
            lq_has_prior = 0.0
            lq_last_c = 0.0
            lq_wins = 0.0
            lq_fails = 0.0
        else:
            lq_wins = q_stat[0]
            lq_fails = q_stat[1]
            assert (lq_wins + lq_fails) <= self.total_events, (
                "Learner-item count exceeds total prior events."
            )
            lq_has_prior = 1.0
            lq_last_c = q_stat[2] - mu

        feats = (
            ls_rate_c,
            0.5 * math.log1p(ls_wins),
            0.5 * math.log1p(ls_fails),
            ls_has_prior,
            ls_last_c,
            ls_ewma_c,
            ls_wstreak,
            ls_rstreak,
            u_rate_c,
            0.5 * math.log1p(u_wins),
            0.5 * math.log1p(u_fails),
            u_last_c,
            u_ewma_c,
            u_two_wrong,
            u_wstreak,
            u_rstreak,
            lq_has_prior,
            lq_last_c,
            0.5 * math.log1p(lq_wins),
            0.5 * math.log1p(lq_fails),
        )
        for val in feats:
            assert math.isfinite(val), f"Non-finite dense feature encountered: {val!r}"
        return feats

    def update_after_tie_group(
        self, group_log_id: object, group_rows: list[tuple[str, str, int]]
    ) -> None:
        """Order-independent chronological update strictly AFTER tie-group prediction."""
        if self.last_log_id is not None:
            assert group_log_id > self.last_log_id, (
                "Chronological leakage assertion failed: non-increasing log_id during state update."
            )
        m = len(group_rows)
        assert m >= 1, "Empty tie group encountered."

        wins = sum(y for (_q, _s, y) in group_rows)
        fails = m - wins
        group_mean_y = wins / m

        self.total_events += m
        self.total_wins += wins
        self.total_fails += fails
        self.last_outcome = group_mean_y
        self.ewma = (1.0 - EWMA_ALPHA_USER) * self.ewma + EWMA_ALPHA_USER * group_mean_y
        if wins == 0:
            self.wrong_streak += m
            self.right_streak = 0
        elif fails == 0:
            self.right_streak += m
            self.wrong_streak = 0
        else:
            self.wrong_streak = 0
            self.right_streak = 0

        by_skill: dict[str, list[int]] = collections.defaultdict(list)
        by_item: dict[str, list[int]] = collections.defaultdict(list)
        for qid, seq_id, y in group_rows:
            by_skill[seq_id].append(y)
            by_item[qid].append(y)

        for seq_id, ys in by_skill.items():
            sm = len(ys)
            sw = sum(ys)
            sf = sm - sw
            s_mean = sw / sm
            st = self.skill_stats.get(seq_id)
            if st is None:
                st = [0.0, 0.0, self.fit_global_mean, self.fit_global_mean, 0.0, 0.0]
                self.skill_stats[seq_id] = st
            st[0] += sw
            st[1] += sf
            st[2] = s_mean
            st[3] = (1.0 - EWMA_ALPHA_SKILL) * st[3] + EWMA_ALPHA_SKILL * s_mean
            if sw == 0:
                st[4] += sm
                st[5] = 0.0
            elif sf == 0:
                st[5] += sm
                st[4] = 0.0
            else:
                st[4] = 0.0
                st[5] = 0.0

        for qid, ys in by_item.items():
            qm = len(ys)
            qw = sum(ys)
            qf = qm - qw
            q_mean = qw / qm
            qt = self.item_stats.get(qid)
            if qt is None:
                qt = [0.0, 0.0, self.fit_global_mean]
                self.item_stats[qid] = qt
            qt[0] += qw
            qt[1] += qf
            qt[2] = q_mean

        self.last_log_id = group_log_id
        assert self.total_events == self.total_wins + self.total_fails, (
            "Chronological counter consistency assertion failed."
        )


def compute_metrics(y_true: list[int], y_pred: list[float], n_learners: int) -> dict:
    n = len(y_true)
    assert n > 0, "Cannot evaluate metrics on empty row set."
    assert len(y_pred) == n, "Prediction length mismatch."

    n_pos = sum(y_true)
    n_neg = n - n_pos
    assert n_pos > 0 and n_neg > 0, (
        f"Both classes required for AUC; got n_pos={n_pos}, n_neg={n_neg}."
    )

    for p in y_pred:
        assert math.isfinite(p), f"Non-finite prediction in metrics: {p!r}"
        assert 0.0 <= p <= 1.0, f"Probability out of [0, 1] bounds: {p!r}"

    brier = math.fsum((p - y) * (p - y) for p, y in zip(y_pred, y_true)) / n
    mean_pred = statistics.fmean(y_pred)
    pos_rate = n_pos / n

    # Exact tie-aware Mann-Whitney U / midrank AUC
    order = sorted(range(n), key=lambda idx: y_pred[idx])
    rank_sum_pos = 0.0
    tied_pos_neg_pairs = 0
    unique_score_count = 0
    i = 0
    while i < n:
        p_i = y_pred[order[i]]
        j = i + 1
        while j < n and y_pred[order[j]] == p_i:
            j += 1
        unique_score_count += 1
        run_len = j - i
        pos_in_run = 0
        for k in range(i, j):
            pos_in_run += y_true[order[k]]
        neg_in_run = run_len - pos_in_run
        avg_rank = 0.5 * (i + 1 + j)
        rank_sum_pos += pos_in_run * avg_rank
        if run_len > 1 and pos_in_run > 0 and neg_in_run > 0:
            tied_pos_neg_pairs += pos_in_run * neg_in_run
        i = j

    total_pos_neg_pairs = n_pos * n_neg
    auc = (rank_sum_pos - (n_pos * (n_pos + 1) / 2.0)) / total_pos_neg_pairs

    assert math.isfinite(auc) and 0.0 <= auc <= 1.0, f"Invalid AUC computed: {auc!r}"
    assert math.isfinite(brier) and 0.0 <= brier <= 1.0, f"Invalid Brier computed: {brier!r}"
    assert math.isfinite(mean_pred) and 0.0 <= mean_pred <= 1.0, f"Invalid mean_pred: {mean_pred!r}"

    return {
        "auc": auc,
        "brier": brier,
        "support": {
            "rows": n,
            "learners": n_learners,
            "positives": n_pos,
            "negatives": n_neg,
            "positive_rate": pos_rate,
        },
        "auc_tie_diagnostics": {
            "tied_pos_neg_pairs": tied_pos_neg_pairs,
            "total_pos_neg_pairs": total_pos_neg_pairs,
            "tied_pos_neg_pair_rate": tied_pos_neg_pairs / total_pos_neg_pairs,
            "unique_prediction_count": unique_score_count,
        },
        "mean_predicted_probability": mean_pred,
        "calibration_bias_mean_pred_minus_rate": mean_pred - pos_rate,
    }


def fit_rule_baselines(
    user_sequences: dict[str, list[tuple[object, list[tuple[str, str, int]]]]],
    fit_users: set[str],
) -> tuple[float, dict, dict, dict]:
    fit_total = 0
    fit_wins = 0
    skill_counts: dict[str, int] = collections.defaultdict(int)
    skill_wins: dict[str, int] = collections.defaultdict(int)

    for uid in sorted(fit_users):
        for _log_key, group in user_sequences[uid]:
            for _qid, seq_id, y in group:
                fit_total += 1
                fit_wins += y
                skill_counts[seq_id] += 1
                skill_wins[seq_id] += y

    assert fit_total > 0 and 0 < fit_wins < fit_total, (
        f"Fit split must contain both 0 and 1 targets; wins={fit_wins}, total={fit_total}."
    )
    fit_global_mean = fit_wins / fit_total

    skill_probs: dict[str, float] = {}
    for seq_id, cnt in skill_counts.items():
        p = (skill_wins[seq_id] + SKILL_MEAN_SMOOTHING * fit_global_mean) / (
            cnt + SKILL_MEAN_SMOOTHING
        )
        skill_probs[seq_id] = clamp_prob(p)

    # Fit-only two consecutive wrong prior rule estimated strictly on eligible fit prefix rows
    elig_total = 0
    elig_wins = 0
    two_wrong_total = 0
    two_wrong_wins = 0
    other_total = 0
    other_wins = 0

    for uid in sorted(fit_users):
        state = LearnerState(fit_global_mean)
        expected_prior = 0
        for log_key, group in user_sequences[uid]:
            assert state.last_log_id is None or log_key > state.last_log_id
            assert state.total_events == expected_prior
            if state.total_events >= MIN_PRIOR_EVENTS:
                is_two_wrong = state.wrong_streak >= 2
                for _qid, _seq_id, y in group:
                    elig_total += 1
                    elig_wins += y
                    if is_two_wrong:
                        two_wrong_total += 1
                        two_wrong_wins += y
                    else:
                        other_total += 1
                        other_wins += y
            state.update_after_tie_group(log_key, group)
            expected_prior += len(group)
            assert state.total_events == expected_prior

    assert elig_total > 0, "No fit rows met the minimum prior prefix requirement."
    fit_elig_mean = elig_wins / elig_total
    p_after_two_wrong = clamp_prob(
        (two_wrong_wins + TWO_WRONG_SMOOTHING * fit_elig_mean)
        / (two_wrong_total + TWO_WRONG_SMOOTHING)
    )
    p_otherwise = clamp_prob(
        (other_wins + TWO_WRONG_SMOOTHING * fit_elig_mean)
        / (other_total + TWO_WRONG_SMOOTHING)
    )

    skill_rule = {
        "name": "rule_fit_skill_mean",
        "smoothing_prior_strength": SKILL_MEAN_SMOOTHING,
        "fallback_prob_fit_global_mean": clamp_prob(fit_global_mean),
        "n_fit_skills": len(skill_probs),
        "skill_probs": skill_probs,
    }
    two_wrong_rule = {
        "name": "rule_two_consecutive_wrong",
        "min_prior_events": MIN_PRIOR_EVENTS,
        "smoothing_prior_strength": TWO_WRONG_SMOOTHING,
        "smoothing_prior_mean_fit_eligible": fit_elig_mean,
        "prob_if_two_consecutive_wrong": p_after_two_wrong,
        "prob_otherwise": p_otherwise,
        "fit_eligible_counts": {
            "total": elig_total,
            "two_consecutive_wrong": two_wrong_total,
            "otherwise": other_total,
        },
    }
    fit_summary = {
        "fit_total_rows": fit_total,
        "fit_positive_rows": fit_wins,
        "fit_global_mean": fit_global_mean,
        "fit_eligible_prefix_rows": elig_total,
    }
    return fit_global_mean, skill_rule, two_wrong_rule, fit_summary


def train_rasch_for_l2(
    item_totals: dict[str, int],
    item_wins: dict[str, int],
    fit_global_mean: float,
    l2: float,
) -> tuple[float, dict[str, float]]:
    b0 = safe_logit(fit_global_mean)
    w_item: dict[str, float] = {qid: 0.0 for qid in item_totals}

    for _ in range(RASCH_NEWTON_ITERS):
        # Coordinate Newton step for each item parameter (exact decoupled 1D Newton)
        for qid, n_q in item_totals.items():
            y_q = item_wins[qid]
            w_q = w_item[qid]
            p_q = safe_sigmoid(b0 + w_q)
            grad = n_q * p_q - y_q + l2 * w_q
            hess = n_q * p_q * (1.0 - p_q) + l2
            step = grad / hess
            w_new = w_q - step
            assert math.isfinite(w_new), f"Non-finite Rasch item weight for {qid!r}"
            w_item[qid] = w_new

        # Newton step for unregularized intercept b0
        grad_b0 = 0.0
        hess_b0 = 0.0
        for qid, n_q in item_totals.items():
            p_q = safe_sigmoid(b0 + w_item[qid])
            grad_b0 += n_q * p_q - item_wins[qid]
            hess_b0 += n_q * p_q * (1.0 - p_q)
        if hess_b0 > 1e-12:
            b0_new = b0 - (grad_b0 / hess_b0)
            assert math.isfinite(b0_new), "Non-finite Rasch intercept."
            b0 = b0_new

    assert math.isfinite(b0)
    for w_q in w_item.values():
        assert math.isfinite(w_q)
    return b0, w_item


def fit_and_tune_rasch(
    user_sequences: dict[str, list[tuple[object, list[tuple[str, str, int]]]]],
    fit_users: set[str],
    dev_eval_items: list[tuple[str, int]],
    dev_eval_n_learners: int,
    fit_global_mean: float,
) -> tuple[dict, list[dict]]:
    item_totals: dict[str, int] = collections.defaultdict(int)
    item_wins: dict[str, int] = collections.defaultdict(int)

    for uid in sorted(fit_users):
        for _log_key, group in user_sequences[uid]:
            for qid, _seq_id, y in group:
                item_totals[qid] += 1
                item_wins[qid] += y

    dev_y = [y for (_qid, y) in dev_eval_items]
    tuning_trace: list[dict] = []
    best_record = None
    best_model = None

    for l2 in RASCH_L2_GRID:
        b0, w_item = train_rasch_for_l2(item_totals, item_wins, fit_global_mean, l2)
        dev_preds = [safe_sigmoid(b0 + w_item.get(qid, 0.0)) for (qid, _y) in dev_eval_items]
        m = compute_metrics(dev_y, dev_preds, dev_eval_n_learners)
        rec = {
            "l2": l2,
            "dev_brier": m["brier"],
            "dev_auc": m["auc"],
        }
        tuning_trace.append(rec)
        if best_record is None or (
            (m["brier"], -m["auc"], -l2)
            < (best_record["dev_brier"], -best_record["dev_auc"], -best_record["l2"])
        ):
            best_record = rec
            best_model = {
                "name": "baseline_rasch_item_only",
                "l2": l2,
                "newton_iterations": RASCH_NEWTON_ITERS,
                "intercept": b0,
                "n_fit_items": len(w_item),
                "item_weights": w_item,
            }

    assert best_model is not None
    return best_model, tuning_trace


def extract_chronological_split_records(
    user_sequences: dict[str, list[tuple[object, list[tuple[str, str, int]]]]],
    split_users: set[str],
    fit_global_mean: float,
    qid_to_idx: dict[str, int],
    skill_to_idx: dict[str, int],
    eligible_only: bool,
) -> tuple[list[list[list[tuple[int, int, tuple[float, ...], int]]]], list[tuple[str, int]], int]:
    """Extract chronological prefix-only feature records per learner with strict assertions."""
    per_learner_groups: list[list[list[tuple[int, int, tuple[float, ...], int]]]] = []
    eval_items: list[tuple[str, int]] = []
    learners_with_eval = 0

    for uid in sorted(split_users):
        state = LearnerState(fit_global_mean)
        expected_prior = 0
        learner_groups: list[list[tuple[int, int, tuple[float, ...], int]]] = []
        had_eval = False

        for log_key, group in user_sequences[uid]:
            assert state.last_log_id is None or log_key > state.last_log_id, (
                "Chronological leakage check failed during feature extraction."
            )
            assert state.total_events == expected_prior

            include_group = (not eligible_only) or (state.total_events >= MIN_PRIOR_EVENTS)
            if include_group:
                group_records: list[tuple[int, int, tuple[float, ...], int]] = []
                for qid, seq_id, y in group:
                    feats = state.extract_dense_features(qid, seq_id)
                    q_idx = qid_to_idx.get(qid, -1)
                    s_idx = skill_to_idx.get(seq_id, -1)
                    group_records.append((q_idx, s_idx, feats, y))
                    if eligible_only:
                        eval_items.append((qid, y))
                        had_eval = True
                learner_groups.append(group_records)

            # Verify read-only feature extraction did not alter prefix state
            assert state.total_events == expected_prior

            # Update learner prefix state strictly AFTER extracting features for this tie group
            state.update_after_tie_group(log_key, group)
            expected_prior += len(group)
            assert state.total_events == expected_prior

        if had_eval:
            learners_with_eval += 1
        if learner_groups:
            per_learner_groups.append(learner_groups)

    return per_learner_groups, eval_items, learners_with_eval


def predict_candidate_records(
    per_learner_groups: list[list[list[tuple[int, int, tuple[float, ...], int]]]],
    b0: float,
    w_item: list[float],
    w_skill: list[float],
    w_dense: list[float],
) -> tuple[list[int], list[float]]:
    y_true: list[int] = []
    y_pred: list[float] = []
    n_dense = len(w_dense)

    for learner_groups in per_learner_groups:
        for group in learner_groups:
            for q_idx, s_idx, feats, y in group:
                z = b0
                if q_idx >= 0:
                    z += w_item[q_idx]
                if s_idx >= 0:
                    z += w_skill[s_idx]
                for j in range(n_dense):
                    z += w_dense[j] * feats[j]
                y_true.append(y)
                y_pred.append(safe_sigmoid(z))
    return y_true, y_pred


def fit_and_tune_candidate_online_kt(
    user_sequences: dict[str, list[tuple[object, list[tuple[str, str, int]]]]],
    fit_users: set[str],
    dev_users: set[str],
    fit_global_mean: float,
) -> tuple[dict, list[dict], list[tuple[str, int]], int]:
    # Build item and skill vocabularies strictly from FIT split only
    fit_qids_set: set[str] = set()
    fit_skills_set: set[str] = set()
    item_freq_map: dict[str, int] = collections.defaultdict(int)
    skill_freq_map: dict[str, int] = collections.defaultdict(int)
    n_fit_rows = 0

    for uid in sorted(fit_users):
        for _log_key, group in user_sequences[uid]:
            for qid, seq_id, _y in group:
                fit_qids_set.add(qid)
                fit_skills_set.add(seq_id)
                item_freq_map[qid] += 1
                skill_freq_map[seq_id] += 1
                n_fit_rows += 1

    fit_qids = sorted(fit_qids_set)
    fit_skills = sorted(fit_skills_set)
    qid_to_idx = {q: i for i, q in enumerate(fit_qids)}
    skill_to_idx = {s: i for i, s in enumerate(fit_skills)}

    item_freq = [item_freq_map[q] for q in fit_qids]
    skill_freq = [skill_freq_map[s] for s in fit_skills]

    fit_learner_groups, _unused_fit_eval, _unused_fit_learners = extract_chronological_split_records(
        user_sequences=user_sequences,
        split_users=fit_users,
        fit_global_mean=fit_global_mean,
        qid_to_idx=qid_to_idx,
        skill_to_idx=skill_to_idx,
        eligible_only=False,
    )
    dev_learner_groups, dev_eval_items, dev_eval_n_learners = extract_chronological_split_records(
        user_sequences=user_sequences,
        split_users=dev_users,
        fit_global_mean=fit_global_mean,
        qid_to_idx=qid_to_idx,
        skill_to_idx=skill_to_idx,
        eligible_only=True,
    )

    n_items = len(fit_qids)
    n_skills = len(fit_skills)
    n_dense = len(DENSE_FEATURE_NAMES)
    max_epochs = max(CANDIDATE_EPOCH_CHECKPOINTS)
    checkpoint_set = set(CANDIDATE_EPOCH_CHECKPOINTS)
    init_b0 = safe_logit(fit_global_mean)

    math_exp = math.exp
    math_sqrt = math.sqrt
    lr = CANDIDATE_LR

    tuning_trace: list[dict] = []
    best_record = None
    best_snapshot = None

    for l2 in CANDIDATE_L2_GRID:
        b0 = init_b0
        g2_b0 = 1.0
        w_item = [0.0] * n_items
        g2_item = [1.0] * n_items
        w_skill = [0.0] * n_skills
        g2_skill = [1.0] * n_skills
        w_dense = [0.0] * n_dense
        g2_dense = [1.0] * n_dense

        item_reg = [l2 / cnt for cnt in item_freq]
        skill_reg = [l2 / cnt for cnt in skill_freq]
        dense_reg = l2 / n_fit_rows

        learner_order = list(range(len(fit_learner_groups)))
        rng = random.Random(SPLIT_SEED_INT + int(round(l2 * 1000)))

        for epoch in range(1, max_epochs + 1):
            rng.shuffle(learner_order)
            for l_idx in learner_order:
                for group in fit_learner_groups[l_idx]:
                    if len(group) == 1:
                        q_idx, s_idx, feats, y = group[0]
                        z = b0 + w_item[q_idx] + w_skill[s_idx]
                        for j in range(n_dense):
                            z += w_dense[j] * feats[j]
                        if z >= 0.0:
                            p = 1.0 / (1.0 + math_exp(-z)) if z <= 60.0 else (1.0 - PROB_EPS)
                        else:
                            ez = math_exp(z) if z >= -60.0 else 0.0
                            p = ez / (1.0 + ez)
                        err = p - y

                        g2_b0 += err * err
                        b0 -= (lr / math_sqrt(g2_b0)) * err

                        r_q = item_reg[q_idx]
                        w_q = w_item[q_idx]
                        g_q = err + r_q * w_q
                        g2_q = g2_item[q_idx] + g_q * g_q
                        g2_item[q_idx] = g2_q
                        eta_q = lr / math_sqrt(g2_q)
                        w_item[q_idx] = (w_q - eta_q * err) / (1.0 + eta_q * r_q)

                        r_s = skill_reg[s_idx]
                        w_s = w_skill[s_idx]
                        g_s = err + r_s * w_s
                        g2_s = g2_skill[s_idx] + g_s * g_s
                        g2_skill[s_idx] = g2_s
                        eta_s = lr / math_sqrt(g2_s)
                        w_skill[s_idx] = (w_s - eta_s * err) / (1.0 + eta_s * r_s)

                        for j in range(n_dense):
                            xj = feats[j]
                            if xj != 0.0:
                                w_j = w_dense[j]
                                g_j = err * xj + dense_reg * w_j
                                g2_j = g2_dense[j] + g_j * g_j
                                g2_dense[j] = g2_j
                                eta_j = lr / math_sqrt(g2_j)
                                w_dense[j] = (w_j - eta_j * err * xj) / (1.0 + eta_j * dense_reg)
                            elif w_dense[j] != 0.0:
                                w_j = w_dense[j]
                                g_j = dense_reg * w_j
                                g2_j = g2_dense[j] + g_j * g_j
                                g2_dense[j] = g2_j
                                eta_j = lr / math_sqrt(g2_j)
                                w_dense[j] = w_j / (1.0 + eta_j * dense_reg)
                    else:
                        # Simultaneous tie group: accumulate gradients from pre-update weights
                        grad_b0 = 0.0
                        grad_item_acc: dict[int, float] = {}
                        cnt_item_acc: dict[int, int] = {}
                        grad_skill_acc: dict[int, float] = {}
                        cnt_skill_acc: dict[int, int] = {}
                        grad_dense_acc = [0.0] * n_dense
                        m_group = len(group)

                        for q_idx, s_idx, feats, y in group:
                            z = b0 + w_item[q_idx] + w_skill[s_idx]
                            for j in range(n_dense):
                                z += w_dense[j] * feats[j]
                            p = safe_sigmoid(z)
                            err = p - y
                            grad_b0 += err
                            grad_item_acc[q_idx] = grad_item_acc.get(q_idx, 0.0) + err
                            cnt_item_acc[q_idx] = cnt_item_acc.get(q_idx, 0) + 1
                            grad_skill_acc[s_idx] = grad_skill_acc.get(s_idx, 0.0) + err
                            cnt_skill_acc[s_idx] = cnt_skill_acc.get(s_idx, 0) + 1
                            for j in range(n_dense):
                                grad_dense_acc[j] += err * feats[j]

                        g2_b0 += grad_b0 * grad_b0
                        b0 -= (lr / math_sqrt(g2_b0)) * grad_b0

                        for q_idx, g_err in grad_item_acc.items():
                            r_q = item_reg[q_idx] * cnt_item_acc[q_idx]
                            w_q = w_item[q_idx]
                            g_q = g_err + r_q * w_q
                            g2_q = g2_item[q_idx] + g_q * g_q
                            g2_item[q_idx] = g2_q
                            eta_q = lr / math_sqrt(g2_q)
                            w_item[q_idx] = (w_q - eta_q * g_err) / (1.0 + eta_q * r_q)

                        for s_idx, g_err in grad_skill_acc.items():
                            r_s = skill_reg[s_idx] * cnt_skill_acc[s_idx]
                            w_s = w_skill[s_idx]
                            g_s = g_err + r_s * w_s
                            g2_s = g2_skill[s_idx] + g_s * g_s
                            g2_skill[s_idx] = g2_s
                            eta_s = lr / math_sqrt(g2_s)
                            w_skill[s_idx] = (w_s - eta_s * g_err) / (1.0 + eta_s * r_s)

                        r_d = dense_reg * m_group
                        for j in range(n_dense):
                            g_err = grad_dense_acc[j]
                            w_j = w_dense[j]
                            g_j = g_err + r_d * w_j
                            g2_j = g2_dense[j] + g_j * g_j
                            g2_dense[j] = g2_j
                            eta_j = lr / math_sqrt(g2_j)
                            w_dense[j] = (w_j - eta_j * g_err) / (1.0 + eta_j * r_d)

            if epoch in checkpoint_set:
                assert math.isfinite(b0), "Non-finite candidate intercept."
                for val in w_item:
                    assert math.isfinite(val), "Non-finite candidate item weight."
                for val in w_skill:
                    assert math.isfinite(val), "Non-finite candidate skill weight."
                for val in w_dense:
                    assert math.isfinite(val), "Non-finite candidate dense weight."

                dev_y, dev_preds = predict_candidate_records(
                    dev_learner_groups, b0, w_item, w_skill, w_dense
                )
                dev_m = compute_metrics(dev_y, dev_preds, dev_eval_n_learners)
                rec = {
                    "l2": l2,
                    "epochs": epoch,
                    "dev_brier": dev_m["brier"],
                    "dev_auc": dev_m["auc"],
                }
                tuning_trace.append(rec)
                if best_record is None or (
                    (dev_m["brier"], -dev_m["auc"], -l2, epoch)
                    < (
                        best_record["dev_brier"],
                        -best_record["dev_auc"],
                        -best_record["l2"],
                        best_record["epochs"],
                    )
                ):
                    best_record = rec
                    best_snapshot = (
                        b0,
                        list(w_item),
                        list(w_skill),
                        list(w_dense),
                        l2,
                        epoch,
                        dev_m["brier"],
                        dev_m["auc"],
                    )

    assert best_snapshot is not None
    b0_best, w_item_best, w_skill_best, w_dense_best, best_l2, best_epochs, best_dev_brier, best_dev_auc = best_snapshot

    candidate_model = {
        "name": "candidate_online_logistic_kt",
        "hyperparameters": {
            "l2": best_l2,
            "epochs": best_epochs,
            "learning_rate": CANDIDATE_LR,
            "ewma_alpha_skill": EWMA_ALPHA_SKILL,
            "ewma_alpha_user": EWMA_ALPHA_USER,
            "optimizer": "online_adagrad_proximal_l2",
            "fit_shuffle_seed": SPLIT_SEED_INT,
        },
        "fit_global_mean": fit_global_mean,
        "intercept": b0_best,
        "dense_feature_names": list(DENSE_FEATURE_NAMES),
        "dense_weights": {
            name: w_dense_best[i] for i, name in enumerate(DENSE_FEATURE_NAMES)
        },
        "item_weights": {fit_qids[i]: w_item_best[i] for i in range(n_items)},
        "skill_weights": {fit_skills[i]: w_skill_best[i] for i in range(n_skills)},
        "tuning_dev_brier": best_dev_brier,
        "tuning_dev_auc": best_dev_auc,
    }
    return candidate_model, tuning_trace, dev_eval_items, dev_eval_n_learners


def predict_tie_group_all_models(
    group_inputs: list[tuple[str, str]],
    state: LearnerState,
    skill_rule: dict,
    two_wrong_rule: dict,
    rasch_model: dict,
    candidate_model: dict,
) -> tuple[list[float], list[float], list[float], list[float]]:
    """Predict all 4 models using strictly current (qid, sequence_id) and read-only prefix state."""
    p_skill_list: list[float] = []
    p_two_wrong_list: list[float] = []
    p_rasch_list: list[float] = []
    p_cand_list: list[float] = []

    skill_probs = skill_rule["skill_probs"]
    skill_fallback = skill_rule["fallback_prob_fit_global_mean"]

    is_two_wrong = state.wrong_streak >= 2
    p_two_wrong_val = (
        two_wrong_rule["prob_if_two_consecutive_wrong"]
        if is_two_wrong
        else two_wrong_rule["prob_otherwise"]
    )

    rasch_b0 = rasch_model["intercept"]
    rasch_items = rasch_model["item_weights"]

    cand_b0 = candidate_model["intercept"]
    cand_items = candidate_model["item_weights"]
    cand_skills = candidate_model["skill_weights"]
    cand_dense_list = [
        candidate_model["dense_weights"][name] for name in candidate_model["dense_feature_names"]
    ]
    n_dense = len(cand_dense_list)

    for qid, seq_id in group_inputs:
        p_s = clamp_prob(skill_probs.get(seq_id, skill_fallback))
        p_tw = clamp_prob(p_two_wrong_val)
        p_r = safe_sigmoid(rasch_b0 + rasch_items.get(qid, 0.0))

        feats = state.extract_dense_features(qid, seq_id)
        z_c = cand_b0 + cand_items.get(qid, 0.0) + cand_skills.get(seq_id, 0.0)
        for j in range(n_dense):
            z_c += cand_dense_list[j] * feats[j]
        p_c = safe_sigmoid(z_c)

        for p_val in (p_s, p_tw, p_r, p_c):
            assert math.isfinite(p_val) and 0.0 <= p_val <= 1.0

        p_skill_list.append(p_s)
        p_two_wrong_list.append(p_tw)
        p_rasch_list.append(p_r)
        p_cand_list.append(p_c)

    return p_skill_list, p_two_wrong_list, p_rasch_list, p_cand_list


def evaluate_split_online(
    split_name: str,
    user_sequences: dict[str, list[tuple[object, list[tuple[str, str, int]]]]],
    split_users: set[str],
    fit_global_mean: float,
    skill_rule: dict,
    two_wrong_rule: dict,
    rasch_model: dict,
    candidate_model: dict,
) -> dict:
    """Independent end-to-end online prefix-only evaluation for all 4 algorithms."""
    y_true: list[int] = []
    preds_skill: list[float] = []
    preds_two_wrong: list[float] = []
    preds_rasch: list[float] = []
    preds_cand: list[float] = []

    total_split_rows = 0
    excluded_short_prefix_rows = 0
    evaluated_rows = 0
    evaluated_learners = 0
    evaluated_rows_with_prior_skill = 0
    evaluated_rows_with_prior_two_wrong = 0
    evaluated_row_keys_check: list[tuple[int, str, str, int]] = []

    for u_ord, uid in enumerate(sorted(split_users)):
        state = LearnerState(fit_global_mean)
        expected_prior = 0
        learner_had_eval = False

        for log_key, group in user_sequences[uid]:
            # Strict chronological leakage assertions BEFORE prediction
            assert state.last_log_id is None or log_key > state.last_log_id, (
                f"Chronological leakage in {split_name}: log_id did not strictly advance."
            )
            assert state.total_events == expected_prior, (
                f"Chronological leakage in {split_name}: state count mismatch before prediction."
            )
            assert state.total_events == state.total_wins + state.total_fails

            total_split_rows += len(group)

            if state.total_events < MIN_PRIOR_EVENTS:
                excluded_short_prefix_rows += len(group)
            else:
                learner_had_eval = True
                # Strip targets before passing to predictor to structurally block target leakage
                group_inputs = [(qid, seq_id) for (qid, seq_id, _y) in group]
                ps, ptw, pr, pc = predict_tie_group_all_models(
                    group_inputs=group_inputs,
                    state=state,
                    skill_rule=skill_rule,
                    two_wrong_rule=two_wrong_rule,
                    rasch_model=rasch_model,
                    candidate_model=candidate_model,
                )
                # Confirm predictor did not mutate prefix state
                assert state.total_events == expected_prior, (
                    f"Prefix state mutated during prediction on {split_name}."
                )

                is_tw = state.wrong_streak >= 2
                for idx_in_grp, (qid, seq_id, y) in enumerate(group):
                    y_true.append(y)
                    preds_skill.append(ps[idx_in_grp])
                    preds_two_wrong.append(ptw[idx_in_grp])
                    preds_rasch.append(pr[idx_in_grp])
                    preds_cand.append(pc[idx_in_grp])
                    evaluated_rows += 1
                    if seq_id in state.skill_stats:
                        evaluated_rows_with_prior_skill += 1
                    if is_tw:
                        evaluated_rows_with_prior_two_wrong += 1
                    evaluated_row_keys_check.append((u_ord, qid, seq_id, y))

            # Update learner prefix state strictly AFTER actual targets are revealed
            state.update_after_tie_group(log_key, group)
            expected_prior += len(group)
            assert state.total_events == expected_prior, (
                f"State count mismatch after update on {split_name}."
            )

        if learner_had_eval:
            evaluated_learners += 1

    # Assert identical evaluation row set length across all 4 algorithms
    assert (
        len(y_true)
        == len(preds_skill)
        == len(preds_two_wrong)
        == len(preds_rasch)
        == len(preds_cand)
        == evaluated_rows
        == len(evaluated_row_keys_check)
    ), f"Algorithms were not evaluated on an identical row set in {split_name}."
    assert total_split_rows == excluded_short_prefix_rows + evaluated_rows

    models_metrics = {
        "rule_fit_skill_mean": compute_metrics(y_true, preds_skill, evaluated_learners),
        "rule_two_consecutive_wrong": compute_metrics(y_true, preds_two_wrong, evaluated_learners),
        "baseline_rasch_item_only": compute_metrics(y_true, preds_rasch, evaluated_learners),
        "candidate_online_logistic_kt": compute_metrics(y_true, preds_cand, evaluated_learners),
    }

    return {
        "evaluation_scope": "source_domain_exploratory_only",
        "is_fresh_independent_product_test": False,
        "split_row_accounting": {
            "total_valid_rows": total_split_rows,
            "excluded_insufficient_prefix_rows": excluded_short_prefix_rows,
            "evaluated_rows": evaluated_rows,
            "evaluated_learners": evaluated_learners,
            "min_prior_events_required": MIN_PRIOR_EVENTS,
            "evaluated_rows_with_prior_learner_skill_history": evaluated_rows_with_prior_skill,
            "evaluated_rows_with_two_consecutive_wrong_prior": evaluated_rows_with_prior_two_wrong,
            "identical_row_set_across_all_algorithms": True,
        },
        "models": models_metrics,
    }


def evaluate_gates(split_eval: dict) -> dict:
    models = split_eval["models"]
    cand = models["candidate_online_logistic_kt"]
    rasch = models["baseline_rasch_item_only"]
    rule_skill = models["rule_fit_skill_mean"]
    rule_tw = models["rule_two_consecutive_wrong"]

    auc_ge_gate = cand["auc"] >= AUC_GATE_THRESHOLD
    brier_beats_skill = cand["brier"] < rule_skill["brier"]
    brier_beats_tw = cand["brier"] < rule_tw["brier"]
    brier_beats_both_rules = brier_beats_skill and brier_beats_tw
    brier_beats_rasch = cand["brier"] < rasch["brier"]
    auc_not_worse_rasch = cand["auc"] >= rasch["auc"]
    beats_rasch = brier_beats_rasch and auc_not_worse_rasch
    all_gates_passed = auc_ge_gate and brier_beats_both_rules and beats_rasch

    return {
        "auc_threshold": AUC_GATE_THRESHOLD,
        "candidate_auc_ge_0_72": auc_ge_gate,
        "candidate_brier_strictly_beats_rule_fit_skill_mean": brier_beats_skill,
        "candidate_brier_strictly_beats_rule_two_consecutive_wrong": brier_beats_tw,
        "candidate_brier_strictly_beats_both_rules": brier_beats_both_rules,
        "candidate_vs_rasch": {
            "candidate_auc_minus_rasch_auc": cand["auc"] - rasch["auc"],
            "candidate_brier_minus_rasch_brier": cand["brier"] - rasch["brier"],
            "brier_strictly_beats_rasch": brier_beats_rasch,
            "auc_not_worse_than_rasch": auc_not_worse_rasch,
            "beats_rasch_criterion": beats_rasch,
        },
        "all_gates_passed": all_gates_passed,
    }


def assert_all_numbers_finite(obj: object) -> None:
    if isinstance(obj, float):
        assert math.isfinite(obj), f"Non-finite float found in output payload: {obj!r}"
    elif isinstance(obj, dict):
        for v in obj.values():
            assert_all_numbers_finite(v)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            assert_all_numbers_finite(v)


def main() -> int:
    user_sequences, data_audit = load_and_validate_dataset(INPUT_CSV_PATH)
    fit_users, dev_users, test_users, split_manifest = split_learners_deterministic(
        list(user_sequences.keys()), SPLIT_SEED_STR
    )

    # Secondary learner-overlap assertion directly from partitioned sequence dictionaries
    fit_seen = {u for u in user_sequences if u in fit_users}
    dev_seen = {u for u in user_sequences if u in dev_users}
    test_seen = {u for u in user_sequences if u in test_users}
    assert fit_seen.isdisjoint(dev_seen)
    assert fit_seen.isdisjoint(test_seen)
    assert dev_seen.isdisjoint(test_seen)
    assert len(fit_seen) + len(dev_seen) + len(test_seen) == len(user_sequences)

    # Fit rule baselines strictly on FIT learners
    fit_global_mean, skill_rule, two_wrong_rule, fit_summary = fit_rule_baselines(
        user_sequences, fit_users
    )

    # Fit and tune NEW candidate model strictly on FIT (tuning L2/epochs ONLY on DEV)
    candidate_model, candidate_tuning_trace, dev_eval_items, dev_eval_n_learners = (
        fit_and_tune_candidate_online_kt(
            user_sequences=user_sequences,
            fit_users=fit_users,
            dev_users=dev_users,
            fit_global_mean=fit_global_mean,
        )
    )

    # Fit and tune Rasch item-only strong baseline on IDENTICAL FIT rows (tuning L2 ONLY on DEV)
    rasch_model, rasch_tuning_trace = fit_and_tune_rasch(
        user_sequences=user_sequences,
        fit_users=fit_users,
        dev_eval_items=dev_eval_items,
        dev_eval_n_learners=dev_eval_n_learners,
        fit_global_mean=fit_global_mean,
    )

    # Freeze all parameters and run independent end-to-end online prefix-only evaluation on DEV and TEST
    dev_eval = evaluate_split_online(
        split_name="dev",
        user_sequences=user_sequences,
        split_users=dev_users,
        fit_global_mean=fit_global_mean,
        skill_rule=skill_rule,
        two_wrong_rule=two_wrong_rule,
        rasch_model=rasch_model,
        candidate_model=candidate_model,
    )
    test_eval = evaluate_split_online(
        split_name="test",
        user_sequences=user_sequences,
        split_users=test_users,
        fit_global_mean=fit_global_mean,
        skill_rule=skill_rule,
        two_wrong_rule=two_wrong_rule,
        rasch_model=rasch_model,
        candidate_model=candidate_model,
    )

    # Consistency check: independent online dev evaluation must match frozen dev tuning snapshot
    dev_cand_metrics = dev_eval["models"]["candidate_online_logistic_kt"]
    assert abs(dev_cand_metrics["brier"] - candidate_model["tuning_dev_brier"]) < 1e-12, (
        "Online dev Brier diverged from dev-tuned frozen model."
    )
    assert abs(dev_cand_metrics["auc"] - candidate_model["tuning_dev_auc"]) < 1e-12, (
        "Online dev AUC diverged from dev-tuned frozen model."
    )

    dev_gates = evaluate_gates(dev_eval)
    test_gates = evaluate_gates(test_eval)

    beats_rasch_dev = dev_gates["candidate_vs_rasch"]["beats_rasch_criterion"]
    beats_rasch_test = test_gates["candidate_vs_rasch"]["beats_rasch_criterion"]

    not_selected_reasons: list[str] = []
    if not dev_gates["candidate_auc_ge_0_72"]:
        not_selected_reasons.append("dev_auc_below_0_72")
    if not dev_gates["candidate_brier_strictly_beats_both_rules"]:
        not_selected_reasons.append("dev_brier_failed_rule_baselines")
    if not beats_rasch_dev:
        not_selected_reasons.append("lost_to_rasch_on_dev")
    if not test_gates["candidate_auc_ge_0_72"]:
        not_selected_reasons.append("test_auc_below_0_72")
    if not test_gates["candidate_brier_strictly_beats_both_rules"]:
        not_selected_reasons.append("test_brier_failed_rule_baselines")
    if not beats_rasch_test:
        not_selected_reasons.append("lost_to_rasch_on_test")

    selected = len(not_selected_reasons) == 0
    selection_label = (
        "selected_source_domain_exploratory_only" if selected else "not_selected"
    )

    # Export full candidate weights ONLY if candidate strictly beats Rasch on Brier and AUC is not worse
    export_full_weights = bool(beats_rasch_dev and beats_rasch_test and selected)

    generated_at_utc = datetime.datetime.now(datetime.timezone.utc).isoformat()

    metrics_payload = {
        "schema_version": "m2-v2-source-domain-exploratory",
        "generated_at_utc": generated_at_utc,
        "evaluation_scope": "source_domain_exploratory_only",
        "is_fresh_independent_product_test": False,
        "dataset_previously_examined": True,
        "deployment_ready": False,
        "attribution": ATTRIBUTION_INFO,
        "caveats": CAVEATS_LIST,
        "data_audit": data_audit,
        "split_manifest": split_manifest,
        "fit_summary": fit_summary,
        "baselines_specification": {
            "rule_fit_skill_mean": {
                "smoothing_prior_strength": skill_rule["smoothing_prior_strength"],
                "fallback_prob_fit_global_mean": skill_rule["fallback_prob_fit_global_mean"],
                "n_fit_skills": skill_rule["n_fit_skills"],
            },
            "rule_two_consecutive_wrong": {
                "min_prior_events": two_wrong_rule["min_prior_events"],
                "smoothing_prior_strength": two_wrong_rule["smoothing_prior_strength"],
                "smoothing_prior_mean_fit_eligible": two_wrong_rule[
                    "smoothing_prior_mean_fit_eligible"
                ],
                "prob_if_two_consecutive_wrong": two_wrong_rule[
                    "prob_if_two_consecutive_wrong"
                ],
                "prob_otherwise": two_wrong_rule["prob_otherwise"],
                "fit_eligible_counts": two_wrong_rule["fit_eligible_counts"],
            },
            "baseline_rasch_item_only": {
                "selected_l2_on_dev": rasch_model["l2"],
                "newton_iterations": rasch_model["newton_iterations"],
                "n_fit_items": rasch_model["n_fit_items"],
                "dev_tuning_trace": rasch_tuning_trace,
            },
        },
        "candidate_specification": {
            "model_name": candidate_model["name"],
            "model_family": "regularized_online_logistic_knowledge_tracing",
            "selected_hyperparameters_on_dev": candidate_model["hyperparameters"],
            "dense_feature_names": candidate_model["dense_feature_names"],
            "n_fit_items": len(candidate_model["item_weights"]),
            "n_fit_skills": len(candidate_model["skill_weights"]),
            "dev_tuning_trace": candidate_tuning_trace,
        },
        "evaluations": {
            "dev": dev_eval,
            "test": test_eval,
        },
        "gates": {
            "dev": dev_gates,
            "test": test_gates,
        },
        "selection": {
            "status": selection_label,
            "selected": selected,
            "not_selected_reasons": not_selected_reasons,
            "beats_rasch_dev": beats_rasch_dev,
            "beats_rasch_test": beats_rasch_test,
            "full_candidate_weights_exported": export_full_weights,
            "deployment_approved": False,
        },
        "assertions_verified": {
            "disjoint_learner_splits": True,
            "no_chronological_leakage": True,
            "numeric_finiteness": True,
            "probability_bounds_0_1": True,
            "identical_eval_row_set_across_models": True,
        },
    }

    candidate_payload = {
        "schema_version": "m2-v2-candidate-recipe-source-domain-exploratory",
        "generated_at_utc": generated_at_utc,
        "evaluation_scope": "source_domain_exploratory_only",
        "is_fresh_independent_product_test": False,
        "deployment_ready": False,
        "source_domain_only_never_deployment": True,
        "attribution": ATTRIBUTION_INFO,
        "caveats": CAVEATS_LIST,
        "split_manifest_combined_sha256": split_manifest["manifest_hashes_sha256"]["combined"],
        "selection_status": selection_label,
        "selected": selected,
        "not_selected_reasons": not_selected_reasons,
        "weights_exported": export_full_weights,
        "recipe": {
            "model_name": candidate_model["name"],
            "model_family": "regularized_online_logistic_knowledge_tracing",
            "hyperparameters": candidate_model["hyperparameters"],
            "fit_global_mean": candidate_model["fit_global_mean"],
            "min_prior_events_for_evaluation": MIN_PRIOR_EVENTS,
            "dense_feature_names": candidate_model["dense_feature_names"],
            "n_fit_items": len(candidate_model["item_weights"]),
            "n_fit_skills": len(candidate_model["skill_weights"]),
            "log_id_policy": "validated_order_key_only_never_elapsed_duration",
            "simultaneous_tie_policy": "group_before_outcome_update",
        },
        "weights": (
            {
                "intercept": candidate_model["intercept"],
                "dense_weights": candidate_model["dense_weights"],
                "item_weights": candidate_model["item_weights"],
                "skill_weights": candidate_model["skill_weights"],
            }
            if export_full_weights
            else None
        ),
    }

    assert_all_numbers_finite(metrics_payload)
    assert_all_numbers_finite(candidate_payload)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    METRICS_OUTPUT_PATH.write_text(
        json.dumps(metrics_payload, indent=2, sort_keys=True, allow_nan=False) + "\n",
        encoding="utf-8",
    )
    CANDIDATE_OUTPUT_PATH.write_text(
        json.dumps(candidate_payload, indent=2, sort_keys=True, allow_nan=False) + "\n",
        encoding="utf-8",
    )

    summary = {
        "evaluation_scope": "source_domain_exploratory_only",
        "selection_status": selection_label,
        "weights_exported": export_full_weights,
        "dev_candidate_auc": dev_eval["models"]["candidate_online_logistic_kt"]["auc"],
        "dev_candidate_brier": dev_eval["models"]["candidate_online_logistic_kt"]["brier"],
        "dev_rasch_auc": dev_eval["models"]["baseline_rasch_item_only"]["auc"],
        "dev_rasch_brier": dev_eval["models"]["baseline_rasch_item_only"]["brier"],
        "test_candidate_auc": test_eval["models"]["candidate_online_logistic_kt"]["auc"],
        "test_candidate_brier": test_eval["models"]["candidate_online_logistic_kt"]["brier"],
        "test_rasch_auc": test_eval["models"]["baseline_rasch_item_only"]["auc"],
        "test_rasch_brier": test_eval["models"]["baseline_rasch_item_only"]["brier"],
        "outputs": [str(METRICS_OUTPUT_PATH), str(CANDIDATE_OUTPUT_PATH)],
    }
    sys.stdout.write(json.dumps(summary, indent=2, sort_keys=True, allow_nan=False) + "\n")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        sys.stderr.write(f"ERROR: {exc}\n")
        raise SystemExit(1)