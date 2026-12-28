#!/usr/bin/env python3
"""Local pilot readiness validator for M3A (active learning duration) and M3B (reminder policy).

Scope and design principles:
- Validation gate only, NOT a model and NOT a label generator; produces no training metrics.
- Built for future real consented target data in two strictly separated lanes:
  * M3A: active-seconds labels derived from explicit participant-visible active-study segments.
    Public playback and activity proxy logs are explicitly rejected as active time.
  * M3B: randomized reminder exposure rows with explicit matured 7-day observation outcomes.
    Outcome values are validated for presence/type (no missing-to-negative) and strictly hidden
    from aggregate outputs to prevent peeking.
- Rejects unknown fields (PII safeguard), enforces exact JSON booleans and finite numerics,
  rejects duplicates/conflicts and overlapping windows, enforces chronological learner/group
  splits across a time boundary, and emits aggregate counts and rejection reasons only.

Python 3.11+ standard library only.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import re
import sys
import tempfile
from typing import Any


VALIDATOR_VERSION = "1.0.1-reviewed"
DEFAULT_M3A_MAX_DURATION_SEC = 7200.0
DEFAULT_M3B_ARMS: tuple[str, ...] = (
    "control",
    "reminder_gentle",
    "reminder_structured",
)
M3A_ALLOWED_SOURCE_KIND = "explicit_visible_active_study"
M3B_FIXED_WINDOW_DAYS = 7
M3B_FIXED_WINDOW_DELTA = timedelta(days=M3B_FIXED_WINDOW_DAYS)
FLOAT_TOLERANCE = 1e-6

# Opaque identifier pattern: avoids spaces, '@', '.', and free-form PII strings.
OPAQUE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$")

M3A_REQUIRED_KEYS = frozenset(
    {
        "lane",
        "consent_granted",
        "session_id",
        "learner_id",
        "group_id",
        "task_version",
        "source_kind",
        "session_start_utc",
        "session_end_utc",
        "session_closed",
        "close_ack",
        "active_seconds",
        "segments",
    }
)

M3A_SEGMENT_KEYS = frozenset(
    {
        "start_mono_s",
        "end_mono_s",
        "participant_visible",
        "idle",
    }
)

M3B_REQUIRED_KEYS = frozenset(
    {
        "lane",
        "consent_granted",
        "episode_id",
        "learner_id",
        "group_id",
        "event_timestamp_utc",
        "arm",
        "logged_probability",
        "exposure_receipt",
        "observation_window_days",
        "observation_end_utc",
        "observation_exhaustive",
        "outcome_matured",
        "outcome_7d",
        "hide_outcome",
    }
)


class _StrictJsonError(ValueError):
    """Raised on duplicate JSON object keys or non-standard numeric constants."""


def _reject_json_constant(token: str) -> Any:
    raise _StrictJsonError(f"Non-standard JSON constant not allowed: {token}")


def _reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    obj: dict[str, Any] = {}
    for key, value in pairs:
        if key in obj:
            raise _StrictJsonError("Duplicate JSON key not allowed")
        obj[key] = value
    return obj


def parse_json_line_strict(line: str) -> tuple[dict[str, Any] | None, str | None]:
    """Parse one JSONL line strictly into a dict; never silently accept malformed input."""
    try:
        parsed = json.loads(
            line,
            parse_constant=_reject_json_constant,
            object_pairs_hook=_reject_duplicate_keys,
        )
    except (json.JSONDecodeError, _StrictJsonError):
        return None, "malformed_json"
    if type(parsed) is not dict:
        return None, "non_object_row"
    return parsed, None


def is_exact_bool(value: Any) -> bool:
    return type(value) is bool


def is_exact_int(value: Any) -> bool:
    return type(value) is int


def is_exact_finite_number(value: Any) -> bool:
    if type(value) not in (int, float):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def is_opaque_id(value: Any) -> bool:
    return type(value) is str and bool(OPAQUE_ID_RE.fullmatch(value))


def parse_utc_timestamp(value: Any) -> datetime | None:
    """Parse an ISO-8601 timestamp string with explicit timezone into UTC datetime."""
    if type(value) is not str or "T" not in value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is None or parsed.utcoffset() is None:
            return None
        return parsed.astimezone(timezone.utc)
    except (ValueError, OverflowError):
        return None


def format_utc_timestamp(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def find_overlapping_indices(
    intervals: list[tuple[int, datetime, datetime]],
) -> set[int]:
    """Return every row index participating in any strict overlap [start, end)."""
    if len(intervals) < 2:
        return set()
    ordered = sorted(intervals, key=lambda item: (item[1], item[2], item[0]))
    overlapping: set[int] = set()
    max_end = ordered[0][2]
    max_end_idx = ordered[0][0]
    for row_idx, start_dt, end_dt in ordered[1:]:
        if start_dt < max_end:
            overlapping.add(row_idx)
            overlapping.add(max_end_idx)
        if end_dt > max_end:
            max_end = end_dt
            max_end_idx = row_idx
    return overlapping


@dataclass(frozen=True)
class _LaneCandidate:
    row_idx: int
    learner_id: str
    group_id: str
    start_utc: datetime
    end_utc: datetime
    split: str
    arm: str | None = None


def _reject_overlapping_learner_windows(
    candidates: dict[int, _LaneCandidate],
    rejections: Counter[str],
    reason: str,
) -> None:
    by_learner: dict[str, list[tuple[int, datetime, datetime]]] = defaultdict(list)
    for row_idx, cand in candidates.items():
        by_learner[cand.learner_id].append((row_idx, cand.start_utc, cand.end_utc))
    to_remove: set[int] = set()
    for intervals in by_learner.values():
        to_remove.update(find_overlapping_indices(intervals))
    for row_idx in to_remove:
        candidates.pop(row_idx, None)
        rejections[reason] += 1


def _enforce_chronological_split(
    candidates: dict[int, _LaneCandidate],
    rejections: Counter[str],
) -> None:
    """Enforce no learner or group crossing across the chronological split boundary."""
    learner_groups: dict[str, set[str]] = defaultdict(set)
    for cand in candidates.values():
        learner_groups[cand.learner_id].add(cand.group_id)

    inconsistent_learners = {
        lid for lid, grps in learner_groups.items() if len(grps) > 1
    }
    if inconsistent_learners:
        for row_idx in list(candidates):
            if candidates[row_idx].learner_id in inconsistent_learners:
                candidates.pop(row_idx)
                rejections["inconsistent_learner_group"] += 1

    learner_splits: dict[str, set[str]] = defaultdict(set)
    group_splits: dict[str, set[str]] = defaultdict(set)
    for cand in candidates.values():
        learner_splits[cand.learner_id].add(cand.split)
        group_splits[cand.group_id].add(cand.split)

    crossing_learners = {
        lid for lid, splits in learner_splits.items() if len(splits) > 1
    }
    crossing_groups = {
        gid for gid, splits in group_splits.items() if len(splits) > 1
    }

    for row_idx in list(candidates):
        cand = candidates[row_idx]
        if cand.learner_id in crossing_learners:
            candidates.pop(row_idx)
            rejections["learner_crosses_split"] += 1
        elif cand.group_id in crossing_groups:
            candidates.pop(row_idx)
            rejections["group_crosses_split"] += 1


def _validate_m3a_row(
    obj: dict[str, Any],
    split_boundary_utc: datetime,
    max_duration_seconds: float,
) -> tuple[_LaneCandidate | None, str | None]:
    keys = set(obj.keys())
    if keys - M3A_REQUIRED_KEYS:
        return None, "unknown_fields"
    if M3A_REQUIRED_KEYS - keys:
        return None, "missing_required_fields"

    if obj["lane"] != "M3A":
        return None, "wrong_lane"

    if not is_exact_bool(obj["consent_granted"]):
        return None, "invalid_boolean_type"
    if not obj["consent_granted"]:
        return None, "missing_consent"

    session_id = obj["session_id"]
    learner_id = obj["learner_id"]
    group_id = obj["group_id"]
    if not (
        is_opaque_id(session_id)
        and is_opaque_id(learner_id)
        and is_opaque_id(group_id)
    ):
        return None, "invalid_opaque_id"

    source_kind = obj["source_kind"]
    if type(source_kind) is not str or source_kind != M3A_ALLOWED_SOURCE_KIND:
        return None, "proxy_or_unsupported_source"

    task_version = obj["task_version"]
    if not is_exact_int(task_version) or task_version <= 0:
        return None, "invalid_task_version"

    session_closed = obj["session_closed"]
    close_ack = obj["close_ack"]
    if not (is_exact_bool(session_closed) and is_exact_bool(close_ack)):
        return None, "invalid_boolean_type"
    if not (session_closed and close_ack):
        return None, "missing_session_close_or_ack"

    start_utc = parse_utc_timestamp(obj["session_start_utc"])
    end_utc = parse_utc_timestamp(obj["session_end_utc"])
    if start_utc is None or end_utc is None:
        return None, "invalid_timestamp"
    if end_utc <= start_utc:
        return None, "non_positive_session_window"
    session_wall_seconds = (end_utc - start_utc).total_seconds()

    active_seconds = obj["active_seconds"]
    if active_seconds is None:
        return None, "missing_active_seconds"
    if not is_exact_finite_number(active_seconds):
        return None, "invalid_numeric_type"
    if float(active_seconds) <= 0.0:
        return None, "non_positive_active_seconds"

    segments = obj["segments"]
    if type(segments) is not list or len(segments) == 0:
        return None, "missing_or_empty_segments"

    parsed_segments: list[tuple[float, float]] = []
    for seg in segments:
        if type(seg) is not dict:
            return None, "invalid_segment_structure"
        seg_keys = set(seg.keys())
        if seg_keys - M3A_SEGMENT_KEYS:
            return None, "unknown_fields"
        if M3A_SEGMENT_KEYS - seg_keys:
            return None, "missing_required_fields"

        vis = seg["participant_visible"]
        idle = seg["idle"]
        if not (is_exact_bool(vis) and is_exact_bool(idle)):
            return None, "invalid_boolean_type"
        if not vis or idle:
            return None, "hidden_or_idle_segment_excluded"

        seg_start = seg["start_mono_s"]
        seg_end = seg["end_mono_s"]
        if not (
            is_exact_finite_number(seg_start) and is_exact_finite_number(seg_end)
        ):
            return None, "invalid_numeric_type"
        seg_start_f = float(seg_start)
        seg_end_f = float(seg_end)
        if seg_start_f < 0.0 or seg_end_f <= seg_start_f:
            return None, "invalid_monotonic_segment"
        parsed_segments.append((seg_start_f, seg_end_f))

    sorted_segments = sorted(parsed_segments, key=lambda item: (item[0], item[1]))
    for prev, curr in zip(sorted_segments, sorted_segments[1:]):
        if curr[0] < prev[1]:
            return None, "overlapping_segments"

    for prev, curr in zip(parsed_segments, parsed_segments[1:]):
        if curr[0] < prev[1]:
            return None, "non_monotonic_segment_order"

    computed_active = sum(end - start for start, end in parsed_segments)
    mono_span = parsed_segments[-1][1] - parsed_segments[0][0]
    if (
        computed_active > session_wall_seconds + FLOAT_TOLERANCE
        or mono_span > session_wall_seconds + FLOAT_TOLERANCE
    ):
        return None, "duration_exceeds_session_window"

    if abs(computed_active - float(active_seconds)) > FLOAT_TOLERANCE:
        return None, "active_seconds_segment_mismatch"

    if computed_active > max_duration_seconds:
        return None, "duration_exceeds_cap"

    if start_utc < split_boundary_utc < end_utc:
        return None, "crosses_time_boundary"
    split = "train" if end_utc <= split_boundary_utc else "eval"

    return (
        _LaneCandidate(
            row_idx=-1,
            learner_id=learner_id,
            group_id=group_id,
            start_utc=start_utc,
            end_utc=end_utc,
            split=split,
        ),
        None,
    )


def validate_m3a_lines(
    lines: list[str],
    split_boundary_utc: datetime,
    max_duration_seconds: float = DEFAULT_M3A_MAX_DURATION_SEC,
    input_file_count: int = 1,
) -> dict[str, Any]:
    """Validate M3A active-study JSONL rows and return aggregate readiness stats only."""
    rejections: Counter[str] = Counter()
    candidates: dict[int, _LaneCandidate] = {}
    # Maps opaque session_id -> (canonical_json, active_candidate_row_idx_or_None)
    seen_sessions: dict[str, tuple[str, int | None]] = {}

    for row_idx, line in enumerate(lines):
        obj, parse_err = parse_json_line_strict(line)
        if parse_err is not None or obj is None:
            rejections[parse_err or "malformed_json"] += 1
            continue

        raw_sid = obj.get("session_id")
        sid: str | None = raw_sid if is_opaque_id(raw_sid) else None
        canonical = json.dumps(obj, sort_keys=True, separators=(",", ":"))

        if sid is not None and sid in seen_sessions:
            prev_canonical, prev_idx = seen_sessions[sid]
            if canonical == prev_canonical:
                rejections["duplicate_session_id"] += 1
            else:
                rejections["conflicting_duplicate_session_id"] += 1
                if prev_idx is not None and prev_idx in candidates:
                    candidates.pop(prev_idx)
                    rejections["conflicting_duplicate_session_id"] += 1
                    seen_sessions[sid] = (prev_canonical, None)
            continue

        cand, err = _validate_m3a_row(obj, split_boundary_utc, max_duration_seconds)
        if err is not None or cand is None:
            if sid is not None:
                seen_sessions[sid] = (canonical, None)
            rejections[err or "invalid_row"] += 1
            continue

        indexed_cand = _LaneCandidate(
            row_idx=row_idx,
            learner_id=cand.learner_id,
            group_id=cand.group_id,
            start_utc=cand.start_utc,
            end_utc=cand.end_utc,
            split=cand.split,
        )
        candidates[row_idx] = indexed_cand
        if sid is not None:
            seen_sessions[sid] = (canonical, row_idx)

    _reject_overlapping_learner_windows(
        candidates, rejections, reason="overlapping_learner_session"
    )
    _enforce_chronological_split(candidates, rejections)

    split_counts = {"train": 0, "eval": 0}
    learners_by_split: dict[str, set[str]] = {"train": set(), "eval": set()}
    groups_by_split: dict[str, set[str]] = {"train": set(), "eval": set()}
    for cand in candidates.values():
        split_counts[cand.split] += 1
        learners_by_split[cand.split].add(cand.learner_id)
        groups_by_split[cand.split].add(cand.group_id)

    total_rows = len(lines)
    eligible_rows = len(candidates)
    rejected_rows = sum(rejections.values())
    ready_for_pilot = (
        total_rows > 0
        and rejected_rows == 0
        and split_counts["train"] > 0
        and split_counts["eval"] > 0
    )

    return {
        "evaluated": True,
        "input_file_count": input_file_count,
        "split_boundary_utc": format_utc_timestamp(split_boundary_utc),
        "max_duration_seconds": max_duration_seconds,
        "total_rows": total_rows,
        "eligible_rows": eligible_rows,
        "rejected_rows": rejected_rows,
        "eligible_by_split": split_counts,
        "distinct_eligible_learners_by_split": {
            "train": len(learners_by_split["train"]),
            "eval": len(learners_by_split["eval"]),
        },
        "distinct_eligible_groups_by_split": {
            "train": len(groups_by_split["train"]),
            "eval": len(groups_by_split["eval"]),
        },
        "rejection_reasons": dict(sorted(rejections.items())),
        "ready_for_pilot": ready_for_pilot,
    }


def _validate_m3b_row(
    obj: dict[str, Any],
    split_boundary_utc: datetime,
    known_arms: frozenset[str],
    as_of_utc: datetime | None,
) -> tuple[_LaneCandidate | None, str | None]:
    keys = set(obj.keys())
    if keys - M3B_REQUIRED_KEYS:
        return None, "unknown_fields"
    if M3B_REQUIRED_KEYS - keys:
        return None, "missing_required_fields"

    if obj["lane"] != "M3B":
        return None, "wrong_lane"

    if not is_exact_bool(obj["consent_granted"]):
        return None, "invalid_boolean_type"
    if not obj["consent_granted"]:
        return None, "missing_consent"

    episode_id = obj["episode_id"]
    learner_id = obj["learner_id"]
    group_id = obj["group_id"]
    if not (
        is_opaque_id(episode_id)
        and is_opaque_id(learner_id)
        and is_opaque_id(group_id)
    ):
        return None, "invalid_opaque_id"

    event_utc = parse_utc_timestamp(obj["event_timestamp_utc"])
    obs_end_utc = parse_utc_timestamp(obj["observation_end_utc"])
    if event_utc is None or obs_end_utc is None:
        return None, "invalid_timestamp"

    arm = obj["arm"]
    if type(arm) is not str or arm not in known_arms:
        return None, "unknown_arm"

    logged_prob = obj["logged_probability"]
    if not is_exact_finite_number(logged_prob):
        return None, "invalid_numeric_type"
    if not (0.0 < float(logged_prob) < 1.0):
        return None, "invalid_logged_probability"

    exposure_receipt = obj["exposure_receipt"]
    if not is_exact_bool(exposure_receipt):
        return None, "invalid_boolean_type"
    if not exposure_receipt:
        return None, "missing_exposure_receipt"

    obs_days = obj["observation_window_days"]
    if not is_exact_int(obs_days) or obs_days != M3B_FIXED_WINDOW_DAYS:
        return None, "invalid_observation_window"
    if (obs_end_utc - event_utc) != M3B_FIXED_WINDOW_DELTA:
        return None, "invalid_observation_window"

    obs_exhaustive = obj["observation_exhaustive"]
    if not is_exact_bool(obs_exhaustive):
        return None, "invalid_boolean_type"
    if not obs_exhaustive:
        return None, "incomplete_observation"

    outcome_matured = obj["outcome_matured"]
    if not is_exact_bool(outcome_matured):
        return None, "invalid_boolean_type"
    if not outcome_matured:
        return None, "unmatured_outcome"
    effective_as_of = as_of_utc or datetime.now(timezone.utc)
    if obs_end_utc > effective_as_of:
        return None, "unmatured_outcome"

    # Explicit outcome required (no missing-to-negative); value intentionally discarded (hidden).
    outcome_7d = obj["outcome_7d"]
    if outcome_7d is None:
        return None, "missing_outcome_no_negative_imputation"
    if not is_exact_bool(outcome_7d):
        return None, "invalid_outcome_type"
    if not is_exact_bool(obj["hide_outcome"]):
        return None, "invalid_hide_outcome_type"

    if event_utc < split_boundary_utc < obs_end_utc:
        return None, "crosses_time_boundary"
    split = "train" if obs_end_utc <= split_boundary_utc else "eval"

    return (
        _LaneCandidate(
            row_idx=-1,
            learner_id=learner_id,
            group_id=group_id,
            start_utc=event_utc,
            end_utc=obs_end_utc,
            split=split,
            arm=arm,
        ),
        None,
    )


def validate_m3b_lines(
    lines: list[str],
    split_boundary_utc: datetime,
    known_arms: frozenset[str] = frozenset(DEFAULT_M3B_ARMS),
    as_of_utc: datetime | None = None,
    input_file_count: int = 1,
) -> dict[str, Any]:
    """Validate M3B randomized reminder exposure rows; hide outcome values in output."""
    rejections: Counter[str] = Counter()
    candidates: dict[int, _LaneCandidate] = {}
    # Maps opaque episode_id -> (canonical_json, active_candidate_row_idx_or_None)
    seen_episodes: dict[str, tuple[str, int | None]] = {}

    for row_idx, line in enumerate(lines):
        obj, parse_err = parse_json_line_strict(line)
        if parse_err is not None or obj is None:
            rejections[parse_err or "malformed_json"] += 1
            continue

        raw_eid = obj.get("episode_id")
        eid: str | None = raw_eid if is_opaque_id(raw_eid) else None
        canonical = json.dumps(obj, sort_keys=True, separators=(",", ":"))

        if eid is not None and eid in seen_episodes:
            prev_canonical, prev_idx = seen_episodes[eid]
            if canonical == prev_canonical:
                rejections["duplicate_episode_id"] += 1
            else:
                rejections["conflicting_duplicate_episode_id"] += 1
                if prev_idx is not None and prev_idx in candidates:
                    candidates.pop(prev_idx)
                    rejections["conflicting_duplicate_episode_id"] += 1
                    seen_episodes[eid] = (prev_canonical, None)
            continue

        cand, err = _validate_m3b_row(obj, split_boundary_utc, known_arms, as_of_utc)
        if err is not None or cand is None:
            if eid is not None:
                seen_episodes[eid] = (canonical, None)
            rejections[err or "invalid_row"] += 1
            continue

        indexed_cand = _LaneCandidate(
            row_idx=row_idx,
            learner_id=cand.learner_id,
            group_id=cand.group_id,
            start_utc=cand.start_utc,
            end_utc=cand.end_utc,
            split=cand.split,
            arm=cand.arm,
        )
        candidates[row_idx] = indexed_cand
        if eid is not None:
            seen_episodes[eid] = (canonical, row_idx)

    _reject_overlapping_learner_windows(
        candidates, rejections, reason="overlapping_learner_window"
    )
    _enforce_chronological_split(candidates, rejections)

    split_counts = {"train": 0, "eval": 0}
    learners_by_split: dict[str, set[str]] = {"train": set(), "eval": set()}
    groups_by_split: dict[str, set[str]] = {"train": set(), "eval": set()}
    arm_counts: Counter[str] = Counter()
    for cand in candidates.values():
        split_counts[cand.split] += 1
        learners_by_split[cand.split].add(cand.learner_id)
        groups_by_split[cand.split].add(cand.group_id)
        if cand.arm is not None:
            arm_counts[cand.arm] += 1

    total_rows = len(lines)
    eligible_rows = len(candidates)
    rejected_rows = sum(rejections.values())
    ready_for_pilot = (
        total_rows > 0
        and rejected_rows == 0
        and split_counts["train"] > 0
        and split_counts["eval"] > 0
        and len(arm_counts) >= 2
    )

    return {
        "evaluated": True,
        "input_file_count": input_file_count,
        "split_boundary_utc": format_utc_timestamp(split_boundary_utc),
        "observation_window_days": M3B_FIXED_WINDOW_DAYS,
        "outcome_values_hidden": True,
        "total_rows": total_rows,
        "eligible_rows": eligible_rows,
        "rejected_rows": rejected_rows,
        "eligible_by_split": split_counts,
        "distinct_eligible_learners_by_split": {
            "train": len(learners_by_split["train"]),
            "eval": len(learners_by_split["eval"]),
        },
        "distinct_eligible_groups_by_split": {
            "train": len(groups_by_split["train"]),
            "eval": len(groups_by_split["eval"]),
        },
        "eligible_arm_counts": dict(sorted(arm_counts.items())),
        "rejection_reasons": dict(sorted(rejections.items())),
        "ready_for_pilot": ready_for_pilot,
    }


def _read_jsonl_files(paths: list[str]) -> list[str]:
    all_lines: list[str] = []
    for raw_path in paths:
        path = Path(raw_path)
        if not path.is_file():
            raise FileNotFoundError(f"Input JSONL file not found: {raw_path}")
        text = path.read_text(encoding="utf-8")
        all_lines.extend(text.splitlines())
    return all_lines


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Local pilot readiness validator for M3A active learning duration and "
            "M3B randomized reminder exposure (aggregate counts and reasons only)."
        )
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Run built-in positive and adversarial synthetic validation tests.",
    )
    parser.add_argument(
        "--m3a-jsonl",
        nargs="+",
        default=None,
        help="One or more input JSONL file paths for the M3A active-study lane.",
    )
    parser.add_argument(
        "--m3b-jsonl",
        nargs="+",
        default=None,
        help="One or more input JSONL file paths for the M3B reminder-policy lane.",
    )
    parser.add_argument(
        "--split-ts",
        default=None,
        help="Shared chronological split boundary (ISO-8601 UTC, e.g. 2026-06-01T00:00:00Z).",
    )
    parser.add_argument(
        "--m3a-split-ts",
        default=None,
        help="Optional M3A-specific chronological split boundary override (ISO-8601 UTC).",
    )
    parser.add_argument(
        "--m3b-split-ts",
        default=None,
        help="Optional M3B-specific chronological split boundary override (ISO-8601 UTC).",
    )
    parser.add_argument(
        "--m3a-max-duration-sec",
        type=float,
        default=DEFAULT_M3A_MAX_DURATION_SEC,
        help="Maximum allowed active-study duration in seconds for M3A (default: 7200).",
    )
    parser.add_argument(
        "--m3b-arms",
        nargs="+",
        default=list(DEFAULT_M3B_ARMS),
        help="Known randomized arm names for M3B (at least 2 distinct names).",
    )
    parser.add_argument(
        "--m3b-as-of-ts",
        default=None,
        help="Optional maturity cutoff timestamp for M3B (ISO-8601 UTC).",
    )
    parser.add_argument(
        "--output",
        default=None,
        help="Optional output JSON path for aggregate report (defaults to stdout).",
    )
    parser.add_argument(
        "--fail-on-not-ready",
        action="store_true",
        help="Exit with code 1 if any evaluated lane has ready_for_pilot=false.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    if args.self_test:
        return run_self_tests()

    if not args.m3a_jsonl and not args.m3b_jsonl:
        print(
            "Error: provide --m3a-jsonl and/or --m3b-jsonl, or use --self-test.",
            file=sys.stderr,
        )
        return 2

    if not math.isfinite(args.m3a_max_duration_sec) or args.m3a_max_duration_sec <= 0.0:
        print("Error: --m3a-max-duration-sec must be a finite positive number.", file=sys.stderr)
        return 2

    m3b_arms = frozenset(a for a in args.m3b_arms if type(a) is str and a.strip())
    if args.m3b_jsonl and (len(m3b_arms) < 2 or not m3b_arms.issubset(DEFAULT_M3B_ARMS)):
        print(
            "Error: --m3b-arms must contain at least 2 distinct non-empty arm names.",
            file=sys.stderr,
        )
        return 2

    m3b_as_of_utc: datetime | None = None
    if args.m3b_as_of_ts is not None:
        m3b_as_of_utc = parse_utc_timestamp(args.m3b_as_of_ts)
        if m3b_as_of_utc is None:
            print("Error: invalid --m3b-as-of-ts ISO-8601 UTC timestamp.", file=sys.stderr)
            return 2

    lanes_report: dict[str, Any] = {
        "m3a": {"evaluated": False},
        "m3b": {"evaluated": False},
    }

    try:
        if args.m3a_jsonl:
            raw_m3a_split = args.m3a_split_ts or args.split_ts
            m3a_split_utc = parse_utc_timestamp(raw_m3a_split)
            if m3a_split_utc is None:
                print(
                    "Error: M3A requires a valid --m3a-split-ts or --split-ts ISO-8601 UTC timestamp.",
                    file=sys.stderr,
                )
                return 2
            m3a_lines = _read_jsonl_files(args.m3a_jsonl)
            lanes_report["m3a"] = validate_m3a_lines(
                m3a_lines,
                split_boundary_utc=m3a_split_utc,
                max_duration_seconds=args.m3a_max_duration_sec,
                input_file_count=len(args.m3a_jsonl),
            )

        if args.m3b_jsonl:
            raw_m3b_split = args.m3b_split_ts or args.split_ts
            m3b_split_utc = parse_utc_timestamp(raw_m3b_split)
            if m3b_split_utc is None:
                print(
                    "Error: M3B requires a valid --m3b-split-ts or --split-ts ISO-8601 UTC timestamp.",
                    file=sys.stderr,
                )
                return 2
            m3b_lines = _read_jsonl_files(args.m3b_jsonl)
            lanes_report["m3b"] = validate_m3b_lines(
                m3b_lines,
                split_boundary_utc=m3b_split_utc,
                known_arms=m3b_arms,
                as_of_utc=m3b_as_of_utc,
                input_file_count=len(args.m3b_jsonl),
            )
    except (OSError, UnicodeDecodeError) as exc:
        print("Error reading input JSONL.", file=sys.stderr)
        return 2

    report = {
        "validator_version": VALIDATOR_VERSION,
        "purpose": "local_pilot_readiness_validation_only_not_a_model",
        "lanes": lanes_report,
    }
    serialized = json.dumps(report, indent=2, sort_keys=True) + "\n"

    if args.output:
        out_path = Path(args.output)
        try:
            with out_path.open("x", encoding="utf-8") as handle:
                handle.write(serialized)
        except OSError:
            print("Error: cannot create a new output file; existing files are never overwritten.", file=sys.stderr)
            return 2
    else:
        sys.stdout.write(serialized)

    if args.fail_on_not_ready:
        for lane_data in lanes_report.values():
            if lane_data.get("evaluated") and not lane_data.get("ready_for_pilot"):
                return 1
    return 0


# ---------------------------------------------------------------------------
# Built-in synthetic self-test suite (14 tests, positive and adversarial)
# ---------------------------------------------------------------------------

def _make_m3a_row(**overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "lane": "M3A",
        "consent_granted": True,
        "session_id": "sess_001",
        "learner_id": "lrn_001",
        "group_id": "grp_001",
        "task_version": 1,
        "source_kind": M3A_ALLOWED_SOURCE_KIND,
        "session_start_utc": "2026-05-10T09:00:00Z",
        "session_end_utc": "2026-05-10T09:30:00Z",
        "session_closed": True,
        "close_ack": True,
        "active_seconds": 1200.0,
        "segments": [
            {
                "start_mono_s": 0.0,
                "end_mono_s": 600.0,
                "participant_visible": True,
                "idle": False,
            },
            {
                "start_mono_s": 900.0,
                "end_mono_s": 1500.0,
                "participant_visible": True,
                "idle": False,
            },
        ],
    }
    row.update(overrides)
    return row


def _make_m3b_row(**overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "lane": "M3B",
        "consent_granted": True,
        "episode_id": "ep_001",
        "learner_id": "lrn_b01",
        "group_id": "grp_b01",
        "event_timestamp_utc": "2026-05-01T08:00:00Z",
        "arm": "control",
        "logged_probability": 0.5,
        "exposure_receipt": True,
        "observation_window_days": 7,
        "observation_end_utc": "2026-05-08T08:00:00Z",
        "observation_exhaustive": True,
        "outcome_matured": True,
        "outcome_7d": True,
        "hide_outcome": False,
    }
    row.update(overrides)
    return row


def _to_jsonl(rows: list[dict[str, Any]]) -> list[str]:
    return [json.dumps(r) for r in rows]


def _assert_accounting(res: dict[str, Any]) -> None:
    assert res["total_rows"] == res["eligible_rows"] + res["rejected_rows"]
    assert res["rejected_rows"] == sum(res["rejection_reasons"].values())
    assert res["eligible_rows"] == (
        res["eligible_by_split"]["train"] + res["eligible_by_split"]["eval"]
    )


def _test_01_m3a_positive_valid_pilot() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None
    rows = [
        _make_m3a_row(session_id="sess_a1", learner_id="lrn_a1", group_id="grp_a1"),
        _make_m3a_row(
            session_id="sess_a2",
            learner_id="lrn_a1",
            group_id="grp_a1",
            task_version=2,
            session_start_utc="2026-05-11T09:00:00Z",
            session_end_utc="2026-05-11T09:20:00Z",
            active_seconds=900,
            segments=[
                {
                    "start_mono_s": 1000,
                    "end_mono_s": 1900,
                    "participant_visible": True,
                    "idle": False,
                }
            ],
        ),
        _make_m3a_row(
            session_id="sess_a3",
            learner_id="lrn_a2",
            group_id="grp_a2",
            task_version=2,
            session_start_utc="2026-06-02T14:00:00Z",
            session_end_utc="2026-06-02T14:25:00Z",
            active_seconds=1200.0,
            segments=[
                {
                    "start_mono_s": 50.5,
                    "end_mono_s": 1250.5,
                    "participant_visible": True,
                    "idle": False,
                }
            ],
        ),
    ]
    res = validate_m3a_lines(_to_jsonl(rows), split_boundary_utc=split)
    _assert_accounting(res)
    assert res["eligible_rows"] == 3
    assert res["rejected_rows"] == 0
    assert res["eligible_by_split"] == {"train": 2, "eval": 1}
    assert res["distinct_eligible_learners_by_split"] == {"train": 1, "eval": 1}
    assert res["distinct_eligible_groups_by_split"] == {"train": 1, "eval": 1}
    assert res["ready_for_pilot"] is True


def _test_02_m3a_rejects_proxy_and_unknown_pii_fields() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None
    r_pii = _make_m3a_row(session_id="sess_p3")
    r_pii["email"] = "learner@example.vn"
    r_seg_extra = _make_m3a_row(
        session_id="sess_p4",
        segments=[
            {
                "start_mono_s": 0.0,
                "end_mono_s": 1200.0,
                "participant_visible": True,
                "idle": False,
                "playback_rate": 1.5,
            }
        ],
    )
    rows = [
        _make_m3a_row(session_id="sess_p1", source_kind="video_playback_proxy"),
        _make_m3a_row(session_id="sess_p2", source_kind="activity_clickstream"),
        r_pii,
        r_seg_extra,
    ]
    res = validate_m3a_lines(_to_jsonl(rows), split_boundary_utc=split)
    _assert_accounting(res)
    assert res["eligible_rows"] == 0
    assert res["rejection_reasons"] == {
        "proxy_or_unsupported_source": 2,
        "unknown_fields": 2,
    }


def _test_03_m3a_rejects_hidden_idle_overlap_and_non_monotonic() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None
    rows = [
        _make_m3a_row(
            session_id="sess_s1",
            active_seconds=600.0,
            segments=[
                {
                    "start_mono_s": 0.0,
                    "end_mono_s": 600.0,
                    "participant_visible": False,
                    "idle": False,
                }
            ],
        ),
        _make_m3a_row(
            session_id="sess_s2",
            active_seconds=600.0,
            segments=[
                {
                    "start_mono_s": 0.0,
                    "end_mono_s": 600.0,
                    "participant_visible": True,
                    "idle": True,
                }
            ],
        ),
        _make_m3a_row(
            session_id="sess_s3",
            active_seconds=550.0,
            segments=[
                {
                    "start_mono_s": 0.0,
                    "end_mono_s": 300.0,
                    "participant_visible": True,
                    "idle": False,
                },
                {
                    "start_mono_s": 250.0,
                    "end_mono_s": 500.0,
                    "participant_visible": True,
                    "idle": False,
                },
            ],
        ),
        _make_m3a_row(
            session_id="sess_s4",
            active_seconds=400.0,
            segments=[
                {
                    "start_mono_s": 400.0,
                    "end_mono_s": 600.0,
                    "participant_visible": True,
                    "idle": False,
                },
                {
                    "start_mono_s": 100.0,
                    "end_mono_s": 300.0,
                    "participant_visible": True,
                    "idle": False,
                },
            ],
        ),
        _make_m3a_row(
            session_id="sess_s5",
            active_seconds=1.0,
            segments=[
                {
                    "start_mono_s": 300.0,
                    "end_mono_s": 300.0,
                    "participant_visible": True,
                    "idle": False,
                }
            ],
        ),
    ]
    res = validate_m3a_lines(_to_jsonl(rows), split_boundary_utc=split)
    _assert_accounting(res)
    assert res["eligible_rows"] == 0
    assert res["rejection_reasons"] == {
        "hidden_or_idle_segment_excluded": 2,
        "invalid_monotonic_segment": 1,
        "non_monotonic_segment_order": 1,
        "overlapping_segments": 1,
    }


def _test_04_m3a_rejects_close_ack_task_version_cap_and_missing_to_zero() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None
    rows = [
        _make_m3a_row(session_id="sess_c1", session_closed=False),
        _make_m3a_row(session_id="sess_c2", close_ack=False),
        _make_m3a_row(session_id="sess_c3", task_version=0),
        _make_m3a_row(
            session_id="sess_c4",
            session_start_utc="2026-05-10T09:00:00Z",
            session_end_utc="2026-05-10T11:00:00Z",
            active_seconds=4000.0,
            segments=[
                {
                    "start_mono_s": 0.0,
                    "end_mono_s": 4000.0,
                    "participant_visible": True,
                    "idle": False,
                }
            ],
        ),
        _make_m3a_row(session_id="sess_c5", active_seconds=None),
        _make_m3a_row(session_id="sess_c6", segments=[]),
        _make_m3a_row(
            session_id="sess_c7",
            active_seconds=500.0,
            segments=[
                {
                    "start_mono_s": 0.0,
                    "end_mono_s": 600.0,
                    "participant_visible": True,
                    "idle": False,
                }
            ],
        ),
    ]
    res = validate_m3a_lines(
        _to_jsonl(rows), split_boundary_utc=split, max_duration_seconds=3600.0
    )
    _assert_accounting(res)
    assert res["eligible_rows"] == 0
    assert res["rejection_reasons"] == {
        "active_seconds_segment_mismatch": 1,
        "duration_exceeds_cap": 1,
        "invalid_task_version": 1,
        "missing_active_seconds": 1,
        "missing_or_empty_segments": 1,
        "missing_session_close_or_ack": 2,
    }


def _test_05_m3a_idempotent_duplicate_and_conflict() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None
    dup_row = _make_m3a_row(
        session_id="sess_dup_01", learner_id="lrn_d1", group_id="grp_d1"
    )
    conf_a = _make_m3a_row(
        session_id="sess_conf_01",
        learner_id="lrn_d2",
        group_id="grp_d2",
        session_start_utc="2026-06-02T09:00:00Z",
        session_end_utc="2026-06-02T09:30:00Z",
        active_seconds=600.0,
        segments=[
            {
                "start_mono_s": 0.0,
                "end_mono_s": 600.0,
                "participant_visible": True,
                "idle": False,
            }
        ],
    )
    conf_b = _make_m3a_row(
        session_id="sess_conf_01",
        learner_id="lrn_d2",
        group_id="grp_d2",
        session_start_utc="2026-06-02T09:00:00Z",
        session_end_utc="2026-06-02T09:30:00Z",
        active_seconds=900.0,
        segments=[
            {
                "start_mono_s": 0.0,
                "end_mono_s": 900.0,
                "participant_visible": True,
                "idle": False,
            }
        ],
    )
    res = validate_m3a_lines(
        _to_jsonl([dup_row, dup_row, conf_a, conf_b]), split_boundary_utc=split
    )
    _assert_accounting(res)
    assert res["eligible_rows"] == 1
    assert res["rejected_rows"] == 3
    assert res["rejection_reasons"] == {
        "conflicting_duplicate_session_id": 2,
        "duplicate_session_id": 1,
    }


def _test_06_m3b_positive_valid_pilot() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    as_of = parse_utc_timestamp("2026-06-20T00:00:00Z")
    assert split is not None and as_of is not None
    rows = [
        _make_m3b_row(
            episode_id="ep_b1",
            learner_id="lrn_b1",
            group_id="grp_b1",
            event_timestamp_utc="2026-05-01T08:00:00Z",
            observation_end_utc="2026-05-08T08:00:00Z",
            arm="control",
            logged_probability=0.5,
            outcome_7d=True,
        ),
        _make_m3b_row(
            episode_id="ep_b2",
            learner_id="lrn_b1",
            group_id="grp_b1",
            event_timestamp_utc="2026-05-08T08:00:00Z",
            observation_end_utc="2026-05-15T08:00:00Z",
            arm="reminder_gentle",
            logged_probability=0.25,
            outcome_7d=False,
        ),
        _make_m3b_row(
            episode_id="ep_b3",
            learner_id="lrn_b2",
            group_id="grp_b2",
            event_timestamp_utc="2026-06-02T08:00:00Z",
            observation_end_utc="2026-06-09T08:00:00Z",
            arm="reminder_structured",
            logged_probability=0.25,
            outcome_7d=True,
        ),
    ]
    res = validate_m3b_lines(
        _to_jsonl(rows), split_boundary_utc=split, as_of_utc=as_of
    )
    _assert_accounting(res)
    assert res["eligible_rows"] == 3
    assert res["rejected_rows"] == 0
    assert res["outcome_values_hidden"] is True
    assert res["eligible_by_split"] == {"train": 2, "eval": 1}
    assert res["eligible_arm_counts"] == {
        "control": 1,
        "reminder_gentle": 1,
        "reminder_structured": 1,
    }
    assert res["ready_for_pilot"] is True


def _test_07_m3b_hides_outcome_values_provably() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None
    rows_a = [
        _make_m3b_row(episode_id="ep_h1", learner_id="lrn_h1", group_id="grp_h1", outcome_7d=True),
        _make_m3b_row(
            episode_id="ep_h2",
            learner_id="lrn_h2",
            group_id="grp_h2",
            event_timestamp_utc="2026-06-02T08:00:00Z",
            observation_end_utc="2026-06-09T08:00:00Z",
            arm="reminder_gentle",
            outcome_7d=False,
        ),
    ]
    rows_b = [
        _make_m3b_row(episode_id="ep_h1", learner_id="lrn_h1", group_id="grp_h1", outcome_7d=False),
        _make_m3b_row(
            episode_id="ep_h2",
            learner_id="lrn_h2",
            group_id="grp_h2",
            event_timestamp_utc="2026-06-02T08:00:00Z",
            observation_end_utc="2026-06-09T08:00:00Z",
            arm="reminder_gentle",
            outcome_7d=True,
        ),
    ]
    res_a = validate_m3b_lines(_to_jsonl(rows_a), split_boundary_utc=split)
    res_b = validate_m3b_lines(_to_jsonl(rows_b), split_boundary_utc=split)
    assert res_a == res_b
    serialized = json.dumps(res_a)
    assert "outcome_7d" not in serialized
    assert "positive" not in serialized
    assert "negative" not in serialized


def _test_08_m3b_rejects_missing_to_negative_unmatured_and_bad_window() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    as_of = parse_utc_timestamp("2026-06-10T00:00:00Z")
    assert split is not None and as_of is not None
    rows = [
        _make_m3b_row(episode_id="ep_u1", outcome_7d=None),
        _make_m3b_row(episode_id="ep_u2", outcome_matured=False),
        _make_m3b_row(episode_id="ep_u3", observation_exhaustive=False),
        _make_m3b_row(
            episode_id="ep_u4",
            observation_window_days=6,
            observation_end_utc="2026-05-07T08:00:00Z",
        ),
        _make_m3b_row(
            episode_id="ep_u5",
            observation_window_days=7,
            observation_end_utc="2026-05-09T08:00:00Z",
        ),
        _make_m3b_row(episode_id="ep_u6", exposure_receipt=False),
        _make_m3b_row(
            episode_id="ep_u7",
            event_timestamp_utc="2026-06-05T00:00:00Z",
            observation_end_utc="2026-06-12T00:00:00Z",
        ),
    ]
    res = validate_m3b_lines(
        _to_jsonl(rows), split_boundary_utc=split, as_of_utc=as_of
    )
    _assert_accounting(res)
    assert res["eligible_rows"] == 0
    assert res["rejection_reasons"] == {
        "incomplete_observation": 1,
        "invalid_observation_window": 2,
        "missing_exposure_receipt": 1,
        "missing_outcome_no_negative_imputation": 1,
        "unmatured_outcome": 2,
    }


def _test_09_m3b_rejects_unknown_arm_bad_propensity_consent_and_pii() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None
    r_pii = _make_m3b_row(episode_id="ep_a6")
    r_pii["phone_number"] = "0900000000"
    rows = [
        _make_m3b_row(episode_id="ep_a1", arm="sms_unregistered"),
        _make_m3b_row(episode_id="ep_a2", logged_probability=1.0),
        _make_m3b_row(episode_id="ep_a3", logged_probability=0.0),
        _make_m3b_row(episode_id="ep_a4", logged_probability=True),
        _make_m3b_row(episode_id="ep_a5", consent_granted=False),
        r_pii,
    ]
    res = validate_m3b_lines(_to_jsonl(rows), split_boundary_utc=split)
    _assert_accounting(res)
    assert res["eligible_rows"] == 0
    assert res["rejection_reasons"] == {
        "invalid_logged_probability": 2,
        "invalid_numeric_type": 1,
        "missing_consent": 1,
        "unknown_arm": 1,
        "unknown_fields": 1,
    }


def _test_10_m3b_rejects_duplicate_episode_and_overlapping_windows() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None
    dup = _make_m3b_row(episode_id="ep_dup_1", learner_id="lrn_m1", group_id="grp_m1")
    conf_1 = _make_m3b_row(
        episode_id="ep_conf_1", learner_id="lrn_m2", group_id="grp_m2", arm="control"
    )
    conf_2 = _make_m3b_row(
        episode_id="ep_conf_1",
        learner_id="lrn_m2",
        group_id="grp_m2",
        arm="reminder_gentle",
    )
    ovl_1 = _make_m3b_row(
        episode_id="ep_ovl_1",
        learner_id="lrn_m3",
        group_id="grp_m3",
        event_timestamp_utc="2026-06-01T00:00:00Z",
        observation_end_utc="2026-06-08T00:00:00Z",
    )
    ovl_2 = _make_m3b_row(
        episode_id="ep_ovl_2",
        learner_id="lrn_m3",
        group_id="grp_m3",
        event_timestamp_utc="2026-06-05T00:00:00Z",
        observation_end_utc="2026-06-12T00:00:00Z",
    )
    res = validate_m3b_lines(
        _to_jsonl([dup, dup, conf_1, conf_2, ovl_1, ovl_2]),
        split_boundary_utc=split,
    )
    _assert_accounting(res)
    assert res["eligible_rows"] == 1
    assert res["rejected_rows"] == 5
    assert res["rejection_reasons"] == {
        "conflicting_duplicate_episode_id": 2,
        "duplicate_episode_id": 1,
        "overlapping_learner_window": 2,
    }


def _test_11_strict_types_malformed_json_and_duplicate_keys() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None
    nan_line = json.dumps(_make_m3a_row(session_id="sess_t5")).replace(
        '"active_seconds": 1200.0', '"active_seconds": NaN'
    )
    lines = [
        "",
        "{malformed",
        "[1, 2, 3]",
        '{"lane": "M3A", "lane": "M3A"}',
        nan_line,
        json.dumps(_make_m3a_row(session_id="sess_t6", consent_granted="true")),
        json.dumps(_make_m3a_row(session_id="sess_t7", session_closed=1)),
        json.dumps(_make_m3a_row(session_id="sess_t8", task_version=True)),
        json.dumps(_make_m3a_row(session_id="sess_t9", lane="M3B")),
        json.dumps(_make_m3b_row(episode_id="ep_wrong_lane")),
    ]
    res = validate_m3a_lines(lines, split_boundary_utc=split)
    _assert_accounting(res)
    assert res["eligible_rows"] == 0
    assert res["rejection_reasons"] == {
        "invalid_boolean_type": 2,
        "invalid_task_version": 1,
        "malformed_json": 4,
        "non_object_row": 1,
        "unknown_fields": 1,
        "wrong_lane": 1,
    }


def _test_12_chronological_split_enforcement_both_lanes() -> None:
    split = parse_utc_timestamp("2026-06-01T00:00:00Z")
    assert split is not None

    m3a_rows = [
        _make_m3a_row(
            session_id="sess_k1",
            learner_id="lrn_ok_tr",
            group_id="grp_ok_tr",
            session_start_utc="2026-05-20T09:00:00Z",
            session_end_utc="2026-05-20T09:30:00Z",
        ),
        _make_m3a_row(
            session_id="sess_k2",
            learner_id="lrn_ok_ev",
            group_id="grp_ok_ev",
            session_start_utc="2026-06-05T09:00:00Z",
            session_end_utc="2026-06-05T09:30:00Z",
        ),
        _make_m3a_row(
            session_id="sess_k3",
            learner_id="lrn_ct",
            group_id="grp_ct",
            session_start_utc="2026-05-31T23:50:00Z",
            session_end_utc="2026-06-01T00:20:00Z",
        ),
        _make_m3a_row(
            session_id="sess_k4",
            learner_id="lrn_cl",
            group_id="grp_cl",
            session_start_utc="2026-05-21T09:00:00Z",
            session_end_utc="2026-05-21T09:30:00Z",
        ),
        _make_m3a_row(
            session_id="sess_k5",
            learner_id="lrn_cl",
            group_id="grp_cl",
            session_start_utc="2026-06-02T09:00:00Z",
            session_end_utc="2026-06-02T09:30:00Z",
        ),
        _make_m3a_row(
            session_id="sess_k6",
            learner_id="lrn_cg1",
            group_id="grp_cg",
            session_start_utc="2026-05-22T09:00:00Z",
            session_end_utc="2026-05-22T09:30:00Z",
        ),
        _make_m3a_row(
            session_id="sess_k7",
            learner_id="lrn_cg2",
            group_id="grp_cg",
            session_start_utc="2026-06-03T09:00:00Z",
            session_end_utc="2026-06-03T09:30:00Z",
        ),
        _make_m3a_row(
            session_id="sess_k8",
            learner_id="lrn_inc",
            group_id="grp_inc_1",
            session_start_utc="2026-05-23T09:00:00Z",
            session_end_utc="2026-05-23T09:30:00Z",
        ),
        _make_m3a_row(
            session_id="sess_k9",
            learner_id="lrn_inc",
            group_id="grp_inc_2",
            session_start_utc="2026-05-24T09:00:00Z",
            session_end_utc="2026-05-24T09:30:00Z",
        ),
    ]
    res_a = validate_m3a_lines(_to_jsonl(m3a_rows), split_boundary_utc=split)
    _assert_accounting(res_a)
    assert res_a["eligible_rows"] == 2
    assert res_a["eligible_by_split"] == {"train": 1, "eval": 1}
    assert res_a["rejection_reasons"] == {
        "crosses_time_boundary": 1,
        "group_crosses_split": 2,
        "inconsistent_learner_group": 2,
        "learner_crosses_split": 2,
    }

    m3b_rows = [
        _make_m3b_row(
            episode_id="ep_k1",
            learner_id="lrn_b_tr",
            group_id="grp_b_tr",
            event_timestamp_utc="2026-05-25T00:00:00Z",
            observation_end_utc="2026-06-01T00:00:00Z",
        ),
        _make_m3b_row(
            episode_id="ep_k2",
            learner_id="lrn_b_ev",
            group_id="grp_b_ev",
            event_timestamp_utc="2026-06-01T00:00:00Z",
            observation_end_utc="2026-06-08T00:00:00Z",
            arm="reminder_gentle",
        ),
        _make_m3b_row(
            episode_id="ep_k3",
            learner_id="lrn_b_ct",
            group_id="grp_b_ct",
            event_timestamp_utc="2026-05-28T00:00:00Z",
            observation_end_utc="2026-06-04T00:00:00Z",
        ),
        _make_m3b_row(
            episode_id="ep_k4",
            learner_id="lrn_b_cl",
            group_id="grp_b_cl",
            event_timestamp_utc="2026-05-10T00:00:00Z",
            observation_end_utc="2026-05-17T00:00:00Z",
        ),
        _make_m3b_row(
            episode_id="ep_k5",
            learner_id="lrn_b_cl",
            group_id="grp_b_cl",
            event_timestamp_utc="2026-06-02T00:00:00Z",
            observation_end_utc="2026-06-09T00:00:00Z",
        ),
        _make_m3b_row(
            episode_id="ep_k6",
            learner_id="lrn_b_g1",
            group_id="grp_b_cg",
            event_timestamp_utc="2026-05-10T00:00:00Z",
            observation_end_utc="2026-05-17T00:00:00Z",
        ),
        _make_m3b_row(
            episode_id="ep_k7",
            learner_id="lrn_b_g2",
            group_id="grp_b_cg",
            event_timestamp_utc="2026-06-02T00:00:00Z",
            observation_end_utc="2026-06-09T00:00:00Z",
        ),
    ]
    res_b = validate_m3b_lines(_to_jsonl(m3b_rows), split_boundary_utc=split)
    _assert_accounting(res_b)
    assert res_b["eligible_rows"] == 2
    assert res_b["eligible_by_split"] == {"train": 1, "eval": 1}
    assert res_b["rejection_reasons"] == {
        "crosses_time_boundary": 1,
        "group_crosses_split": 2,
        "learner_crosses_split": 2,
    }


def _test_13_cli_end_to_end_independent_lists_and_no_pii_leak() -> None:
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        m3a_part1 = tmp / "m3a_part1.jsonl"
        m3a_part2 = tmp / "m3a_part2.jsonl"
        m3b_part1 = tmp / "m3b_part1.jsonl"
        out_file = tmp / "aggregate.json"

        pii_row = _make_m3a_row(
            session_id="sess_cli_pii", learner_id="lrn_secret_99", group_id="grp_secret_99"
        )
        pii_row["raw_note"] = "private Vietnamese student text"

        m3a_part1.write_text(
            "\n".join(
                _to_jsonl(
                    [
                        _make_m3a_row(
                            session_id="sess_cli_01",
                            learner_id="lrn_cli_01",
                            group_id="grp_cli_01",
                        ),
                        pii_row,
                    ]
                )
            )
            + "\n",
            encoding="utf-8",
        )
        m3a_part2.write_text(
            json.dumps(
                _make_m3a_row(
                    session_id="sess_cli_02",
                    learner_id="lrn_cli_02",
                    group_id="grp_cli_02",
                    session_start_utc="2026-06-04T09:00:00Z",
                    session_end_utc="2026-06-04T09:30:00Z",
                )
            )
            + "\n",
            encoding="utf-8",
        )
        m3b_part1.write_text(
            "\n".join(
                _to_jsonl(
                    [
                        _make_m3b_row(
                            episode_id="ep_cli_01",
                            learner_id="lrn_cli_b1",
                            group_id="grp_cli_b1",
                            arm="control",
                        ),
                        _make_m3b_row(
                            episode_id="ep_cli_02",
                            learner_id="lrn_cli_b2",
                            group_id="grp_cli_b2",
                            event_timestamp_utc="2026-06-03T08:00:00Z",
                            observation_end_utc="2026-06-10T08:00:00Z",
                            arm="reminder_gentle",
                            logged_probability=0.5,
                        ),
                    ]
                )
            )
            + "\n",
            encoding="utf-8",
        )

        rc = main(
            [
                "--m3a-jsonl",
                str(m3a_part1),
                str(m3a_part2),
                "--m3b-jsonl",
                str(m3b_part1),
                "--split-ts",
                "2026-06-01T00:00:00Z",
                "--m3b-arms",
                "control",
                "reminder_gentle",
                "--output",
                str(out_file),
            ]
        )
        assert rc == 0
        raw_out = out_file.read_text(encoding="utf-8")
        parsed = json.loads(raw_out)

        assert parsed["lanes"]["m3a"]["input_file_count"] == 2
        assert parsed["lanes"]["m3a"]["eligible_rows"] == 2
        assert parsed["lanes"]["m3a"]["rejected_rows"] == 1
        assert parsed["lanes"]["m3a"]["ready_for_pilot"] is False

        assert parsed["lanes"]["m3b"]["input_file_count"] == 1
        assert parsed["lanes"]["m3b"]["eligible_rows"] == 2
        assert parsed["lanes"]["m3b"]["rejected_rows"] == 0
        assert parsed["lanes"]["m3b"]["ready_for_pilot"] is True

        # Ensure zero subject IDs or raw text appear anywhere in the aggregate output.
        for forbidden in (
            "lrn_cli_01",
            "lrn_cli_02",
            "lrn_cli_b1",
            "lrn_cli_b2",
            "lrn_secret_99",
            "grp_cli_01",
            "grp_secret_99",
            "sess_cli_01",
            "ep_cli_01",
            "private Vietnamese student text",
        ):
            assert forbidden not in raw_out


def _test_14_cli_single_lane_independence_and_strict_config() -> None:
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        m3a_only = tmp / "m3a_only.jsonl"
        out_file = tmp / "m3a_only_out.json"
        m3a_only.write_text(
            "\n".join(
                _to_jsonl(
                    [
                        _make_m3a_row(
                            session_id="sess_ind_1",
                            learner_id="lrn_ind_1",
                            group_id="grp_ind_1",
                        ),
                        _make_m3a_row(
                            session_id="sess_ind_2",
                            learner_id="lrn_ind_2",
                            group_id="grp_ind_2",
                            session_start_utc="2026-06-05T09:00:00Z",
                            session_end_utc="2026-06-05T09:30:00Z",
                        ),
                    ]
                )
            )
            + "\n",
            encoding="utf-8",
        )

        rc_ok = main(
            [
                "--m3a-jsonl",
                str(m3a_only),
                "--m3a-split-ts",
                "2026-06-01T00:00:00Z",
                "--output",
                str(out_file),
                "--fail-on-not-ready",
            ]
        )
        assert rc_ok == 0
        parsed = json.loads(out_file.read_text(encoding="utf-8"))
        assert parsed["lanes"]["m3a"]["evaluated"] is True
        assert parsed["lanes"]["m3a"]["ready_for_pilot"] is True
        assert parsed["lanes"]["m3b"] == {"evaluated": False}

        # Missing split timestamp must fail explicitly.
        rc_missing_split = main(["--m3a-jsonl", str(m3a_only)])
        assert rc_missing_split == 2

        # Missing input files must fail explicitly.
        rc_missing_file = main(
            [
                "--m3b-jsonl",
                str(tmp / "does_not_exist.jsonl"),
                "--split-ts",
                "2026-06-01T00:00:00Z",
            ]
        )
        assert rc_missing_file == 2

        # Single-arm M3B configuration must fail explicitly (not randomized).
        rc_one_arm = main(
            [
                "--m3b-jsonl",
                str(m3a_only),
                "--split-ts",
                "2026-06-01T00:00:00Z",
                "--m3b-arms",
                "control",
            ]
        )
        assert rc_one_arm == 2


def run_self_tests() -> int:
    tests = [
        ("01_m3a_positive_valid_pilot", _test_01_m3a_positive_valid_pilot),
        (
            "02_m3a_rejects_proxy_and_unknown_pii_fields",
            _test_02_m3a_rejects_proxy_and_unknown_pii_fields,
        ),
        (
            "03_m3a_rejects_hidden_idle_overlap_and_non_monotonic",
            _test_03_m3a_rejects_hidden_idle_overlap_and_non_monotonic,
        ),
        (
            "04_m3a_rejects_close_ack_task_version_cap_and_missing_to_zero",
            _test_04_m3a_rejects_close_ack_task_version_cap_and_missing_to_zero,
        ),
        (
            "05_m3a_idempotent_duplicate_and_conflict",
            _test_05_m3a_idempotent_duplicate_and_conflict,
        ),
        ("06_m3b_positive_valid_pilot", _test_06_m3b_positive_valid_pilot),
        (
            "07_m3b_hides_outcome_values_provably",
            _test_07_m3b_hides_outcome_values_provably,
        ),
        (
            "08_m3b_rejects_missing_to_negative_unmatured_and_bad_window",
            _test_08_m3b_rejects_missing_to_negative_unmatured_and_bad_window,
        ),
        (
            "09_m3b_rejects_unknown_arm_bad_propensity_consent_and_pii",
            _test_09_m3b_rejects_unknown_arm_bad_propensity_consent_and_pii,
        ),
        (
            "10_m3b_rejects_duplicate_episode_and_overlapping_windows",
            _test_10_m3b_rejects_duplicate_episode_and_overlapping_windows,
        ),
        (
            "11_strict_types_malformed_json_and_duplicate_keys",
            _test_11_strict_types_malformed_json_and_duplicate_keys,
        ),
        (
            "12_chronological_split_enforcement_both_lanes",
            _test_12_chronological_split_enforcement_both_lanes,
        ),
        (
            "13_cli_end_to_end_independent_lists_and_no_pii_leak",
            _test_13_cli_end_to_end_independent_lists_and_no_pii_leak,
        ),
        (
            "14_cli_single_lane_independence_and_strict_config",
            _test_14_cli_single_lane_independence_and_strict_config,
        ),
    ]
    passed = 0
    for name, fn in tests:
        try:
            fn()
            passed += 1
            print(f"PASS {name}")
        except AssertionError as exc:
            print(f"FAIL {name}: {exc}", file=sys.stderr)
            return 1
    print(f"All {passed}/{len(tests)} self-tests passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
