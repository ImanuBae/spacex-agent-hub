#!/usr/bin/env python3
"""Pre-registered FIT-only M1 Vietnamese BIO structured perceptron diagnostic.

Scope notice:
- Operates strictly on the pinned synthetic FIT dataset (fit.jsonl, 157 rows)
  or an in-memory --self-test mode with zero filesystem access.
- Never accesses or scores any holdout, DEV, production, or external dataset.
- Never exports model weights and never writes to the filesystem.
- Diagnostic mechanism comparison only; never asserts production readiness.
"""

import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import random
import sys
import unicodedata

EXPECTED_FIT_BASENAME = "fit.jsonl"
EXPECTED_FIT_SHA256 = "dba00d56e24a76b6c9f3507ce2d4655ae0c392b268d7db5a2f5dc7ad5e2fd590"
EXPECTED_FIT_ROWS = 157

SEED = 20261226
SEED_STR = "20261226"
NUM_FOLDS = 5
NUM_EPOCHS = 6

F1_MIN_IMPROVEMENT = 0.03
PRECISION_MAX_DROP = 0.03

LABELS: tuple[str, ...] = (
    "GOAL",
    "KNOWN_SKILL",
    "MISSING_SKILL",
    "REFUSED",
    "MODE",
    "AVAILABILITY",
    "BRANCH",
    "LANGUAGE",
    "BACKGROUND",
    "LEVEL",
)
VALID_LABELS: set[str] = set(LABELS)
NUM_LABELS = len(LABELS)

# Tag index ordering enforces deterministic tie-breaking: O (0) < B-* (1..10) < I-* (11..20)
ID_TO_TAG: tuple[str, ...] = (
    ("O",)
    + tuple(f"B-{label}" for label in LABELS)
    + tuple(f"I-{label}" for label in LABELS)
)
TAG_TO_ID: dict[str, int] = {tag: idx for idx, tag in enumerate(ID_TO_TAG)}
NUM_TAGS = len(ID_TO_TAG)
LEGAL_START_END = 1 + NUM_LABELS  # O and B-* are indices 0..10

REQUIRED_ROW_KEYS: set[str] = {
    "id",
    "family_id",
    "split",
    "text",
    "spans",
    "is_no_slot",
}
REQUIRED_SPAN_KEYS: set[str] = {"start", "end", "label", "text"}


def is_nfc(text: str) -> bool:
    return unicodedata.is_normalized("NFC", text)


def validate_fit_path(raw_arg: str) -> Path:
    if raw_arg != EXPECTED_FIT_BASENAME:
        raise ValueError(
            f"Only exact relative basename {EXPECTED_FIT_BASENAME!r} is allowed for --fit; "
            f"got {raw_arg!r}"
        )
    path = Path(raw_arg)
    if path.is_absolute() or path.parts != (EXPECTED_FIT_BASENAME,):
        raise ValueError(
            f"--fit must be relative exact basename {EXPECTED_FIT_BASENAME!r}; got {raw_arg!r}"
        )
    return path


def parse_and_validate_jsonl_bytes(
    raw_bytes: bytes,
    expected_row_count: int | None = None,
) -> list[dict[str, object]]:
    try:
        decoded = raw_bytes.decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise ValueError(f"Strict UTF-8 decode failed: {exc}") from exc

    lines = decoded.splitlines()
    if not lines:
        raise ValueError("JSONL input is empty")

    rows: list[dict[str, object]] = []
    seen_ids: set[str] = set()

    for line_no, raw_line in enumerate(lines, start=1):
        if not raw_line.strip():
            raise ValueError(f"Empty JSONL line at line {line_no}")
        if not is_nfc(raw_line):
            raise ValueError(f"Non-NFC Unicode sequence on raw line {line_no}")
        try:
            obj = json.loads(raw_line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON at line {line_no}: {exc}") from exc
        if not isinstance(obj, dict):
            raise ValueError(f"Row at line {line_no} must be a JSON object")

        missing_keys = REQUIRED_ROW_KEYS - set(obj.keys())
        if missing_keys:
            raise ValueError(
                f"Row at line {line_no} missing required keys: {sorted(missing_keys)}"
            )

        row_id = obj["id"]
        family_id = obj["family_id"]
        split = obj["split"]
        text = obj["text"]
        spans = obj["spans"]
        is_no_slot = obj["is_no_slot"]

        if not isinstance(row_id, str) or not row_id:
            raise ValueError(f"Row at line {line_no} has invalid 'id'")
        if not is_nfc(row_id):
            raise ValueError(f"Row {row_id!r} has non-NFC 'id'")
        if row_id in seen_ids:
            raise ValueError(f"Duplicate row id {row_id!r} at line {line_no}")
        seen_ids.add(row_id)

        if not isinstance(family_id, str) or not family_id:
            raise ValueError(f"Row {row_id!r} has invalid 'family_id'")
        if not is_nfc(family_id):
            raise ValueError(f"Row {row_id!r} has non-NFC 'family_id'")

        if split != "fit":
            raise ValueError(
                f"Row {row_id!r} has forbidden split {split!r}; only 'fit' is permitted"
            )

        if not isinstance(text, str) or not text:
            raise ValueError(f"Row {row_id!r} has invalid or empty 'text'")
        if not is_nfc(text):
            raise ValueError(f"Row {row_id!r} has non-NFC 'text'")

        if not isinstance(is_no_slot, bool):
            raise ValueError(f"Row {row_id!r} has non-boolean 'is_no_slot'")

        if not isinstance(spans, list):
            raise ValueError(f"Row {row_id!r} has non-list 'spans'")

        if is_no_slot and len(spans) != 0:
            raise ValueError(
                f"Row {row_id!r} violates no-slot consistency: is_no_slot=True with {len(spans)} spans"
            )
        if (not is_no_slot) and len(spans) == 0:
            raise ValueError(
                f"Row {row_id!r} violates no-slot consistency: is_no_slot=False with 0 spans"
            )

        validated_spans: list[dict[str, object]] = []
        text_len = len(text)
        for sp_idx, sp in enumerate(spans):
            if not isinstance(sp, dict):
                raise ValueError(f"Row {row_id!r} span #{sp_idx} is not an object")
            missing_sp = REQUIRED_SPAN_KEYS - set(sp.keys())
            if missing_sp:
                raise ValueError(
                    f"Row {row_id!r} span #{sp_idx} missing keys: {sorted(missing_sp)}"
                )
            start = sp["start"]
            end = sp["end"]
            label = sp["label"]
            sp_text = sp["text"]

            if not isinstance(start, int) or isinstance(start, bool):
                raise ValueError(f"Row {row_id!r} span #{sp_idx} has invalid 'start'")
            if not isinstance(end, int) or isinstance(end, bool):
                raise ValueError(f"Row {row_id!r} span #{sp_idx} has invalid 'end'")
            if not (0 <= start < end <= text_len):
                raise ValueError(
                    f"Row {row_id!r} span #{sp_idx} offsets ({start}, {end}) out of bounds for len={text_len}"
                )
            if not isinstance(label, str) or label not in VALID_LABELS:
                raise ValueError(
                    f"Row {row_id!r} span #{sp_idx} has invalid label {label!r}"
                )
            if not isinstance(sp_text, str) or not is_nfc(sp_text):
                raise ValueError(f"Row {row_id!r} span #{sp_idx} has invalid or non-NFC 'text'")
            if text[start:end] != sp_text:
                raise ValueError(
                    f"Row {row_id!r} span #{sp_idx} offset mismatch: "
                    f"text[{start}:{end}]={text[start:end]!r} != {sp_text!r}"
                )
            validated_spans.append(
                {"start": start, "end": end, "label": label, "text": sp_text}
            )

        validated_spans.sort(key=lambda s: (int(s["start"]), int(s["end"])))
        for idx in range(1, len(validated_spans)):
            prev_end = int(validated_spans[idx - 1]["end"])
            curr_start = int(validated_spans[idx]["start"])
            if curr_start < prev_end:
                raise ValueError(
                    f"Row {row_id!r} has overlapping spans: "
                    f"{validated_spans[idx - 1]!r} and {validated_spans[idx]!r}"
                )

        rows.append(
            {
                "id": row_id,
                "family_id": family_id,
                "split": split,
                "text": text,
                "spans": validated_spans,
                "is_no_slot": is_no_slot,
            }
        )

    if expected_row_count is not None and len(rows) != expected_row_count:
        raise ValueError(
            f"Expected exactly {expected_row_count} rows, found {len(rows)}"
        )

    return rows


def tokenize_with_offsets(text: str) -> list[tuple[str, int, int, str]]:
    """Tokenize Unicode letters/marks, numbers separately, and single-char punctuation."""
    tokens: list[tuple[str, int, int, str]] = []
    n = len(text)
    i = 0
    while i < n:
        ch = text[i]
        cat0 = unicodedata.category(ch)[0]
        if cat0 == "Z" or ch.isspace():
            i += 1
            continue
        if cat0 in ("L", "M"):
            j = i + 1
            while j < n and unicodedata.category(text[j])[0] in ("L", "M"):
                j += 1
            tokens.append((text[i:j], i, j, "WORD"))
            i = j
        elif cat0 == "N":
            j = i + 1
            while j < n and unicodedata.category(text[j])[0] == "N":
                j += 1
            tokens.append((text[i:j], i, j, "NUM"))
            i = j
        else:
            tokens.append((ch, i, i + 1, "PUNCT"))
            i += 1
    return tokens


def is_legal_bio_sequence(tag_ids: list[int]) -> bool:
    if not tag_ids:
        return True
    first = tag_ids[0]
    if not (0 <= first < LEGAL_START_END):
        return False
    prev = first
    for curr in tag_ids[1:]:
        if not (0 <= curr < NUM_TAGS):
            return False
        if curr >= LEGAL_START_END:
            b_equiv = curr - NUM_LABELS
            if prev != b_equiv and prev != curr:
                return False
        prev = curr
    return True


def align_spans_to_bio(
    tokens: list[tuple[str, int, int, str]],
    spans: list[dict[str, object]],
) -> tuple[list[int], list[dict[str, object]], list[dict[str, object]], int]:
    """Align gold character spans to exact token boundaries; never emit partial labels."""
    start_to_idx = {tok[1]: idx for idx, tok in enumerate(tokens)}
    end_to_idx = {tok[2]: idx for idx, tok in enumerate(tokens)}

    tags = [0] * len(tokens)
    aligned: list[dict[str, object]] = []
    unaligned: list[dict[str, object]] = []
    punct_aligned_count = 0

    for sp in spans:
        s_start = int(sp["start"])
        s_end = int(sp["end"])
        label = str(sp["label"])
        sp_text = str(sp["text"])
        if label not in VALID_LABELS:
            raise ValueError(f"Invalid label during alignment: {label!r}")

        ti = start_to_idx.get(s_start)
        tj = end_to_idx.get(s_end)
        if ti is None or tj is None or ti > tj:
            unaligned.append(
                {
                    "start": s_start,
                    "end": s_end,
                    "label": label,
                    "text": sp_text,
                }
            )
            continue

        if any(tags[k] != 0 for k in range(ti, tj + 1)):
            raise ValueError(f"Overlapping token alignment for span {sp!r}")

        b_id = TAG_TO_ID[f"B-{label}"]
        i_id = TAG_TO_ID[f"I-{label}"]
        tags[ti] = b_id
        for k in range(ti + 1, tj + 1):
            tags[k] = i_id

        has_punct = any(tokens[k][3] == "PUNCT" for k in range(ti, tj + 1))
        if has_punct:
            punct_aligned_count += 1

        aligned.append(
            {
                "start": s_start,
                "end": s_end,
                "label": label,
                "token_start": ti,
                "token_end": tj + 1,
                "token_len": tj - ti + 1,
                "char_len": s_end - s_start,
                "has_punct": has_punct,
            }
        )

    if not is_legal_bio_sequence(tags):
        raise AssertionError("Aligned gold BIO sequence failed legality check")

    return tags, aligned, unaligned, punct_aligned_count


def decode_bio_to_spans(
    tokens: list[tuple[str, int, int, str]],
    tag_ids: list[int],
) -> list[tuple[int, int, str]]:
    if len(tokens) != len(tag_ids):
        raise ValueError("Token and tag lengths do not match")
    if not is_legal_bio_sequence(tag_ids):
        raise ValueError("Cannot decode illegal BIO tag sequence")

    spans: list[tuple[int, int, str]] = []
    cur_label: str | None = None
    cur_start = -1
    cur_end = -1

    for (_, start, end, _), tid in zip(tokens, tag_ids):
        if tid == 0:
            if cur_label is not None:
                spans.append((cur_start, cur_end, cur_label))
                cur_label = None
        elif tid < LEGAL_START_END:
            if cur_label is not None:
                spans.append((cur_start, cur_end, cur_label))
            cur_label = LABELS[tid - 1]
            cur_start = start
            cur_end = end
        else:
            cur_end = end

    if cur_label is not None:
        spans.append((cur_start, cur_end, cur_label))

    return spans


def word_shape(token: str) -> tuple[str, str]:
    chars: list[str] = []
    for ch in token:
        cat = unicodedata.category(ch)
        cat0 = cat[0]
        if cat in ("Lu", "Lt"):
            chars.append("X")
        elif cat0 == "L":
            chars.append("x")
        elif cat0 == "M":
            if not chars:
                chars.append("x")
        elif cat0 == "N":
            chars.append("d")
        else:
            chars.append(ch)
    shape = "".join(chars)
    collapsed: list[str] = []
    for ch in shape:
        if not collapsed or collapsed[-1] != ch:
            collapsed.append(ch)
    return shape, "".join(collapsed)


def length_bucket(n: int) -> str:
    if n <= 1:
        return "1"
    if n == 2:
        return "2"
    if n == 3:
        return "3"
    if n <= 6:
        return "4-6"
    return "7+"


def extract_token_features(
    tokens: list[tuple[str, int, int, str]],
    feature_set: str,
) -> list[tuple[str, ...]]:
    """Extract deterministic emission features for baseline or candidate."""
    if feature_set not in ("baseline", "candidate"):
        raise ValueError(f"Unknown feature set: {feature_set!r}")

    n = len(tokens)
    folded = [tok[0].casefold() for tok in tokens]
    all_feats: list[tuple[str, ...]] = []

    for i, (tok_text, _start, _end, kind) in enumerate(tokens):
        w = folded[i]
        shape, cshape = word_shape(tok_text)
        first_cat = unicodedata.category(tok_text[0])
        is_cap = 1 if first_cat in ("Lu", "Lt") else 0
        has_letter = False
        all_upper = True
        for ch in tok_text:
            cat = unicodedata.category(ch)
            if cat[0] == "L":
                has_letter = True
                if cat not in ("Lu", "Lt"):
                    all_upper = False
        is_all_upper = 1 if (has_letter and all_upper) else 0

        feats: list[str] = [
            "BIAS",
            f"w={w}",
            f"kind={kind}",
            f"shape={shape}",
            f"cshape={cshape}",
            f"len={length_bucket(len(w))}",
            f"cap={is_cap}",
            f"allup={is_all_upper}",
        ]
        if kind == "WORD" and len(w) >= 3:
            feats.append(f"b_p2={w[:2]}")
            feats.append(f"b_s2={w[-2:]}")

        if feature_set == "candidate":
            prev1 = folded[i - 1] if i >= 1 else "<BOS>"
            prev2 = folded[i - 2] if i >= 2 else "<BOS2>"
            next1 = folded[i + 1] if i + 1 < n else "<EOS>"
            next2 = folded[i + 2] if i + 2 < n else "<EOS2>"

            feats.extend(
                [
                    f"w-1={prev1}",
                    f"w-2={prev2}",
                    f"w+1={next1}",
                    f"w+2={next2}",
                    f"bg_l={prev1}|{w}",
                    f"bg_r={w}|{next1}",
                    f"bg_ll={prev2}|{prev1}",
                    f"bg_rr={next1}|{next2}",
                    f"bg_lr={prev1}|{next1}",
                ]
            )
            w_len = len(w)
            for k in (1, 2, 3, 4):
                if w_len >= k:
                    feats.append(f"cp{k}={w[:k]}")
                    feats.append(f"cs{k}={w[-k:]}")

        # Deduplicate while preserving deterministic order
        all_feats.append(tuple(dict.fromkeys(feats)))

    return all_feats


def viterbi_decode(
    token_feats: list[tuple[str, ...]],
    emit_w: dict[str, list[float]],
    start_w: list[float],
    trans_by_curr: list[list[float]],
) -> list[int]:
    """Legal BIO Viterbi decoding with strict deterministic tie-break: O < B-* < I-*."""
    n_tok = len(token_feats)
    if n_tok == 0:
        return []

    neg_inf = -math.inf

    # t = 0: only O (0) and B-* (1..NUM_LABELS) are legal start tags
    emit0 = [0.0] * LEGAL_START_END
    for feat in token_feats[0]:
        w_vec = emit_w.get(feat)
        if w_vec is not None:
            for k in range(LEGAL_START_END):
                emit0[k] += w_vec[k]

    prev_dp = [neg_inf] * NUM_TAGS
    for k in range(LEGAL_START_END):
        prev_dp[k] = start_w[k] + emit0[k]

    backpointers: list[list[int]] = []

    for t in range(1, n_tok):
        emit = [0.0] * NUM_TAGS
        for feat in token_feats[t]:
            w_vec = emit_w.get(feat)
            if w_vec is not None:
                for k in range(NUM_TAGS):
                    emit[k] += w_vec[k]

        curr_dp = [neg_inf] * NUM_TAGS
        bp_t = [0] * NUM_TAGS

        # Legal transitions into O (0) and B-* (1..10): any previous tag 0..20
        for curr in range(LEGAL_START_END):
            row_t = trans_by_curr[curr]
            best_val = prev_dp[0] + row_t[0]
            best_prev = 0
            for prev in range(1, NUM_TAGS):
                val = prev_dp[prev] + row_t[prev]
                if val > best_val:
                    best_val = val
                    best_prev = prev
            curr_dp[curr] = best_val + emit[curr]
            bp_t[curr] = best_prev

        # Legal transitions into I-<L> (11..20): ONLY B-<L> (curr - 10) or I-<L> (curr)
        for curr in range(LEGAL_START_END, NUM_TAGS):
            b_idx = curr - NUM_LABELS
            row_t = trans_by_curr[curr]
            v_b = prev_dp[b_idx] + row_t[b_idx]
            v_i = prev_dp[curr] + row_t[curr]
            if v_i > v_b:
                curr_dp[curr] = v_i + emit[curr]
                bp_t[curr] = curr
            else:
                curr_dp[curr] = v_b + emit[curr]
                bp_t[curr] = b_idx

        prev_dp = curr_dp
        backpointers.append(bp_t)

    # Strict > over 0..NUM_TAGS-1 guarantees O before B before I on exact ties
    best_tag = 0
    best_score = prev_dp[0]
    for curr in range(1, NUM_TAGS):
        if prev_dp[curr] > best_score:
            best_score = prev_dp[curr]
            best_tag = curr

    path = [0] * n_tok
    path[n_tok - 1] = best_tag
    for t in range(n_tok - 1, 0, -1):
        best_tag = backpointers[t - 1][best_tag]
        path[t - 1] = best_tag

    return path


def train_averaged_structured_perceptron(
    train_examples: list[tuple[list[tuple[str, ...]], list[int]]],
    epochs: int = NUM_EPOCHS,
    seed: int = SEED,
) -> tuple[dict[str, list[float]], list[float], list[list[float]]]:
    """Train legal BIO averaged structured perceptron strictly on TRAIN examples."""
    emit_w: dict[str, list[float]] = {}
    emit_c: dict[str, list[float]] = {}
    start_w = [0.0] * NUM_TAGS
    start_c = [0.0] * NUM_TAGS
    trans_w = [[0.0] * NUM_TAGS for _ in range(NUM_TAGS)]
    trans_c = [[0.0] * NUM_TAGS for _ in range(NUM_TAGS)]

    n_train = len(train_examples)
    if n_train == 0 or epochs <= 0:
        return emit_w, start_w, trans_w

    rng = random.Random(seed)
    indices = list(range(n_train))
    step = 0

    for _epoch in range(epochs):
        order = indices[:]
        rng.shuffle(order)
        for idx in order:
            step += 1
            feats_seq, gold_tags = train_examples[idx]
            if not feats_seq:
                continue

            pred_tags = viterbi_decode(feats_seq, emit_w, start_w, trans_w)
            if pred_tags == gold_tags:
                continue

            g0 = gold_tags[0]
            p0 = pred_tags[0]
            if g0 != p0:
                start_w[g0] += 1.0
                start_c[g0] += step
                start_w[p0] -= 1.0
                start_c[p0] -= step

            seq_len = len(gold_tags)
            for t in range(seq_len):
                gt = gold_tags[t]
                pt = pred_tags[t]
                if gt != pt:
                    for feat in feats_seq[t]:
                        w_vec = emit_w.get(feat)
                        if w_vec is None:
                            w_vec = [0.0] * NUM_TAGS
                            c_vec = [0.0] * NUM_TAGS
                            emit_w[feat] = w_vec
                            emit_c[feat] = c_vec
                        else:
                            c_vec = emit_c[feat]
                        w_vec[gt] += 1.0
                        c_vec[gt] += step
                        w_vec[pt] -= 1.0
                        c_vec[pt] -= step

                if t > 0:
                    g_prev = gold_tags[t - 1]
                    p_prev = pred_tags[t - 1]
                    if g_prev != p_prev or gt != pt:
                        trans_w[gt][g_prev] += 1.0
                        trans_c[gt][g_prev] += step
                        trans_w[pt][p_prev] -= 1.0
                        trans_c[pt][p_prev] -= step

    # Exact parameter average over steps 1..step: ((step + 1) * w - c) / step
    factor = float(step + 1)
    inv_step = 1.0 / float(step)

    avg_start = [(start_w[k] * factor - start_c[k]) * inv_step for k in range(NUM_TAGS)]
    avg_trans = [
        [
            (trans_w[curr][prev] * factor - trans_c[curr][prev]) * inv_step
            for prev in range(NUM_TAGS)
        ]
        for curr in range(NUM_TAGS)
    ]
    avg_emit: dict[str, list[float]] = {}
    for feat, w_vec in emit_w.items():
        c_vec = emit_c[feat]
        avg_emit[feat] = [
            (w_vec[k] * factor - c_vec[k]) * inv_step for k in range(NUM_TAGS)
        ]

    return avg_emit, avg_start, avg_trans


def assign_group_disjoint_folds(
    rows: list[dict[str, object]],
    n_folds: int = NUM_FOLDS,
) -> tuple[dict[str, int], dict[str, object]]:
    """Pin group-disjoint folds by sha256('20261226:' + family_id) sorted round-robin."""
    unique_families = sorted(
        {str(r["family_id"]) for r in rows},
        key=lambda fid: (
            hashlib.sha256(f"{SEED_STR}:{fid}".encode("utf-8")).hexdigest(),
            fid,
        ),
    )
    if len(unique_families) < n_folds:
        raise ValueError(
            f"Need at least {n_folds} unique families for {n_folds}-fold CV; "
            f"got {len(unique_families)}"
        )

    family_to_fold: dict[str, int] = {
        fid: idx % n_folds for idx, fid in enumerate(unique_families)
    }

    # Verify strict group and row-id disjointness across all folds before evaluation
    all_row_ids = {str(r["id"]) for r in rows}
    seen_val_ids: set[str] = set()
    fold_row_counts: list[int] = []
    fold_family_counts: list[int] = []

    for fold_idx in range(n_folds):
        val_ids: set[str] = set()
        train_ids: set[str] = set()
        val_fams: set[str] = set()
        train_fams: set[str] = set()

        for r in rows:
            rid = str(r["id"])
            fid = str(r["family_id"])
            if family_to_fold[fid] == fold_idx:
                val_ids.add(rid)
                val_fams.add(fid)
            else:
                train_ids.add(rid)
                train_fams.add(fid)

        if not val_ids or not train_ids:
            raise AssertionError(f"Fold {fold_idx} has empty train or validation split")
        if not val_ids.isdisjoint(train_ids):
            raise AssertionError(f"Fold {fold_idx} violates row-id disjointness")
        if not val_fams.isdisjoint(train_fams):
            raise AssertionError(f"Fold {fold_idx} violates family_id disjointness")
        if not seen_val_ids.isdisjoint(val_ids):
            raise AssertionError(f"Fold {fold_idx} duplicates validation row IDs")

        seen_val_ids.update(val_ids)
        fold_row_counts.append(len(val_ids))
        fold_family_counts.append(len(val_fams))

    if seen_val_ids != all_row_ids:
        raise AssertionError("Validation fold union does not cover all rows")

    pinned_manifest = [
        {
            "id": str(r["id"]),
            "family_id": str(r["family_id"]),
            "fold": family_to_fold[str(r["family_id"])],
        }
        for r in rows
    ]
    manifest_sha256 = hashlib.sha256(
        json.dumps(pinned_manifest, ensure_ascii=False, sort_keys=True).encode("utf-8")
    ).hexdigest()

    pin_summary = {
        "n_folds": n_folds,
        "hash_prefix": f"{SEED_STR}:",
        "assignment_rule": "sort unique family_id by sha256('20261226:' + family_id), round-robin",
        "unique_family_count": len(unique_families),
        "fold_row_counts": fold_row_counts,
        "fold_family_counts": fold_family_counts,
        "group_disjoint_verified": True,
        "id_disjoint_verified": True,
        "pinned_assignment_sha256": manifest_sha256,
    }
    return family_to_fold, pin_summary


def safe_div(num: float, den: float) -> float:
    return num / den if den > 0.0 else 0.0


def compute_prf(tp: int, fp: int, fn: int) -> dict[str, float]:
    prec = safe_div(float(tp), float(tp + fp))
    rec = safe_div(float(tp), float(tp + fn))
    f1 = safe_div(2.0 * prec * rec, prec + rec)
    return {
        "precision": prec,
        "recall": rec,
        "f1": f1,
    }


def evaluate_exact_spans(
    rows: list[dict[str, object]],
    pred_spans_list: list[list[tuple[int, int, str]]],
) -> dict[str, object]:
    """Evaluate exact typed character spans, per-label counts, and no-slot FP rate."""
    if len(rows) != len(pred_spans_list):
        raise ValueError("Rows and predictions length mismatch")

    total_tp = 0
    total_fp = 0
    total_fn = 0
    per_label_counts: dict[str, dict[str, int]] = {
        lbl: {"tp": 0, "fp": 0, "fn": 0, "support": 0, "predicted": 0}
        for lbl in LABELS
    }

    no_slot_total_rows = 0
    no_slot_fp_rows = 0
    no_slot_fp_spans = 0

    for row, pred_spans in zip(rows, pred_spans_list):
        gold_set: set[tuple[int, int, str]] = {
            (int(sp["start"]), int(sp["end"]), str(sp["label"]))
            for sp in row["spans"]
        }
        pred_set: set[tuple[int, int, str]] = set(pred_spans)

        tp_set = gold_set & pred_set
        fp_set = pred_set - gold_set
        fn_set = gold_set - pred_set

        total_tp += len(tp_set)
        total_fp += len(fp_set)
        total_fn += len(fn_set)

        for _, _, lbl in tp_set:
            per_label_counts[lbl]["tp"] += 1
            per_label_counts[lbl]["support"] += 1
            per_label_counts[lbl]["predicted"] += 1
        for _, _, lbl in fn_set:
            per_label_counts[lbl]["fn"] += 1
            per_label_counts[lbl]["support"] += 1
        for _, _, lbl in fp_set:
            per_label_counts[lbl]["fp"] += 1
            per_label_counts[lbl]["predicted"] += 1

        if bool(row["is_no_slot"]):
            no_slot_total_rows += 1
            if len(pred_set) > 0:
                no_slot_fp_rows += 1
                no_slot_fp_spans += len(pred_set)

    micro_prf = compute_prf(total_tp, total_fp, total_fn)
    per_label_report: dict[str, dict[str, object]] = {}
    for lbl in LABELS:
        c = per_label_counts[lbl]
        prf = compute_prf(c["tp"], c["fp"], c["fn"])
        per_label_report[lbl] = {
            "tp": c["tp"],
            "fp": c["fp"],
            "fn": c["fn"],
            "support": c["support"],
            "predicted": c["predicted"],
            "precision": prf["precision"],
            "recall": prf["recall"],
            "f1": prf["f1"],
        }

    return {
        "row_count": len(rows),
        "micro": {
            "tp": total_tp,
            "fp": total_fp,
            "fn": total_fn,
            "gold_spans": total_tp + total_fn,
            "predicted_spans": total_tp + total_fp,
            "precision": micro_prf["precision"],
            "recall": micro_prf["recall"],
            "f1": micro_prf["f1"],
        },
        "per_label": per_label_report,
        "no_slot": {
            "fp_rows": no_slot_fp_rows,
            "total_rows": no_slot_total_rows,
            "fp_spans": no_slot_fp_spans,
            "fp_rate": safe_div(float(no_slot_fp_rows), float(no_slot_total_rows)),
        },
    }


def assess_diagnostic_improvement(
    baseline_metrics: dict[str, object],
    candidate_metrics: dict[str, object],
) -> dict[str, object]:
    base_micro = baseline_metrics["micro"]
    cand_micro = candidate_metrics["micro"]
    base_no_slot = baseline_metrics["no_slot"]
    cand_no_slot = candidate_metrics["no_slot"]

    delta_f1 = float(cand_micro["f1"]) - float(base_micro["f1"])
    delta_precision = float(cand_micro["precision"]) - float(base_micro["precision"])
    precision_drop = float(base_micro["precision"]) - float(cand_micro["precision"])
    delta_recall = float(cand_micro["recall"]) - float(base_micro["recall"])
    delta_no_slot_fp_rate = float(cand_no_slot["fp_rate"]) - float(base_no_slot["fp_rate"])

    f1_gate = delta_f1 >= F1_MIN_IMPROVEMENT
    precision_gate = precision_drop <= PRECISION_MAX_DROP
    no_slot_gate = delta_no_slot_fp_rate <= 0.0
    passed = f1_gate and precision_gate and no_slot_gate

    return {
        "is_diagnostic_improvement": passed,
        "criteria": {
            "micro_f1_improves_ge_0_03": f1_gate,
            "precision_not_worse_gt_0_03": precision_gate,
            "no_slot_fp_rate_not_worse": no_slot_gate,
        },
        "deltas": {
            "micro_f1": delta_f1,
            "micro_precision": delta_precision,
            "micro_recall": delta_recall,
            "precision_drop": precision_drop,
            "no_slot_fp_rate": delta_no_slot_fp_rate,
        },
        "production_readiness_asserted": False,
        "disclaimer": (
            "FIT-only mechanism diagnostic on synthetic fit rows; not an independent "
            "holdout evaluation and does not assert production readiness."
        ),
    }


def summarize_geometry(
    prepared_rows: list[dict[str, object]],
    train_rows: list[dict[str, object]] | None = None,
) -> dict[str, object]:
    row_count = len(prepared_rows)
    no_slot_rows = sum(1 for item in prepared_rows if bool(item["row"]["is_no_slot"]))
    slot_rows = row_count - no_slot_rows
    families = {str(item["row"]["family_id"]) for item in prepared_rows}

    label_support: Counter[str] = Counter()
    gold_span_count = 0
    aligned_count = 0
    unaligned_count = 0
    punct_aligned_count = 0
    token_lengths: list[int] = []
    char_lengths: list[int] = []
    token_counts: list[int] = []
    unaligned_records: list[dict[str, object]] = []

    for item in prepared_rows:
        row = item["row"]
        token_counts.append(len(item["tokens"]))
        for sp in row["spans"]:
            gold_span_count += 1
            label_support[str(sp["label"])] += 1
            char_lengths.append(int(sp["end"]) - int(sp["start"]))
        aligned_spans = item["aligned_spans"]
        unaligned_spans = item["unaligned_spans"]
        aligned_count += len(aligned_spans)
        unaligned_count += len(unaligned_spans)
        punct_aligned_count += int(item["punct_aligned_count"])
        for asp in aligned_spans:
            token_lengths.append(int(asp["token_len"]))
        for usp in unaligned_spans:
            unaligned_records.append(
                {
                    "row_id": str(row["id"]),
                    "family_id": str(row["family_id"]),
                    "start": int(usp["start"]),
                    "end": int(usp["end"]),
                    "label": str(usp["label"]),
                    "text": str(usp["text"]),
                }
            )

    support_dict = {lbl: int(label_support[lbl]) for lbl in LABELS}
    present_labels = [lbl for lbl in LABELS if support_dict[lbl] > 0]

    geometry: dict[str, object] = {
        "row_count": row_count,
        "family_count": len(families),
        "slot_rows": slot_rows,
        "no_slot_rows": no_slot_rows,
        "gold_span_count": gold_span_count,
        "aligned_gold_span_count": aligned_count,
        "unaligned_gold_span_count": unaligned_count,
        "gold_alignment_coverage": (
            safe_div(float(aligned_count), float(gold_span_count))
            if gold_span_count > 0
            else 1.0
        ),
        "punct_aligned_gold_span_count": punct_aligned_count,
        "label_support": support_dict,
        "labels_present_count": len(present_labels),
        "token_count_per_row": {
            "min": min(token_counts) if token_counts else 0,
            "max": max(token_counts) if token_counts else 0,
            "mean": safe_div(float(sum(token_counts)), float(len(token_counts))),
        },
        "aligned_span_token_len": {
            "min": min(token_lengths) if token_lengths else 0,
            "max": max(token_lengths) if token_lengths else 0,
            "mean": safe_div(float(sum(token_lengths)), float(len(token_lengths))),
        },
        "gold_span_char_len": {
            "min": min(char_lengths) if char_lengths else 0,
            "max": max(char_lengths) if char_lengths else 0,
            "mean": safe_div(float(sum(char_lengths)), float(len(char_lengths))),
        },
        "unaligned_gold_spans": unaligned_records,
    }

    if train_rows is not None:
        train_support: Counter[str] = Counter()
        train_families = {str(item["row"]["family_id"]) for item in train_rows}
        for item in train_rows:
            for asp in item["aligned_spans"]:
                train_support[str(asp["label"])] += 1
        train_support_dict = {lbl: int(train_support[lbl]) for lbl in LABELS}
        unseen_in_train = [
            lbl for lbl in present_labels if train_support_dict[lbl] == 0
        ]
        geometry["train_row_count"] = len(train_rows)
        geometry["train_family_count"] = len(train_families)
        geometry["train_aligned_label_support"] = train_support_dict
        geometry["val_labels_unseen_in_train"] = unseen_in_train

    return geometry


def prepare_rows(rows: list[dict[str, object]]) -> list[dict[str, object]]:
    prepared: list[dict[str, object]] = []
    for row in rows:
        tokens = tokenize_with_offsets(str(row["text"]))
        gold_bio, aligned, unaligned, punct_aligned_count = align_spans_to_bio(
            tokens, row["spans"]
        )
        prepared.append(
            {
                "row": row,
                "tokens": tokens,
                "gold_bio": gold_bio,
                "aligned_spans": aligned,
                "unaligned_spans": unaligned,
                "punct_aligned_count": punct_aligned_count,
                "baseline_feats": extract_token_features(tokens, "baseline"),
                "candidate_feats": extract_token_features(tokens, "candidate"),
            }
        )
    return prepared


def run_fit_diagnostic(fit_arg: str) -> dict[str, object]:
    path = validate_fit_path(fit_arg)
    if path.is_symlink():
        raise ValueError(f"Refusing symlink for {EXPECTED_FIT_BASENAME!r}")
    if not path.is_file():
        raise FileNotFoundError(
            f"Required file {EXPECTED_FIT_BASENAME!r} not found in current working directory"
        )

    raw_bytes = path.read_bytes()
    actual_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    if actual_sha256 != EXPECTED_FIT_SHA256:
        raise ValueError(
            f"SHA256 mismatch for {EXPECTED_FIT_BASENAME!r}: "
            f"expected {EXPECTED_FIT_SHA256}, got {actual_sha256}"
        )

    rows = parse_and_validate_jsonl_bytes(raw_bytes, expected_row_count=EXPECTED_FIT_ROWS)
    family_to_fold, pin_summary = assign_group_disjoint_folds(rows, n_folds=NUM_FOLDS)
    prepared = prepare_rows(rows)

    oof_baseline_preds: list[list[tuple[int, int, str]] | None] = [None] * len(prepared)
    oof_candidate_preds: list[list[tuple[int, int, str]] | None] = [None] * len(prepared)
    per_fold_reports: list[dict[str, object]] = []

    for fold_idx in range(NUM_FOLDS):
        train_indices: list[int] = []
        val_indices: list[int] = []
        for idx, item in enumerate(prepared):
            fid = str(item["row"]["family_id"])
            if family_to_fold[fid] == fold_idx:
                val_indices.append(idx)
            else:
                train_indices.append(idx)

        train_items = [prepared[i] for i in train_indices if not prepared[i]["unaligned_spans"]]
        if not train_items: raise ValueError("No fully aligned training rows in fold")
        val_items = [prepared[i] for i in val_indices]
        val_rows = [item["row"] for item in val_items]

        # Strict isolation assertions immediately before training on this fold
        train_ids = {str(item["row"]["id"]) for item in train_items}
        val_ids = {str(item["row"]["id"]) for item in val_items}
        train_fams = {str(item["row"]["family_id"]) for item in train_items}
        val_fams = {str(item["row"]["family_id"]) for item in val_items}
        if not train_ids.isdisjoint(val_ids) or not train_fams.isdisjoint(val_fams):
            raise AssertionError(f"Fold {fold_idx} leakage detected before training")

        base_train = [(item["baseline_feats"], item["gold_bio"]) for item in train_items]
        cand_train = [(item["candidate_feats"], item["gold_bio"]) for item in train_items]

        b_emit, b_start, b_trans = train_averaged_structured_perceptron(
            base_train, epochs=NUM_EPOCHS, seed=SEED
        )
        c_emit, c_start, c_trans = train_averaged_structured_perceptron(
            cand_train, epochs=NUM_EPOCHS, seed=SEED
        )

        fold_base_preds: list[list[tuple[int, int, str]]] = []
        fold_cand_preds: list[list[tuple[int, int, str]]] = []

        for idx, item in zip(val_indices, val_items):
            tokens = item["tokens"]
            b_tags = viterbi_decode(item["baseline_feats"], b_emit, b_start, b_trans)
            c_tags = viterbi_decode(item["candidate_feats"], c_emit, c_start, c_trans)
            if not is_legal_bio_sequence(b_tags) or not is_legal_bio_sequence(c_tags):
                raise AssertionError(f"Illegal BIO prediction on fold {fold_idx}")
            b_spans = decode_bio_to_spans(tokens, b_tags)
            c_spans = decode_bio_to_spans(tokens, c_tags)
            fold_base_preds.append(b_spans)
            fold_cand_preds.append(c_spans)
            oof_baseline_preds[idx] = b_spans
            oof_candidate_preds[idx] = c_spans

        fold_base_metrics = evaluate_exact_spans(val_rows, fold_base_preds)
        fold_cand_metrics = evaluate_exact_spans(val_rows, fold_cand_preds)
        fold_geometry = summarize_geometry(val_items, train_rows=train_items)

        per_fold_reports.append(
            {
                "fold": fold_idx,
                "geometry": fold_geometry,
                "baseline": fold_base_metrics,
                "candidate": fold_cand_metrics,
            }
        )

    if any(p is None for p in oof_baseline_preds) or any(
        p is None for p in oof_candidate_preds
    ):
        raise AssertionError("Incomplete out-of-fold predictions")

    oof_base_final = [p for p in oof_baseline_preds if p is not None]
    oof_cand_final = [p for p in oof_candidate_preds if p is not None]

    overall_geometry = summarize_geometry(prepared)
    oof_baseline_metrics = evaluate_exact_spans(rows, oof_base_final)
    oof_candidate_metrics = evaluate_exact_spans(rows, oof_cand_final)
    diagnostic_verdict = assess_diagnostic_improvement(
        oof_baseline_metrics, oof_candidate_metrics
    )

    return {
        "mode": "fit_diagnostic",
        "scope": {
            "fit_only": True,
            "is_independent_holdout": False,
            "weights_exported": False,
            "threshold_tuning": False,
            "production_readiness_asserted": False,
            "fit_file": EXPECTED_FIT_BASENAME,
            "fit_sha256": actual_sha256,
            "row_count": len(rows),
            "labels": list(LABELS),
        },
        "protocol": {
            "model": "legal_bio_viterbi_averaged_structured_perceptron",
            "epochs": NUM_EPOCHS,
            "seed": SEED,
            "tie_breaking": "O < B-* < I-* (deterministic ascending tag index)",
            "baseline_features": [
                "BIAS",
                "token_folded_identity",
                "token_kind",
                "word_shape",
                "collapsed_word_shape",
                "length_bucket",
                "capitalization_flags",
                "word_2char_affix",
            ],
            "candidate_added_features": [
                "left_right_context_folded_forms_w-2_w-1_w+1_w+2",
                "context_and_token_bigrams_bg_l_bg_r_bg_ll_bg_rr_bg_lr",
                "char_prefixes_and_suffixes_len_1_to_4",
            ],
            "transitions": "learned_on_train_only_legal_bio_only",
        },
        "folds_pin": pin_summary,
        "dataset_geometry": overall_geometry,
        "per_fold": per_fold_reports,
        "aggregate_oof": {
            "baseline": oof_baseline_metrics,
            "candidate": oof_candidate_metrics,
        },
        "diagnostic_comparison": diagnostic_verdict,
    }


def run_self_tests() -> dict[str, object]:
    """Run in-memory self-tests with zero filesystem access."""
    checks: list[dict[str, object]] = []

    def record(name: str, passed: bool, detail: str) -> None:
        checks.append({"name": name, "passed": passed, "detail": detail})

    # 1. BIO illegal rejection and deterministic O < B < I tie-breaking
    try:
        b_goal = TAG_TO_ID["B-GOAL"]
        i_goal = TAG_TO_ID["I-GOAL"]
        b_skill = TAG_TO_ID["B-KNOWN_SKILL"]
        i_skill = TAG_TO_ID["I-KNOWN_SKILL"]

        assert is_legal_bio_sequence([])
        assert is_legal_bio_sequence([0, b_goal, i_goal, b_goal, 0])
        assert not is_legal_bio_sequence([i_goal])
        assert not is_legal_bio_sequence([0, i_goal])
        assert not is_legal_bio_sequence([b_goal, i_skill])
        assert not is_legal_bio_sequence([b_goal, i_goal, i_skill])

        # Force adversarial emissions favoring illegal I-* transitions
        feats = [("f0",), ("f1",), ("f2",)]
        emit_w = {
            "f0": [0.0] * NUM_TAGS,
            "f1": [0.0] * NUM_TAGS,
            "f2": [0.0] * NUM_TAGS,
        }
        emit_w["f0"][i_goal] = 1000.0
        emit_w["f1"][i_skill] = 1000.0
        emit_w["f2"][i_goal] = 1000.0
        start_w = [0.0] * NUM_TAGS
        trans_w = [[0.0] * NUM_TAGS for _ in range(NUM_TAGS)]
        pred = viterbi_decode(feats, emit_w, start_w, trans_w)
        assert is_legal_bio_sequence(pred)
        assert pred[0] != i_goal

        # Zero-weight tie breaking must choose all O
        zero_pred = viterbi_decode(feats, {}, start_w, trans_w)
        assert zero_pred == [0, 0, 0]

        # Equal score tie between O, B-GOAL, B-KNOWN_SKILL must prefer O
        tie_emit = {"f0": [5.0] * NUM_TAGS}
        tie_pred = viterbi_decode([("f0",)], tie_emit, start_w, trans_w)
        assert tie_pred == [0]

        record(
            "bio_reject_illegal_and_tie_break",
            True,
            "Rejected illegal BIO transitions, enforced legal Viterbi, verified O < B < I tie-break",
        )
    except Exception as exc:
        record("bio_reject_illegal_and_tie_break", False, str(exc))

    # 2. Strict validation: UTF-8, NFC, exact offsets, non-overlap, no-slot, split, path
    try:
        valid_rows = [
            {
                "id": "r1",
                "family_id": "fam1",
                "split": "fit",
                "text": "Tôi học Python",
                "spans": [{"start": 8, "end": 14, "label": "GOAL", "text": "Python"}],
                "is_no_slot": False,
            },
            {
                "id": "r2",
                "family_id": "fam2",
                "split": "fit",
                "text": "Xin chào bạn",
                "spans": [],
                "is_no_slot": True,
            },
        ]
        valid_bytes = "\n".join(json.dumps(r, ensure_ascii=False) for r in valid_rows).encode("utf-8")
        parsed = parse_and_validate_jsonl_bytes(valid_bytes, expected_row_count=2)
        assert len(parsed) == 2

        def must_fail_bytes(payload: bytes) -> None:
            try:
                parse_and_validate_jsonl_bytes(payload)
            except ValueError:
                return
            raise AssertionError("Expected ValueError for invalid payload")

        # Invalid UTF-8
        must_fail_bytes(b"\xff\xfe\x00")

        # Non-NFC (NFD Vietnamese text)
        nfd_text = unicodedata.normalize("NFD", "Tiếng Việt")
        nfd_row = {
            "id": "r_nfd",
            "family_id": "f1",
            "split": "fit",
            "text": nfd_text,
            "spans": [],
            "is_no_slot": True,
        }
        must_fail_bytes(json.dumps(nfd_row, ensure_ascii=False).encode("utf-8"))

        # Exact offset mismatch
        bad_offset = dict(valid_rows[0])
        bad_offset["spans"] = [{"start": 8, "end": 13, "label": "GOAL", "text": "Python"}]
        must_fail_bytes(json.dumps(bad_offset, ensure_ascii=False).encode("utf-8"))

        # Overlapping spans
        overlap = dict(valid_rows[0])
        overlap["spans"] = [
            {"start": 4, "end": 11, "label": "GOAL", "text": "học Pyt"},
            {"start": 8, "end": 14, "label": "KNOWN_SKILL", "text": "Python"},
        ]
        must_fail_bytes(json.dumps(overlap, ensure_ascii=False).encode("utf-8"))

        # Invalid label
        bad_label = dict(valid_rows[0])
        bad_label["spans"] = [{"start": 8, "end": 14, "label": "INVALID_SLOT", "text": "Python"}]
        must_fail_bytes(json.dumps(bad_label, ensure_ascii=False).encode("utf-8"))

        # No-slot consistency violations
        bad_noslot_1 = dict(valid_rows[0], is_no_slot=True)
        bad_noslot_2 = dict(valid_rows[1], is_no_slot=False)
        must_fail_bytes(json.dumps(bad_noslot_1, ensure_ascii=False).encode("utf-8"))
        must_fail_bytes(json.dumps(bad_noslot_2, ensure_ascii=False).encode("utf-8"))

        # Forbidden split
        bad_split = dict(valid_rows[1], split="dev")
        must_fail_bytes(json.dumps(bad_split, ensure_ascii=False).encode("utf-8"))

        # Path guardrails
        assert validate_fit_path("fit.jsonl") == Path("fit.jsonl")
        for forbidden_path in ("./fit.jsonl", "dev.jsonl", "holdout.jsonl", "../fit.jsonl", "/fit.jsonl"):
            try:
                validate_fit_path(forbidden_path)
                raise AssertionError(f"Should have refused {forbidden_path!r}")
            except ValueError:
                pass

        record(
            "offsets_schema_nfc_and_path_validation",
            True,
            "Validated UTF-8, NFC, exact offsets, non-overlap, no-slot, split=fit, and basename guard",
        )
    except Exception as exc:
        record("offsets_schema_nfc_and_path_validation", False, str(exc))

    # 3. Unaligned gold spans reported and never partially labeled; punctuation tagged only if aligned
    try:
        text = "Python3 và C++."
        tokens = tokenize_with_offsets(text)
        # Tokens: Python(0,6), 3(6,7), và(8,10), C(11,12), +(12,13), +(13,14), .(14,15)
        spans = [
            {"start": 0, "end": 4, "label": "GOAL", "text": "Pyth"},  # unaligned mid-token
            {"start": 11, "end": 14, "label": "KNOWN_SKILL", "text": "C++"},  # aligned incl. punct
        ]
        tags, aligned, unaligned, punct_aligned_count = align_spans_to_bio(tokens, spans)
        assert len(unaligned) == 1
        assert unaligned[0]["text"] == "Pyth"
        assert len(aligned) == 1
        assert punct_aligned_count == 1
        # Unaligned span tokens Python and 3 must stay O (no partial labeling)
        assert tags[0] == 0 and tags[1] == 0
        # Aligned C++ tags C, +, + and leaves trailing '.' as O
        assert tags[3] == TAG_TO_ID["B-KNOWN_SKILL"]
        assert tags[4] == TAG_TO_ID["I-KNOWN_SKILL"]
        assert tags[5] == TAG_TO_ID["I-KNOWN_SKILL"]
        assert tags[6] == 0
        assert decode_bio_to_spans(tokens, tags) == [(11, 14, "KNOWN_SKILL")]

        record(
            "unaligned_gold_spans_and_punct_alignment",
            True,
            "Reported unaligned span without partial tags; aligned punctuation span C++ cleanly",
        )
    except Exception as exc:
        record("unaligned_gold_spans_and_punct_alignment", False, str(exc))

    # 4. Special Vietnamese tokenization and character offset preservation
    try:
        viet = "Tôi muốn học Tiếng Việt (đặc biệt trình độ N5/N4) 2.5 giờ/ngày, không học C++!"
        assert is_nfc(viet)
        tokens = tokenize_with_offsets(viet)
        for tok_text, start, end, _kind in tokens:
            assert viet[start:end] == tok_text

        tok_pairs = [(t[0], t[3]) for t in tokens]
        assert ("Tiếng", "WORD") in tok_pairs
        assert ("Việt", "WORD") in tok_pairs
        assert ("đặc", "WORD") in tok_pairs
        assert ("độ", "WORD") in tok_pairs
        assert ("N", "WORD") in tok_pairs
        assert ("5", "NUM") in tok_pairs
        assert ("2", "NUM") in tok_pairs
        assert (".", "PUNCT") in tok_pairs
        assert ("/", "PUNCT") in tok_pairs
        assert ("+", "PUNCT") in tok_pairs
        assert "Đ".casefold() == "đ"

        # Combining marks attached to letters stay within WORD token
        decomposed_word = unicodedata.normalize("NFD", "tiếng")
        comb_tokens = tokenize_with_offsets(decomposed_word + " 12")
        assert len(comb_tokens) == 2
        assert comb_tokens[0] == (decomposed_word, 0, len(decomposed_word), "WORD")
        assert comb_tokens[1][0] == "12" and comb_tokens[1][3] == "NUM"

        record(
            "special_vietnamese_tokenization",
            True,
            "Preserved Vietnamese diacritics/marks in WORD tokens, split NUM and PUNCT with exact offsets",
        )
    except Exception as exc:
        record("special_vietnamese_tokenization", False, str(exc))

    # 5. Group-disjoint 5-fold assignment by sha256('20261226:' + family_id) round-robin
    try:
        toy_rows: list[dict[str, object]] = []
        row_counter = 0
        for fam_i in range(10):
            fid = f"fam_{fam_i:02d}"
            for rep in range(1 + (fam_i % 3)):
                row_counter += 1
                toy_rows.append(
                    {
                        "id": f"row_{row_counter:03d}",
                        "family_id": fid,
                        "split": "fit",
                        "text": "Xin chào bạn",
                        "spans": [],
                        "is_no_slot": True,
                    }
                )
        fmap1, pin1 = assign_group_disjoint_folds(toy_rows, n_folds=5)
        fmap2, pin2 = assign_group_disjoint_folds(toy_rows, n_folds=5)
        assert fmap1 == fmap2
        assert pin1["pinned_assignment_sha256"] == pin2["pinned_assignment_sha256"]

        expected_order = sorted(
            [f"fam_{i:02d}" for i in range(10)],
            key=lambda fid: hashlib.sha256(f"20261226:{fid}".encode("utf-8")).hexdigest(),
        )
        for idx, fid in enumerate(expected_order):
            assert fmap1[fid] == idx % 5
        assert sum(pin1["fold_row_counts"]) == len(toy_rows)

        record(
            "group_disjoint_5fold_assignment",
            True,
            "Verified deterministic sha256('20261226:' + family_id) round-robin 5-fold group/id disjointness",
        )
    except Exception as exc:
        record("group_disjoint_5fold_assignment", False, str(exc))

    # 6. Exact typed character-span metrics, no-slot FP rate, and diagnostic gate
    try:
        m_rows = [
            {
                "id": "m1",
                "family_id": "f1",
                "split": "fit",
                "text": "Học Python và Java",
                "spans": [
                    {"start": 4, "end": 10, "label": "GOAL", "text": "Python"},
                    {"start": 14, "end": 18, "label": "KNOWN_SKILL", "text": "Java"},
                ],
                "is_no_slot": False,
            },
            {
                "id": "m2",
                "family_id": "f2",
                "split": "fit",
                "text": "Xin chào",
                "spans": [],
                "is_no_slot": True,
            },
            {
                "id": "m3",
                "family_id": "f3",
                "split": "fit",
                "text": "Cảm ơn",
                "spans": [],
                "is_no_slot": True,
            },
        ]
        # Preds: m1 gets Python right (TP), Java wrong label (FP+FN); m2 false positive (FP); m3 clean
        m_preds = [
            [(4, 10, "GOAL"), (14, 18, "GOAL")],
            [(0, 3, "MODE")],
            [],
        ]
        metrics = evaluate_exact_spans(m_rows, m_preds)
        assert metrics["micro"]["tp"] == 1
        assert metrics["micro"]["fp"] == 2
        assert metrics["micro"]["fn"] == 1
        assert math.isclose(float(metrics["micro"]["precision"]), 1.0 / 3.0, abs_tol=1e-12)
        assert math.isclose(float(metrics["micro"]["recall"]), 0.5, abs_tol=1e-12)
        assert math.isclose(float(metrics["micro"]["f1"]), 0.4, abs_tol=1e-12)
        assert metrics["no_slot"]["fp_rows"] == 1
        assert metrics["no_slot"]["total_rows"] == 2
        assert math.isclose(float(metrics["no_slot"]["fp_rate"]), 0.5, abs_tol=1e-12)

        def fake_metric(prec: float, f1: float, noslot: float) -> dict[str, object]:
            return {
                "micro": {"precision": prec, "recall": f1, "f1": f1},
                "no_slot": {"fp_rate": noslot},
            }

        assert assess_diagnostic_improvement(
            fake_metric(0.80, 0.70, 0.10), fake_metric(0.78, 0.74, 0.10)
        )["is_diagnostic_improvement"] is True
        assert assess_diagnostic_improvement(
            fake_metric(0.80, 0.70, 0.10), fake_metric(0.85, 0.729, 0.00)
        )["is_diagnostic_improvement"] is False
        assert assess_diagnostic_improvement(
            fake_metric(0.80, 0.70, 0.10), fake_metric(0.769, 0.80, 0.00)
        )["is_diagnostic_improvement"] is False
        assert assess_diagnostic_improvement(
            fake_metric(0.80, 0.70, 0.10), fake_metric(0.85, 0.80, 0.11)
        )["is_diagnostic_improvement"] is False

        record(
            "metrics_and_diagnostic_decision_rule",
            True,
            "Verified exact micro PRF, per-label counts, no-slot FP rate, and all 3 diagnostic gates",
        )
    except Exception as exc:
        record("metrics_and_diagnostic_decision_rule", False, str(exc))

    # 7. Structured training learns simple Vietnamese context-dependent toy task
    try:
        def make_row(rid: str, fid: str, text: str, span_specs: list[tuple[str, str]]) -> dict[str, object]:
            spans = []
            cursor = 0
            for sub, lbl in span_specs:
                pos = text.find(sub, cursor)
                if pos < 0:
                    raise AssertionError(f"Substring {sub!r} not found in {text!r}")
                spans.append({"start": pos, "end": pos + len(sub), "label": lbl, "text": sub})
                cursor = pos + len(sub)
            return {
                "id": rid,
                "family_id": fid,
                "split": "fit",
                "text": text,
                "spans": spans,
                "is_no_slot": len(spans) == 0,
            }

        toy_train_rows: list[dict[str, object]] = []
        idx = 0
        for skill in ("Python", "Java", "SQL", "C++"):
            for tmpl, lbl in (
                (f"tôi đã biết {skill} rồi", "KNOWN_SKILL"),
                (f"tôi chưa biết {skill} đâu", "MISSING_SKILL"),
                (f"tôi muốn học {skill} thêm", "GOAL"),
                (f"tôi không học {skill} nữa", "REFUSED"),
            ):
                idx += 1
                toy_train_rows.append(make_row(f"tr_{idx}", f"tf_{idx}", tmpl, [(skill, lbl)]))

        for lang in ("tiếng Anh", "tiếng Pháp"):
            idx += 1
            toy_train_rows.append(
                make_row(f"tr_{idx}", f"tf_{idx}", f"tôi muốn học {lang} thêm", [(lang, "GOAL")])
            )

        for ns_text in (
            "xin chào bạn hôm nay",
            "cảm ơn bạn rất nhiều",
            "hôm nay trời đẹp quá",
            "chúc bạn ngày tốt lành",
        ):
            idx += 1
            toy_train_rows.append(make_row(f"tr_{idx}", f"tf_{idx}", ns_text, []))

        toy_test_rows = [
            make_row("te_1", "ef_1", "tôi đã biết React rồi", [("React", "KNOWN_SKILL")]),
            make_row("te_2", "ef_2", "tôi chưa biết React đâu", [("React", "MISSING_SKILL")]),
            make_row("te_3", "ef_3", "tôi muốn học React thêm", [("React", "GOAL")]),
            make_row("te_4", "ef_4", "tôi không học React nữa", [("React", "REFUSED")]),
            make_row("te_5", "ef_5", "tôi muốn học tiếng Nhật thêm", [("tiếng Nhật", "GOAL")]),
            make_row("te_6", "ef_6", "xin chào bạn rất nhiều", []),
        ]

        tr_prep = prepare_rows(toy_train_rows)
        te_prep = prepare_rows(toy_test_rows)

        b_model = train_averaged_structured_perceptron(
            [(it["baseline_feats"], it["gold_bio"]) for it in tr_prep],
            epochs=NUM_EPOCHS,
            seed=SEED,
        )
        c_model = train_averaged_structured_perceptron(
            [(it["candidate_feats"], it["gold_bio"]) for it in tr_prep],
            epochs=NUM_EPOCHS,
            seed=SEED,
        )
        c_model_repeat = train_averaged_structured_perceptron(
            [(it["candidate_feats"], it["gold_bio"]) for it in tr_prep],
            epochs=NUM_EPOCHS,
            seed=SEED,
        )

        b_preds = []
        c_preds = []
        c_preds_repeat = []
        for it in te_prep:
            bt = viterbi_decode(it["baseline_feats"], *b_model)
            ct = viterbi_decode(it["candidate_feats"], *c_model)
            ct2 = viterbi_decode(it["candidate_feats"], *c_model_repeat)
            assert is_legal_bio_sequence(bt)
            assert is_legal_bio_sequence(ct)
            assert ct == ct2
            b_preds.append(decode_bio_to_spans(it["tokens"], bt))
            c_preds.append(decode_bio_to_spans(it["tokens"], ct))
            c_preds_repeat.append(decode_bio_to_spans(it["tokens"], ct2))

        b_eval = evaluate_exact_spans(toy_test_rows, b_preds)
        c_eval = evaluate_exact_spans(toy_test_rows, c_preds)
        assert c_preds == c_preds_repeat
        assert float(c_eval["micro"]["f1"]) >= 0.85
        assert float(c_eval["micro"]["f1"]) > float(b_eval["micro"]["f1"]) + 0.25
        assert int(c_eval["no_slot"]["fp_rows"]) == 0

        record(
            "structured_training_learns_toy_and_deterministic",
            True,
            (
                f"Candidate toy F1={c_eval['micro']['f1']:.3f} vs baseline F1={b_eval['micro']['f1']:.3f}, "
                f"no-slot FP={c_eval['no_slot']['fp_rows']}/{c_eval['no_slot']['total_rows']}, deterministic repeat exact"
            ),
        )
    except Exception as exc:
        record("structured_training_learns_toy_and_deterministic", False, str(exc))

    all_passed = all(bool(c["passed"]) for c in checks)
    return {
        "mode": "self_test",
        "filesystem_accessed": False,
        "all_passed": all_passed,
        "passed_count": sum(1 for c in checks if bool(c["passed"])),
        "total_checks": len(checks),
        "checks": checks,
    }


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Pre-registered FIT-only M1 Vietnamese BIO structured perceptron "
            "mechanism diagnostic."
        )
    )
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument(
        "--fit",
        type=str,
        default=None,
        help="Exact relative basename 'fit.jsonl' only.",
    )
    group.add_argument(
        "--self-test",
        action="store_true",
        help="Run in-memory self-tests without reading any files.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    try:
        if args.self_test:
            result = run_self_tests()
            sys.stdout.write(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
            return 0 if bool(result["all_passed"]) else 1

        result = run_fit_diagnostic(args.fit)
        sys.stdout.write(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
        return 0
    except Exception as exc:
        sys.stderr.write(f"ERROR: {exc}\n")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())