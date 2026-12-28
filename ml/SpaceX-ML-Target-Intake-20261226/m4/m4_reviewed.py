#!/usr/bin/env python3
"""Offline dual-reviewer pilot validator for M4 course relevance qrels.

Purpose & Scope (Pilot Readiness Only — NOT Model Quality Evaluation):
    M4 course ranking for a Vietnamese education web product currently lacks a
    suitable public course-relevance qrel dataset and requires independent
    human-annotated relevance judgments. This standalone standard-library tool
    validates a small offline dual-reviewer annotation pilot BEFORE any
    adjudication or downstream modeling work.

    This validator checks ONLY annotation-pilot integrity, eligibility evidence,
    dual-reviewer coverage, inter-rater agreement, adjudication workload, and
    train/val/test leakage boundaries. It does NOT evaluate ranking or model
    quality and emits NO training or ranking metrics (no NDCG/MAP/MRR/AUC).

Minimum Requirements for a Pilot (Operational Readiness Checklist):
    The validator enforces hard structural/governance failures (non-zero exit,
    never silently admitted) separately from pilot-scale minimum thresholds
    reported in `pilot_minimum_requirements`:
      - Minimum frozen query slates:           30 queries (each >= 2 candidates)
      - Minimum eligible candidate pairs:      90 eligible (query, candidate) pairs
      - Minimum dual-numeric rated pairs:      60 pairs (both reviewers in {0,1,2,3})
      - Minimum chronological splits:           2 ordered splits (from train/val/test)
      - Maximum uncertain rate:                25% of eligible pairs
      - Minimum distinct query families:       20 opaque query families
      - Minimum distinct catalog course groups: 15 opaque catalog course groups
      - Minimum pairs for meaningful kappa:    10 dual-numeric pairs, >= 50% numeric
        coverage, non-zero expected disagreement, and >= 2 grades per reviewer.

Hard Invariants Enforced (Any Violation Rejects Input):
    1. Frozen anonymized slate JSONL:
       - Strict schema & strict Python types (bool is never accepted as int).
       - Query text appears ONLY via opaque ID; no raw text or PII anywhere.
       - Single immutable `catalog_version` across all slates and candidates.
       - Each query group has >= 2 candidates with unique `candidate_id`s.
       - Each `candidate_id` maps consistently to one `course_group_id`.
       - All 4 hard constraints (budget, schedule, branch, prerequisites) and
         their structured evidence are cross-verified against `eligible`.
    2. Independent dual-reviewer JSONL files:
       - Separate input file paths (`resolve()` must differ).
       - Distinct opaque `reviewer_id`s across files, consistent within each file.
       - Exact `slate_sha256` and `catalog_version` match on every review line.
       - Independent rubric basis only; clicked/enrollment/outcome proxies and
         auto-averaged/consensus fields are strictly forbidden.
       - Every rating is strictly int in {0, 1, 2, 3} or exact string "uncertain".
       - Reviewing any ineligible candidate is strictly prohibited.
       - Duplicate or unknown (query_id, candidate_id) entries are rejected.
       - 100% of eligible candidates must be independently rated by BOTH files.
       - `reviewed_utc` must be >= query `snapshot_utc`.
    3. Split leakage prevention:
       - Whole `query_family_id` isolation across splits (0 cross-split families).
       - Whole `course_group_id` isolation across splits (0 cross-split groups).
       - Strict chronological boundaries: max(earlier split) < min(later split).
    4. Privacy & output hygiene:
       - Output JSON aggregate contains NO raw text, NO subject/query/candidate/
         reviewer/family/course-group IDs, NO individual/averaged labels, and
         NO fabricated training/ranking metrics.

Usage (Python 3.11+, standard library only):
    python m4_qrel_pilot_validator.py --self-test
    python m4_qrel_pilot_validator.py \\
        --slate slate.jsonl \\
        --reviewer-a reviewer_a.jsonl \\
        --reviewer-b reviewer_b.jsonl \\
        --output pilot_aggregate.json
"""

from __future__ import annotations

import argparse
import collections
import dataclasses
import datetime
import hashlib
import json
import math
import pathlib
import re
import sys
import tempfile
from typing import Any


SLATE_SCHEMA_VERSION = "m4_qrel_pilot_slate_v1"
REVIEW_SCHEMA_VERSION = "m4_qrel_pilot_review_v1"
AGGREGATE_SCHEMA_VERSION = "m4_qrel_pilot_aggregate_v1"
REQUIRED_EVIDENCE_BASIS = "independent_rubric_review"

ORDERED_SPLITS: tuple[str, ...] = ("train", "val", "test")
VALID_SPLITS = frozenset(ORDERED_SPLITS)
VALID_ORDINAL_GRADES = frozenset({0, 1, 2, 3})
UNCERTAIN_TOKEN = "uncertain"

# Minimum operational thresholds for an annotation pilot (NOT quality evaluation).
PILOT_MIN_QUERIES = 30
PILOT_MIN_ELIGIBLE_CANDIDATES = 90
PILOT_MIN_DUAL_NUMERIC_PAIRS = 60
PILOT_MIN_CHRONOLOGICAL_SPLITS = 2
PILOT_MAX_UNCERTAIN_RATE = 0.25
PILOT_MIN_QUERY_FAMILIES = 20
PILOT_MIN_COURSE_GROUPS = 15
MIN_PAIRS_FOR_MEANINGFUL_KAPPA = 10
MIN_NUMERIC_COVERAGE_FOR_KAPPA = 0.50

# Strict schema key sets.
SLATE_REQUIRED_KEYS = frozenset(
    {
        "schema_version",
        "slate_id",
        "query_id",
        "query_family_id",
        "catalog_version",
        "snapshot_utc",
        "split",
        "query_constraints",
        "candidates",
    }
)
CONSTRAINTS_REQUIRED_KEYS = frozenset(
    {
        "max_budget_vnd",
        "schedule_slots",
        "allowed_branches",
        "completed_prereq_codes",
    }
)
CANDIDATE_REQUIRED_KEYS = frozenset(
    {
        "candidate_id",
        "course_group_id",
        "catalog_version",
        "eligibility",
    }
)
ELIGIBILITY_REQUIRED_KEYS = frozenset(
    {
        "budget_ok",
        "schedule_ok",
        "branch_ok",
        "prerequisites_ok",
        "eligible",
        "evidence",
    }
)
EVIDENCE_REQUIRED_KEYS = frozenset(
    {
        "course_fee_vnd",
        "matched_schedule_slots",
        "course_branch",
        "missing_prereq_codes",
    }
)
REVIEW_REQUIRED_KEYS = frozenset(
    {
        "schema_version",
        "slate_sha256",
        "catalog_version",
        "reviewer_id",
        "query_id",
        "candidate_id",
        "judgment",
        "evidence_basis",
        "reviewed_utc",
    }
)

# Explicit deny-lists for PII, raw text, behavioral outcome proxies, and merging.
FORBIDDEN_PII_OR_TEXT_KEYS = frozenset(
    {
        "query_text",
        "raw_query",
        "text",
        "prompt",
        "description",
        "title",
        "course_name",
        "student_id",
        "user_id",
        "learner_id",
        "subject_id",
        "email",
        "phone",
        "mobile",
        "full_name",
        "name",
        "reviewer_name",
        "address",
        "cccd",
        "cmnd",
        "national_id",
        "ip_address",
        "raw_text",
    }
)
FORBIDDEN_OUTCOME_OR_MERGE_KEYS = frozenset(
    {
        "clicked",
        "click",
        "clicks",
        "click_count",
        "ctr",
        "enrolled",
        "enrollment",
        "enrollments",
        "enrollment_status",
        "conversion",
        "converted",
        "purchase",
        "purchased",
        "revenue",
        "outcome",
        "qrel",
        "relevance_label",
        "proxy_label",
        "pseudo_label",
        "auto_label",
        "avg_label",
        "average_judgment",
        "consensus_label",
        "merged_label",
        "adjudicated_label",
        "other_reviewer_judgment",
        "peer_judgment",
        "ndcg",
        "map",
        "mrr",
        "auc",
        "loss",
    }
)

# Regex patterns for strict opaque identifiers, timestamps, hashes, and PII.
OPAQUE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{3,63}$")
CATALOG_VERSION_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{3,63}$")
SHA256_HEX_RE = re.compile(r"^[0-9a-f]{64}$")
UTC_TIMESTAMP_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$"
)

PII_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PII_VN_PHONE_RE = re.compile(r"(?:^|[^0-9])(?:\+?84|0)(?:3|5|7|8|9)\d{8}(?:$|[^0-9])")
PII_LONG_DIGITS_RE = re.compile(r"(?:^|[^0-9])\d{9,15}(?:$|[^0-9])")
PII_URL_RE = re.compile(r"https?://|www\.", re.IGNORECASE)


class ValidationError(ValueError):
    """Raised whenever any input, schema, PII, coverage, or leakage rule fails."""


@dataclasses.dataclass(frozen=True)
class CandidateRecord:
    candidate_id: str
    course_group_id: str
    catalog_version: str
    budget_ok: bool
    schedule_ok: bool
    branch_ok: bool
    prerequisites_ok: bool
    eligible: bool


@dataclasses.dataclass(frozen=True)
class QuerySlateRecord:
    slate_id: str
    query_id: str
    query_family_id: str
    catalog_version: str
    snapshot_utc_raw: str
    snapshot_dt: datetime.datetime
    split: str
    candidates: dict[str, CandidateRecord]


@dataclasses.dataclass(frozen=True)
class ReviewerBundle:
    reviewer_id: str
    judgments: dict[tuple[str, str], int | str]


def _is_strict_int(value: Any) -> bool:
    return type(value) is int


def _is_strict_bool(value: Any) -> bool:
    return type(value) is bool


def _is_strict_str(value: Any) -> bool:
    return type(value) is str


def _reject_duplicate_json_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    obj: dict[str, Any] = {}
    for key, val in pairs:
        if key in obj:
            raise ValidationError(f"Duplicate JSON key '{key}' in JSONL record")
        obj[key] = val
    return obj


def _reject_json_constant(token: str) -> Any:
    raise ValidationError(f"Non-standard JSON numeric constant '{token}' is prohibited")


def _validate_dict_keys(
    obj: Any, required_keys: frozenset[str], context: str
) -> dict[str, Any]:
    if type(obj) is not dict:
        raise ValidationError(f"{context}: expected JSON object, got {type(obj).__name__}")
    for key in obj:
        lower = key.lower()
        if lower in FORBIDDEN_PII_OR_TEXT_KEYS:
            raise ValidationError(
                f"{context}: forbidden PII or raw-text field '{key}'"
            )
        if lower in FORBIDDEN_OUTCOME_OR_MERGE_KEYS:
            raise ValidationError(
                f"{context}: forbidden outcome-proxy or auto-merge field '{key}'"
            )
    present = set(obj.keys())
    missing = sorted(required_keys - present)
    if missing:
        raise ValidationError(f"{context}: missing required field(s): {missing}")
    extra = sorted(present - required_keys)
    if extra:
        raise ValidationError(f"{context}: unexpected field(s): {extra}")
    return obj


def _assert_no_pii_in_token(value: str, context: str) -> None:
    if any(ch.isspace() for ch in value):
        raise ValidationError(
            f"{context}: whitespace/free-text is prohibited in opaque identifier"
        )
    if not value.isascii():
        raise ValidationError(
            f"{context}: non-ASCII text is prohibited in opaque identifier"
        )
    if PII_EMAIL_RE.search(value):
        raise ValidationError(f"{context}: email-like PII detected")
    if PII_URL_RE.search(value):
        raise ValidationError(f"{context}: URL-like string detected")
    if PII_VN_PHONE_RE.search(value):
        raise ValidationError(f"{context}: phone-number-like PII detected")
    if PII_LONG_DIGITS_RE.search(value):
        raise ValidationError(
            f"{context}: 9-15 digit sequence (phone/national-ID-like PII) detected"
        )


def _validate_opaque_id(value: Any, context: str) -> str:
    if not _is_strict_str(value):
        raise ValidationError(f"{context}: expected string, got {type(value).__name__}")
    _assert_no_pii_in_token(value, context)
    if not OPAQUE_ID_RE.fullmatch(value):
        raise ValidationError(
            f"{context}: value does not match opaque ID pattern {OPAQUE_ID_RE.pattern}"
        )
    return value


def _validate_catalog_version(value: Any, context: str) -> str:
    if not _is_strict_str(value):
        raise ValidationError(f"{context}: expected string, got {type(value).__name__}")
    _assert_no_pii_in_token(value, context)
    if not CATALOG_VERSION_RE.fullmatch(value):
        raise ValidationError(
            f"{context}: invalid catalog_version format"
        )
    return value


def _validate_opaque_code_list(
    value: Any, context: str, *, allow_empty: bool
) -> list[str]:
    if type(value) is not list:
        raise ValidationError(f"{context}: expected list, got {type(value).__name__}")
    if not allow_empty and len(value) == 0:
        raise ValidationError(f"{context}: list must be non-empty")
    seen: set[str] = set()
    result: list[str] = []
    for idx, item in enumerate(value):
        code = _validate_opaque_id(item, f"{context}[{idx}]")
        if code in seen:
            raise ValidationError(f"{context}: duplicate code '{code}'")
        seen.add(code)
        result.append(code)
    return result


def _parse_utc_timestamp(value: Any, context: str) -> tuple[str, datetime.datetime]:
    if not _is_strict_str(value):
        raise ValidationError(f"{context}: expected UTC ISO-8601 string")
    if not UTC_TIMESTAMP_RE.fullmatch(value):
        raise ValidationError(
            f"{context}: timestamp must match strict UTC ISO-8601 ending in 'Z'"
        )
    try:
        dt = datetime.datetime.fromisoformat(value[:-1] + "+00:00")
    except ValueError as exc:
        raise ValidationError(f"{context}: invalid calendar timestamp: {exc}") from exc
    if dt.tzinfo != datetime.timezone.utc:
        raise ValidationError(f"{context}: timestamp must be UTC")
    return value, dt


def _read_jsonl_objects(path: pathlib.Path, label: str) -> list[dict[str, Any]]:
    if not path.exists():
        raise ValidationError(f"{label}: file does not exist")
    if not path.is_file():
        raise ValidationError(f"{label}: path is not a regular file")
    try:
        with path.open("rb") as f:
            raw = f.read(8 * 1024 * 1024 + 1)
        if len(raw) > 8 * 1024 * 1024:
            raise ValidationError(f"{label}: input exceeds 8 MiB pilot cap")
        raw_text = raw.decode("utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ValidationError(f"{label}: unable to read UTF-8 file: {exc}") from exc
    if not raw_text:
        raise ValidationError(f"{label}: file is empty")
    lines = raw_text.splitlines()
    if not lines:
        raise ValidationError(f"{label}: file contains no JSONL lines")
    records: list[dict[str, Any]] = []
    for line_no, line in enumerate(lines, start=1):
        if not line.strip():
            raise ValidationError(f"{label}: line {line_no} is blank (blank lines prohibited)")
        try:
            parsed = json.loads(
                line,
                object_pairs_hook=_reject_duplicate_json_keys,
                parse_constant=_reject_json_constant,
            )
        except ValidationError:
            raise
        except json.JSONDecodeError as exc:
            raise ValidationError(f"{label}: line {line_no} invalid JSON: {exc}") from exc
        if type(parsed) is not dict:
            raise ValidationError(
                f"{label}: line {line_no} must be a JSON object, got {type(parsed).__name__}"
            )
        records.append(parsed)
    return records


def compute_slate_hash(slate_records: list[dict[str, Any]]) -> str:
    """Compute canonical SHA-256 hex digest for frozen slate JSONL records."""
    canonical_lines = [
        json.dumps(rec, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
        for rec in slate_records
    ]
    payload = ("\n".join(canonical_lines) + "\n").encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def _parse_and_validate_slate(
    path: pathlib.Path,
) -> tuple[str, str, list[QuerySlateRecord], dict[str, QuerySlateRecord]]:
    raw_records = _read_jsonl_objects(path, "slate")

    slate_ids: set[str] = set()
    queries_by_id: dict[str, QuerySlateRecord] = {}
    ordered_queries: list[QuerySlateRecord] = []
    candidate_to_group: dict[str, str] = {}
    immutable_catalog_version: str | None = None

    for idx, raw in enumerate(raw_records, start=1):
        ctx = f"slate[line {idx}]"
        rec = _validate_dict_keys(raw, SLATE_REQUIRED_KEYS, ctx)

        if not _is_strict_str(rec["schema_version"]) or rec["schema_version"] != SLATE_SCHEMA_VERSION:
            raise ValidationError(
                f"{ctx}.schema_version: expected '{SLATE_SCHEMA_VERSION}'"
            )

        slate_id = _validate_opaque_id(rec["slate_id"], f"{ctx}.slate_id")
        if slate_id in slate_ids:
            raise ValidationError(f"{ctx}.slate_id: duplicate slate_id")
        slate_ids.add(slate_id)

        query_id = _validate_opaque_id(rec["query_id"], f"{ctx}.query_id")
        if query_id in queries_by_id:
            raise ValidationError(f"{ctx}.query_id: duplicate query_id")

        query_family_id = _validate_opaque_id(
            rec["query_family_id"], f"{ctx}.query_family_id"
        )
        cat_ver = _validate_catalog_version(
            rec["catalog_version"], f"{ctx}.catalog_version"
        )
        if immutable_catalog_version is None:
            immutable_catalog_version = cat_ver
        elif cat_ver != immutable_catalog_version:
            raise ValidationError(
                f"{ctx}.catalog_version: inconsistent catalog version across frozen slate"
            )

        snap_raw, snap_dt = _parse_utc_timestamp(
            rec["snapshot_utc"], f"{ctx}.snapshot_utc"
        )

        split = rec["split"]
        if not _is_strict_str(split) or split not in VALID_SPLITS:
            raise ValidationError(
                f"{ctx}.split: must be one of {list(ORDERED_SPLITS)}"
            )

        constraints = _validate_dict_keys(
            rec["query_constraints"], CONSTRAINTS_REQUIRED_KEYS, f"{ctx}.query_constraints"
        )
        max_budget = constraints["max_budget_vnd"]
        if not _is_strict_int(max_budget) or max_budget < 0:
            raise ValidationError(
                f"{ctx}.query_constraints.max_budget_vnd: expected non-negative int"
            )
        schedule_slots = set(
            _validate_opaque_code_list(
                constraints["schedule_slots"],
                f"{ctx}.query_constraints.schedule_slots",
                allow_empty=False,
            )
        )
        allowed_branches = set(
            _validate_opaque_code_list(
                constraints["allowed_branches"],
                f"{ctx}.query_constraints.allowed_branches",
                allow_empty=False,
            )
        )
        completed_prereqs = set(
            _validate_opaque_code_list(
                constraints["completed_prereq_codes"],
                f"{ctx}.query_constraints.completed_prereq_codes",
                allow_empty=True,
            )
        )

        raw_candidates = rec["candidates"]
        if type(raw_candidates) is not list or len(raw_candidates) < 2:
            raise ValidationError(
                f"{ctx}.candidates: each query group must contain at least 2 candidates"
            )

        candidates_map: dict[str, CandidateRecord] = {}
        for c_idx, raw_cand in enumerate(raw_candidates):
            c_ctx = f"{ctx}.candidates[{c_idx}]"
            cand = _validate_dict_keys(raw_cand, CANDIDATE_REQUIRED_KEYS, c_ctx)
            cand_id = _validate_opaque_id(cand["candidate_id"], f"{c_ctx}.candidate_id")
            if cand_id in candidates_map:
                raise ValidationError(
                    f"{c_ctx}.candidate_id: duplicate candidate within query group"
                )
            course_group_id = _validate_opaque_id(
                cand["course_group_id"], f"{c_ctx}.course_group_id"
            )
            if cand_id in candidate_to_group:
                if candidate_to_group[cand_id] != course_group_id:
                    raise ValidationError(
                        f"{c_ctx}.course_group_id: candidate maps to multiple course groups"
                    )
            else:
                candidate_to_group[cand_id] = course_group_id

            cand_cat_ver = _validate_catalog_version(
                cand["catalog_version"], f"{c_ctx}.catalog_version"
            )
            if cand_cat_ver != immutable_catalog_version:
                raise ValidationError(
                    f"{c_ctx}.catalog_version: candidate catalog_version mismatches slate"
                )

            elig = _validate_dict_keys(
                cand["eligibility"], ELIGIBILITY_REQUIRED_KEYS, f"{c_ctx}.eligibility"
            )
            for flag_name in (
                "budget_ok",
                "schedule_ok",
                "branch_ok",
                "prerequisites_ok",
                "eligible",
            ):
                if not _is_strict_bool(elig[flag_name]):
                    raise ValidationError(
                        f"{c_ctx}.eligibility.{flag_name}: expected strict boolean"
                    )

            ev = _validate_dict_keys(
                elig["evidence"], EVIDENCE_REQUIRED_KEYS, f"{c_ctx}.eligibility.evidence"
            )
            course_fee = ev["course_fee_vnd"]
            if not _is_strict_int(course_fee) or course_fee < 0:
                raise ValidationError(
                    f"{c_ctx}.eligibility.evidence.course_fee_vnd: expected non-negative int"
                )
            matched_slots = set(
                _validate_opaque_code_list(
                    ev["matched_schedule_slots"],
                    f"{c_ctx}.eligibility.evidence.matched_schedule_slots",
                    allow_empty=True,
                )
            )
            if not matched_slots.issubset(schedule_slots):
                raise ValidationError(
                    f"{c_ctx}.eligibility.evidence.matched_schedule_slots: "
                    "contains slot not present in query_constraints.schedule_slots"
                )
            course_branch = _validate_opaque_id(
                ev["course_branch"], f"{c_ctx}.eligibility.evidence.course_branch"
            )
            missing_prereqs = set(
                _validate_opaque_code_list(
                    ev["missing_prereq_codes"],
                    f"{c_ctx}.eligibility.evidence.missing_prereq_codes",
                    allow_empty=True,
                )
            )
            if not missing_prereqs.isdisjoint(completed_prereqs):
                raise ValidationError(
                    f"{c_ctx}.eligibility.evidence.missing_prereq_codes: "
                    "contradicts query_constraints.completed_prereq_codes"
                )

            # Cross-verify all four hard constraints and overall eligibility.
            expected_budget_ok = course_fee <= max_budget
            expected_schedule_ok = len(matched_slots) > 0
            expected_branch_ok = course_branch in allowed_branches
            expected_prereq_ok = len(missing_prereqs) == 0
            expected_eligible = (
                expected_budget_ok
                and expected_schedule_ok
                and expected_branch_ok
                and expected_prereq_ok
            )

            if elig["budget_ok"] is not expected_budget_ok:
                raise ValidationError(
                    f"{c_ctx}.eligibility.budget_ok contradicts course_fee_vnd vs max_budget_vnd"
                )
            if elig["schedule_ok"] is not expected_schedule_ok:
                raise ValidationError(
                    f"{c_ctx}.eligibility.schedule_ok contradicts matched_schedule_slots"
                )
            if elig["branch_ok"] is not expected_branch_ok:
                raise ValidationError(
                    f"{c_ctx}.eligibility.branch_ok contradicts course_branch vs allowed_branches"
                )
            if elig["prerequisites_ok"] is not expected_prereq_ok:
                raise ValidationError(
                    f"{c_ctx}.eligibility.prerequisites_ok contradicts missing_prereq_codes"
                )
            if elig["eligible"] is not expected_eligible:
                raise ValidationError(
                    f"{c_ctx}.eligibility.eligible contradicts hard-constraint flags"
                )

            candidates_map[cand_id] = CandidateRecord(
                candidate_id=cand_id,
                course_group_id=course_group_id,
                catalog_version=cand_cat_ver,
                budget_ok=expected_budget_ok,
                schedule_ok=expected_schedule_ok,
                branch_ok=expected_branch_ok,
                prerequisites_ok=expected_prereq_ok,
                eligible=expected_eligible,
            )

        q_record = QuerySlateRecord(
            slate_id=slate_id,
            query_id=query_id,
            query_family_id=query_family_id,
            catalog_version=cat_ver,
            snapshot_utc_raw=snap_raw,
            snapshot_dt=snap_dt,
            split=split,
            candidates=candidates_map,
        )
        queries_by_id[query_id] = q_record
        ordered_queries.append(q_record)

    assert immutable_catalog_version is not None
    slate_sha256 = compute_slate_hash(raw_records)
    return slate_sha256, immutable_catalog_version, ordered_queries, queries_by_id


def _parse_and_validate_reviewer_file(
    path: pathlib.Path,
    role_label: str,
    expected_slate_sha256: str,
    expected_catalog_version: str,
    queries_by_id: dict[str, QuerySlateRecord],
    expected_eligible_pairs: set[tuple[str, str]],
) -> ReviewerBundle:
    raw_records = _read_jsonl_objects(path, role_label)

    reviewer_id: str | None = None
    judgments: dict[tuple[str, str], int | str] = {}

    for idx, raw in enumerate(raw_records, start=1):
        ctx = f"{role_label}[line {idx}]"
        rec = _validate_dict_keys(raw, REVIEW_REQUIRED_KEYS, ctx)

        if not _is_strict_str(rec["schema_version"]) or rec["schema_version"] != REVIEW_SCHEMA_VERSION:
            raise ValidationError(
                f"{ctx}.schema_version: expected '{REVIEW_SCHEMA_VERSION}'"
            )

        slate_hash = rec["slate_sha256"]
        if not _is_strict_str(slate_hash) or not SHA256_HEX_RE.fullmatch(slate_hash):
            raise ValidationError(f"{ctx}.slate_sha256: expected 64-char lowercase hex digest")
        if slate_hash != expected_slate_sha256:
            raise ValidationError(
                f"{ctx}.slate_sha256: does not match frozen slate SHA-256"
            )

        cat_ver = _validate_catalog_version(rec["catalog_version"], f"{ctx}.catalog_version")
        if cat_ver != expected_catalog_version:
            raise ValidationError(
                f"{ctx}.catalog_version: does not match frozen slate catalog_version"
            )

        rev_id = _validate_opaque_id(rec["reviewer_id"], f"{ctx}.reviewer_id")
        if reviewer_id is None:
            reviewer_id = rev_id
        elif rev_id != reviewer_id:
            raise ValidationError(
                f"{ctx}.reviewer_id: inconsistent reviewer_id within single reviewer file"
            )

        evidence_basis = rec["evidence_basis"]
        if not _is_strict_str(evidence_basis) or evidence_basis != REQUIRED_EVIDENCE_BASIS:
            raise ValidationError(
                f"{ctx}.evidence_basis: must equal '{REQUIRED_EVIDENCE_BASIS}' "
                "(click/enrollment/behavioral/model proxies are prohibited)"
            )

        query_id = _validate_opaque_id(rec["query_id"], f"{ctx}.query_id")
        candidate_id = _validate_opaque_id(rec["candidate_id"], f"{ctx}.candidate_id")

        if query_id not in queries_by_id:
            raise ValidationError(f"{ctx}.query_id: unknown query_id not present in frozen slate")
        q_rec = queries_by_id[query_id]
        if candidate_id not in q_rec.candidates:
            raise ValidationError(
                f"{ctx}.candidate_id: unknown candidate_id not present in query slate"
            )

        cand_rec = q_rec.candidates[candidate_id]
        if not cand_rec.eligible:
            raise ValidationError(
                f"{ctx}: reviewing an ineligible candidate is strictly prohibited"
            )

        pair = (query_id, candidate_id)
        if pair in judgments:
            raise ValidationError(
                f"{ctx}: duplicate (query_id, candidate_id) judgment in reviewer file"
            )

        raw_judgment = rec["judgment"]
        if _is_strict_int(raw_judgment) and raw_judgment in VALID_ORDINAL_GRADES:
            judgment: int | str = raw_judgment
        elif _is_strict_str(raw_judgment) and raw_judgment == UNCERTAIN_TOKEN:
            judgment = UNCERTAIN_TOKEN
        else:
            raise ValidationError(
                f"{ctx}.judgment: must be strict int in {{0, 1, 2, 3}} or '{UNCERTAIN_TOKEN}'"
            )

        _, reviewed_dt = _parse_utc_timestamp(rec["reviewed_utc"], f"{ctx}.reviewed_utc")
        if reviewed_dt < q_rec.snapshot_dt:
            raise ValidationError(
                f"{ctx}.reviewed_utc: review timestamp precedes frozen slate snapshot_utc"
            )

        judgments[pair] = judgment

    assert reviewer_id is not None

    rated_pairs = set(judgments.keys())
    missing_pairs = expected_eligible_pairs - rated_pairs
    if missing_pairs:
        raise ValidationError(
            f"{role_label}: incomplete coverage of eligible candidates "
            f"({len(missing_pairs)} eligible candidate(s) missing)"
        )
    unexpected_pairs = rated_pairs - expected_eligible_pairs
    if unexpected_pairs:
        raise ValidationError(
            f"{role_label}: contains {len(unexpected_pairs)} unexpected pair(s)"
        )

    return ReviewerBundle(reviewer_id=reviewer_id, judgments=judgments)


def _check_leakage(queries: list[QuerySlateRecord]) -> dict[str, Any]:
    family_splits: dict[str, set[str]] = collections.defaultdict(set)
    group_splits: dict[str, set[str]] = collections.defaultdict(set)
    split_times: dict[str, list[tuple[datetime.datetime, str]]] = collections.defaultdict(list)

    for q in queries:
        family_splits[q.query_family_id].add(q.split)
        split_times[q.split].append((q.snapshot_dt, q.snapshot_utc_raw))
        for cand in q.candidates.values():
            group_splits[cand.course_group_id].add(q.split)

    cross_split_families = sum(1 for splits in family_splits.values() if len(splits) > 1)
    if cross_split_families > 0:
        raise ValidationError(
            f"Leakage violation: {cross_split_families} query family(ies) span multiple splits"
        )

    cross_split_groups = sum(1 for splits in group_splits.values() if len(splits) > 1)
    if cross_split_groups > 0:
        raise ValidationError(
            f"Leakage violation: {cross_split_groups} catalog course group(s) span multiple splits"
        )

    splits_present = [s for s in ORDERED_SPLITS if s in split_times]
    split_windows_utc: dict[str, dict[str, str]] = {}
    split_bounds_dt: dict[str, tuple[datetime.datetime, datetime.datetime]] = {}
    for split_name in splits_present:
        entries = split_times[split_name]
        min_dt, min_raw = min(entries, key=lambda x: x[0])
        max_dt, max_raw = max(entries, key=lambda x: x[0])
        split_bounds_dt[split_name] = (min_dt, max_dt)
        split_windows_utc[split_name] = {
            "min_snapshot_utc": min_raw,
            "max_snapshot_utc": max_raw,
        }

    adjacent_gaps: dict[str, float] = {}
    for left, right in zip(splits_present, splits_present[1:]):
        left_max = split_bounds_dt[left][1]
        right_min = split_bounds_dt[right][0]
        gap_seconds = (right_min - left_max).total_seconds()
        if gap_seconds <= 0.0:
            raise ValidationError(
                f"Chronological leakage violation: split '{left}' max snapshot_utc "
                f"is not strictly earlier than split '{right}' min snapshot_utc"
            )
        adjacent_gaps[f"{left}_to_{right}"] = round(gap_seconds, 3)

    return {
        "passed": True,
        "query_family_split_isolation_passed": True,
        "query_family_cross_split_count": 0,
        "course_group_split_isolation_passed": True,
        "course_group_cross_split_count": 0,
        "chronological_split_boundaries_passed": True,
        "splits_present": splits_present,
        "split_time_windows_utc": split_windows_utc,
        "adjacent_boundary_gaps_seconds": adjacent_gaps,
    }


def _compute_quadratic_weighted_kappa(
    numeric_pairs: list[tuple[int, int]],
    total_eligible: int,
) -> dict[str, Any]:
    n = len(numeric_pairs)
    base: dict[str, Any] = {
        "method": "quadratic_weighted_cohen_kappa",
        "meaningful": False,
        "value": None,
        "evaluated_pair_count": n,
    }
    if n < MIN_PAIRS_FOR_MEANINGFUL_KAPPA:
        base["reason"] = "insufficient_dual_numeric_pairs"
        return base
    if total_eligible <= 0 or (n / total_eligible) < MIN_NUMERIC_COVERAGE_FOR_KAPPA:
        base["reason"] = "excessive_uncertain_rate"
        return base

    num_grades = 4  # ordinal grades {0, 1, 2, 3}
    observed = [[0] * num_grades for _ in range(num_grades)]
    row_totals = [0] * num_grades
    col_totals = [0] * num_grades
    for a, b in numeric_pairs:
        observed[a][b] += 1
        row_totals[a] += 1
        col_totals[b] += 1

    distinct_a = sum(1 for c in row_totals if c > 0)
    distinct_b = sum(1 for c in col_totals if c > 0)

    denom_scale = float((num_grades - 1) ** 2)  # 9.0
    obs_disagreement = 0.0
    exp_disagreement = 0.0
    for i in range(num_grades):
        for j in range(num_grades):
            weight = ((i - j) ** 2) / denom_scale
            obs_disagreement += weight * (observed[i][j] / n)
            exp_disagreement += weight * ((row_totals[i] * col_totals[j]) / (n * n))

    if exp_disagreement <= 1e-12:
        base["reason"] = "zero_expected_disagreement"
        return base
    if distinct_a < 2 or distinct_b < 2:
        base["reason"] = "single_grade_marginal_distribution"
        return base

    kappa = 1.0 - (obs_disagreement / exp_disagreement)
    if not math.isfinite(kappa):
        base["reason"] = "non_finite_kappa"
        return base

    base["meaningful"] = True
    base["value"] = round(kappa, 6)
    base["reason"] = "computed"
    return base


def validate_pilot_files(
    slate_path: pathlib.Path,
    reviewer_a_path: pathlib.Path,
    reviewer_b_path: pathlib.Path,
    *, expected_slate_sha256: str,
) -> dict[str, Any]:
    """Validate frozen slate + two independent reviewer JSONL files and return aggregate."""
    if not slate_path.exists():
        raise ValidationError("slate: file does not exist")
    if not reviewer_a_path.exists():
        raise ValidationError("reviewer_a: file does not exist")
    if not reviewer_b_path.exists():
        raise ValidationError("reviewer_b: file does not exist")

    resolved_slate = slate_path.resolve()
    resolved_a = reviewer_a_path.resolve()
    resolved_b = reviewer_b_path.resolve()

    if resolved_a == resolved_b or reviewer_a_path.samefile(reviewer_b_path):
        raise ValidationError(
            "Independent review files must be separate; reviewer_a and reviewer_b point to the same file"
        )
    if (resolved_a == resolved_slate or resolved_b == resolved_slate
            or reviewer_a_path.samefile(slate_path) or reviewer_b_path.samefile(slate_path)):
        raise ValidationError("Reviewer file path must not equal slate file path")

    slate_sha256, catalog_version, queries, queries_by_id = _parse_and_validate_slate(
        slate_path
    )

    if not isinstance(expected_slate_sha256, str) or not SHA256_HEX_RE.fullmatch(expected_slate_sha256) or slate_sha256 != expected_slate_sha256:
        raise ValidationError("Slate SHA-256 does not match trusted pre-review manifest")
    expected_eligible_pairs: set[tuple[str, str]] = set()
    for q in queries:
        for cand_id, cand in q.candidates.items():
            if cand.eligible:
                expected_eligible_pairs.add((q.query_id, cand_id))

    if not expected_eligible_pairs:
        raise ValidationError(
            "Frozen slate contains zero eligible candidates across all queries"
        )

    leakage_report = _check_leakage(queries)

    bundle_a = _parse_and_validate_reviewer_file(
        reviewer_a_path,
        "reviewer_a",
        slate_sha256,
        catalog_version,
        queries_by_id,
        expected_eligible_pairs,
    )
    bundle_b = _parse_and_validate_reviewer_file(
        reviewer_b_path,
        "reviewer_b",
        slate_sha256,
        catalog_version,
        queries_by_id,
        expected_eligible_pairs,
    )

    if bundle_a.reviewer_id == bundle_b.reviewer_id:
        raise ValidationError(
            "Reviewer IDs must be distinct across reviewer_a and reviewer_b"
        )

    # Eligibility and coverage aggregates (no raw IDs, no raw text, no labels).
    total_queries = len(queries)
    total_candidates = 0
    eligible_candidates = 0
    ineligible_candidates = 0
    queries_zero_eligible = 0
    queries_multiple_eligible = 0
    fail_budget = 0
    fail_schedule = 0
    fail_branch = 0
    fail_prereq = 0
    cands_per_query: list[int] = []
    elig_per_query: list[int] = []

    all_families: set[str] = set()
    all_groups: set[str] = set()
    split_stats: dict[str, dict[str, Any]] = {}
    split_families: dict[str, set[str]] = collections.defaultdict(set)
    split_groups: dict[str, set[str]] = collections.defaultdict(set)

    for q in queries:
        all_families.add(q.query_family_id)
        split_families[q.split].add(q.query_family_id)
        s_bucket = split_stats.setdefault(
            q.split,
            {
                "queries": 0,
                "total_candidates": 0,
                "eligible_candidates": 0,
                "ineligible_candidates": 0,
            },
        )
        s_bucket["queries"] += 1

        q_total = len(q.candidates)
        q_elig = 0
        for cand in q.candidates.values():
            total_candidates += 1
            s_bucket["total_candidates"] += 1
            all_groups.add(cand.course_group_id)
            split_groups[q.split].add(cand.course_group_id)
            if cand.eligible:
                eligible_candidates += 1
                s_bucket["eligible_candidates"] += 1
                q_elig += 1
            else:
                ineligible_candidates += 1
                s_bucket["ineligible_candidates"] += 1
                if not cand.budget_ok:
                    fail_budget += 1
                if not cand.schedule_ok:
                    fail_schedule += 1
                if not cand.branch_ok:
                    fail_branch += 1
                if not cand.prerequisites_ok:
                    fail_prereq += 1

        cands_per_query.append(q_total)
        elig_per_query.append(q_elig)
        if q_elig == 0:
            queries_zero_eligible += 1
        elif q_elig >= 2:
            queries_multiple_eligible += 1

    ordered_split_counts: dict[str, dict[str, int]] = {}
    for split_name in leakage_report["splits_present"]:
        sb = split_stats[split_name]
        ordered_split_counts[split_name] = {
            "queries": sb["queries"],
            "total_candidates": sb["total_candidates"],
            "eligible_candidates": sb["eligible_candidates"],
            "ineligible_candidates": sb["ineligible_candidates"],
            "distinct_query_families": len(split_families[split_name]),
            "distinct_course_groups": len(split_groups[split_name]),
        }

    # Agreement & adjudication counts (NO auto-averaging, NO labels in output).
    numeric_pairs: list[tuple[int, int]] = []
    both_uncertain = 0
    one_uncertain = 0
    exact_ordinal_agree = 0
    exact_all_agree = 0
    adjacent_disagree = 0
    major_disagree = 0

    for pair in sorted(expected_eligible_pairs):
        val_a = bundle_a.judgments[pair]
        val_b = bundle_b.judgments[pair]
        if val_a == UNCERTAIN_TOKEN and val_b == UNCERTAIN_TOKEN:
            both_uncertain += 1
            exact_all_agree += 1
        elif val_a == UNCERTAIN_TOKEN or val_b == UNCERTAIN_TOKEN:
            one_uncertain += 1
        else:
            assert _is_strict_int(val_a) and _is_strict_int(val_b)
            numeric_pairs.append((val_a, val_b))
            diff = abs(val_a - val_b)
            if diff == 0:
                exact_ordinal_agree += 1
                exact_all_agree += 1
            elif diff == 1:
                adjacent_disagree += 1
            else:
                major_disagree += 1

    both_numeric_count = len(numeric_pairs)
    either_uncertain_count = both_uncertain + one_uncertain
    numeric_disagreement_count = adjacent_disagree + major_disagree
    # Every disagreement AND every uncertain pair (including both-uncertain) requires adjudication.
    adjudication_needed_count = numeric_disagreement_count + either_uncertain_count

    exact_ordinal_rate = (
        round(exact_ordinal_agree / both_numeric_count, 6)
        if both_numeric_count > 0
        else None
    )
    uncertain_rate = round(either_uncertain_count / eligible_candidates, 6)
    weighted_kappa = _compute_quadratic_weighted_kappa(
        numeric_pairs, eligible_candidates
    )

    pilot_checks = {
        "queries_met": total_queries >= PILOT_MIN_QUERIES,
        "eligible_candidates_met": eligible_candidates >= PILOT_MIN_ELIGIBLE_CANDIDATES,
        "dual_numeric_pairs_met": both_numeric_count >= PILOT_MIN_DUAL_NUMERIC_PAIRS,
        "chronological_splits_met": (
            len(leakage_report["splits_present"]) >= PILOT_MIN_CHRONOLOGICAL_SPLITS
        ),
        "uncertain_rate_within_limit": uncertain_rate <= PILOT_MAX_UNCERTAIN_RATE,
        "query_families_met": len(all_families) >= PILOT_MIN_QUERY_FAMILIES,
        "course_groups_met": len(all_groups) >= PILOT_MIN_COURSE_GROUPS,
        "weighted_kappa_meaningful": bool(weighted_kappa["meaningful"]),
    }

    return {
        "schema_version": AGGREGATE_SCHEMA_VERSION,
        "pilot_scope": "offline_dual_reviewer_annotation_pilot_only",
        "evaluates_model_quality": False,
        "slate_sha256": slate_sha256,
        "integrity_checks": {
            "single_immutable_catalog_version": True,
            "slate_hash_matched_both_reviewers": True,
            "trusted_pre_review_slate_hash_matched": True,
            "reviewer_ids_distinct": True,
            "reviewer_files_distinct": True,
            "independent_rubric_basis_declared": True,
            "human_independence_not_proven": True,
            "catalog_evidence_truth_not_proven": True,
            "training_allowed": False,
            "ineligible_review_prohibited_enforced": True,
            "no_outcome_proxy_fields": True,
            "no_pii_detected": True,
            "no_auto_averaging_applied": True,
        },
        "eligibility_summary": {
            "total_queries": total_queries,
            "total_candidates": total_candidates,
            "eligible_candidates": eligible_candidates,
            "ineligible_candidates": ineligible_candidates,
            "eligible_rate": round(eligible_candidates / total_candidates, 6),
            "queries_with_zero_eligible": queries_zero_eligible,
            "queries_with_multiple_eligible": queries_multiple_eligible,
            "ineligibility_constraint_failures": {
                "budget": fail_budget,
                "schedule": fail_schedule,
                "branch": fail_branch,
                "prerequisites": fail_prereq,
            },
        },
        "coverage_summary": {
            "eligible_pairs_expected": eligible_candidates,
            "reviewer_a_eligible_rated": len(bundle_a.judgments),
            "reviewer_b_eligible_rated": len(bundle_b.judgments),
            "dual_rated_eligible": eligible_candidates,
            "dual_coverage_rate": 1.0,
            "candidates_per_query": {
                "min": min(cands_per_query),
                "max": max(cands_per_query),
                "mean": round(sum(cands_per_query) / total_queries, 4),
            },
            "eligible_per_query": {
                "min": min(elig_per_query),
                "max": max(elig_per_query),
                "mean": round(sum(elig_per_query) / total_queries, 4),
            },
            "splits": ordered_split_counts,
        },
        "agreement_summary": {
            "dual_rated_eligible_pairs": eligible_candidates,
            "both_numeric_pairs": both_numeric_count,
            "either_uncertain_pairs": either_uncertain_count,
            "both_uncertain_pairs": both_uncertain,
            "one_uncertain_pairs": one_uncertain,
            "uncertain_rate": uncertain_rate,
            "exact_ordinal_agreement_count": exact_ordinal_agree,
            "exact_ordinal_agreement_rate": exact_ordinal_rate,
            "exact_all_rating_agreement_count": exact_all_agree,
            "exact_all_rating_agreement_rate": round(
                exact_all_agree / eligible_candidates, 6
            ),
            "numeric_disagreement_count": numeric_disagreement_count,
            "adjacent_ordinal_disagreement_count": adjacent_disagree,
            "major_ordinal_disagreement_count": major_disagree,
            "adjudication_needed_count": adjudication_needed_count,
            "adjudication_needed_rate": round(
                adjudication_needed_count / eligible_candidates, 6
            ),
            "weighted_kappa": weighted_kappa,
        },
        "leakage_checks": leakage_report,
        "pilot_minimum_requirements": {
            "note": (
                "Minimum operational readiness checklist for an offline dual-reviewer "
                "pilot only; NOT a ranking quality or model evaluation."
            ),
            "thresholds": {
                "min_queries": PILOT_MIN_QUERIES,
                "min_eligible_candidates": PILOT_MIN_ELIGIBLE_CANDIDATES,
                "min_dual_numeric_pairs": PILOT_MIN_DUAL_NUMERIC_PAIRS,
                "min_chronological_splits": PILOT_MIN_CHRONOLOGICAL_SPLITS,
                "max_uncertain_rate": PILOT_MAX_UNCERTAIN_RATE,
                "min_query_families": PILOT_MIN_QUERY_FAMILIES,
                "min_course_groups": PILOT_MIN_COURSE_GROUPS,
                "min_pairs_for_weighted_kappa": MIN_PAIRS_FOR_MEANINGFUL_KAPPA,
                "min_numeric_coverage_for_kappa": MIN_NUMERIC_COVERAGE_FOR_KAPPA,
            },
            "checks": pilot_checks,
            "all_pilot_minimums_met": all(pilot_checks.values()),
        },
    }


# ---------------------------------------------------------------------------
# Synthetic Self-Test Suite (16 positive & adversarial tests; 100% synthetic)
# ---------------------------------------------------------------------------

def _write_jsonl(path: pathlib.Path, records: list[dict[str, Any]]) -> None:
    content = "\n".join(json.dumps(r, ensure_ascii=True) for r in records) + "\n"
    path.write_text(content, encoding="utf-8")


def _fmt_utc(dt: datetime.datetime) -> str:
    return dt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _make_synthetic_dataset(
    num_queries: int = 30,
    catalog_version: str = "cat_vn_edu_2026_10_01",
    reviewer_a_id: str = "rev_alpha_01",
    reviewer_b_id: str = "rev_beta_02",
    pair_rating_override: list[tuple[int | str, int | str]] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """Build deterministic, fully synthetic anonymized slate + dual review records."""
    slates: list[dict[str, Any]] = []
    split_bases = {
        "train": datetime.datetime(2026, 10, 1, 8, 0, 0, tzinfo=datetime.timezone.utc),
        "val": datetime.datetime(2026, 10, 10, 8, 0, 0, tzinfo=datetime.timezone.utc),
        "test": datetime.datetime(2026, 10, 20, 8, 0, 0, tzinfo=datetime.timezone.utc),
    }
    split_counters = {"train": 0, "val": 0, "test": 0}

    for i in range(num_queries):
        if num_queries >= 6:
            if i < (num_queries // 2):
                split = "train"
            elif i < (num_queries * 3) // 4:
                split = "val"
            else:
                split = "test"
        else:
            split = "train" if i < max(1, num_queries // 2) else "test"

        offset_idx = split_counters[split]
        split_counters[split] += 1
        snap_dt = split_bases[split] + datetime.timedelta(hours=2 * offset_idx)

        max_budget = 6_000_000
        slots = ["SLOT_EVE_MON_WED", "SLOT_WKND_SAT_AM"]
        branches = ["BR_HN_CG", "BR_ONLINE"]
        completed = ["PRE_ENG_A2"]

        candidates: list[dict[str, Any]] = []
        for j in range(4):
            cand_id = f"cand_{i:03d}_{j:02d}"
            group_id = f"cgrp_{split}_{i:02d}_{j % 2}"
            if j < 3:
                fee = 3_500_000 + j * 500_000
                matched = ["SLOT_EVE_MON_WED"] if j % 2 == 0 else ["SLOT_WKND_SAT_AM"]
                branch = "BR_HN_CG" if j % 2 == 0 else "BR_ONLINE"
                missing: list[str] = []
                b_ok = s_ok = br_ok = p_ok = elig = True
            else:
                # Rotate hard-constraint failures across all four evidence types.
                mode = i % 4
                fee = 8_500_000 if mode == 0 else 4_000_000
                matched = [] if mode == 1 else ["SLOT_EVE_MON_WED"]
                branch = "BR_HCM_Q1" if mode == 2 else "BR_HN_CG"
                missing = ["PRE_IELTS_55"] if mode == 3 else []
                b_ok = fee <= max_budget
                s_ok = len(matched) > 0
                br_ok = branch in branches
                p_ok = len(missing) == 0
                elig = b_ok and s_ok and br_ok and p_ok

            candidates.append(
                {
                    "candidate_id": cand_id,
                    "course_group_id": group_id,
                    "catalog_version": catalog_version,
                    "eligibility": {
                        "budget_ok": b_ok,
                        "schedule_ok": s_ok,
                        "branch_ok": br_ok,
                        "prerequisites_ok": p_ok,
                        "eligible": elig,
                        "evidence": {
                            "course_fee_vnd": fee,
                            "matched_schedule_slots": matched,
                            "course_branch": branch,
                            "missing_prereq_codes": missing,
                        },
                    },
                }
            )

        slates.append(
            {
                "schema_version": SLATE_SCHEMA_VERSION,
                "slate_id": f"slt_{i:04d}",
                "query_id": f"qry_{i:04d}",
                "query_family_id": f"qfam_{split}_{i:04d}",
                "catalog_version": catalog_version,
                "snapshot_utc": _fmt_utc(snap_dt),
                "split": split,
                "query_constraints": {
                    "max_budget_vnd": max_budget,
                    "schedule_slots": slots,
                    "allowed_branches": branches,
                    "completed_prereq_codes": completed,
                },
                "candidates": candidates,
            }
        )

    slate_hash = compute_slate_hash(slates)
    reviews_a: list[dict[str, Any]] = []
    reviews_b: list[dict[str, Any]] = []

    pair_idx = 0
    for slate in slates:
        snap_dt = datetime.datetime.fromisoformat(
            slate["snapshot_utc"][:-1] + "+00:00"
        )
        rev_a_utc = _fmt_utc(snap_dt + datetime.timedelta(days=1))
        rev_b_utc = _fmt_utc(snap_dt + datetime.timedelta(days=1, hours=3))
        for cand in slate["candidates"]:
            if not cand["eligibility"]["eligible"]:
                continue
            if pair_rating_override is not None:
                grade_a, grade_b = pair_rating_override[pair_idx]
            else:
                base_grade = pair_idx % 4
                if pair_idx == 0:
                    grade_a, grade_b = UNCERTAIN_TOKEN, UNCERTAIN_TOKEN
                elif pair_idx % 15 == 0:
                    grade_a, grade_b = UNCERTAIN_TOKEN, base_grade
                elif pair_idx % 29 == 0:
                    grade_a, grade_b = base_grade, 3 - base_grade
                elif pair_idx % 7 == 0:
                    alt = base_grade + 1 if base_grade < 3 else base_grade - 1
                    grade_a, grade_b = base_grade, alt
                else:
                    grade_a, grade_b = base_grade, base_grade

            reviews_a.append(
                {
                    "schema_version": REVIEW_SCHEMA_VERSION,
                    "slate_sha256": slate_hash,
                    "catalog_version": catalog_version,
                    "reviewer_id": reviewer_a_id,
                    "query_id": slate["query_id"],
                    "candidate_id": cand["candidate_id"],
                    "judgment": grade_a,
                    "evidence_basis": REQUIRED_EVIDENCE_BASIS,
                    "reviewed_utc": rev_a_utc,
                }
            )
            reviews_b.append(
                {
                    "schema_version": REVIEW_SCHEMA_VERSION,
                    "slate_sha256": slate_hash,
                    "catalog_version": catalog_version,
                    "reviewer_id": reviewer_b_id,
                    "query_id": slate["query_id"],
                    "candidate_id": cand["candidate_id"],
                    "judgment": grade_b,
                    "evidence_basis": REQUIRED_EVIDENCE_BASIS,
                    "reviewed_utc": rev_b_utc,
                }
            )
            pair_idx += 1

    return slates, reviews_a, reviews_b


def _expect_validation_error(fn: Any, expected_substring: str) -> None:
    try:
        fn()
    except ValidationError as exc:
        if expected_substring.lower() not in str(exc).lower():
            raise AssertionError(
                f"ValidationError message {str(exc)!r} did not contain {expected_substring!r}"
            ) from exc
        return
    raise AssertionError(
        f"Expected ValidationError containing {expected_substring!r}, but validation succeeded"
    )


def _run_on_temp_files(
    slates: list[dict[str, Any]],
    reviews_a: list[dict[str, Any]],
    reviews_b: list[dict[str, Any]],
) -> dict[str, Any]:
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        s_path = root / "slate.jsonl"
        a_path = root / "rev_a.jsonl"
        b_path = root / "rev_b.jsonl"
        _write_jsonl(s_path, slates)
        _write_jsonl(a_path, reviews_a)
        _write_jsonl(b_path, reviews_b)
        return validate_pilot_files(s_path, a_path, b_path, expected_slate_sha256=compute_slate_hash(slates))


def run_self_tests() -> dict[str, Any]:
    """Run 16 synthetic positive and adversarial tests; raise AssertionError on failure."""
    passed_tests: list[str] = []

    def record(name: str, fn: Any) -> None:
        fn()
        passed_tests.append(name)

    # 1. Realistic positive full pilot meeting all operational pilot minimums.
    def test_01_positive_full_pilot_meets_minimums() -> None:
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=30)
        agg = _run_on_temp_files(slates, rev_a, rev_b)
        assert agg["evaluates_model_quality"] is False
        assert agg["eligibility_summary"]["total_queries"] == 30
        assert agg["eligibility_summary"]["eligible_candidates"] == 90
        assert agg["eligibility_summary"]["ineligible_candidates"] == 30
        assert agg["coverage_summary"]["dual_coverage_rate"] == 1.0
        assert agg["leakage_checks"]["passed"] is True
        assert agg["agreement_summary"]["weighted_kappa"]["meaningful"] is True
        assert agg["agreement_summary"]["weighted_kappa"]["value"] > 0.70
        assert agg["pilot_minimum_requirements"]["all_pilot_minimums_met"] is True
        # Verify strict privacy hygiene: zero subject IDs, raw text, or label dumps.
        serialized = json.dumps(agg, sort_keys=True)
        for forbidden_token in (
            "qry_0000",
            "cand_000_00",
            "rev_alpha_01",
            "rev_beta_02",
            "qfam_train_0000",
            "cgrp_train_00_0",
            "slt_0000",
            "BR_HN_CG",
            "SLOT_EVE_MON_WED",
            "ndcg",
            "average_judgment",
            "consensus_label",
        ):
            assert forbidden_token not in serialized, f"Leaked token {forbidden_token!r}"

    # 2. Positive valid pilot with degenerate constant reviewer -> kappa not meaningful.
    def test_02_positive_degenerate_kappa_not_meaningful() -> None:
        ratings = [(2, 2)] * 12
        slates, rev_a, rev_b = _make_synthetic_dataset(
            num_queries=4, pair_rating_override=ratings
        )
        agg = _run_on_temp_files(slates, rev_a, rev_b)
        kappa = agg["agreement_summary"]["weighted_kappa"]
        assert kappa["meaningful"] is False
        assert kappa["value"] is None
        assert kappa["reason"] == "zero_expected_disagreement"
        assert agg["agreement_summary"]["exact_ordinal_agreement_rate"] == 1.0
        assert agg["agreement_summary"]["adjudication_needed_count"] == 0
        assert agg["pilot_minimum_requirements"]["all_pilot_minimums_met"] is False

    # 3. Positive exact math check for QWK, uncertain handling, and no auto-averaging.
    def test_03_positive_exact_qwk_and_uncertain_adjudication() -> None:
        # 10 dual-numeric pairs -> exact QWK = 21/26 (~0.807692); plus 2 uncertain pairs.
        ratings: list[tuple[int | str, int | str]] = [
            (0, 0),
            (0, 0),
            (1, 1),
            (2, 2),
            (2, 2),
            (3, 3),
            (1, 2),
            (2, 1),
            (2, 3),
            (3, 2),
            (2, UNCERTAIN_TOKEN),
            (UNCERTAIN_TOKEN, UNCERTAIN_TOKEN),
        ]
        slates, rev_a, rev_b = _make_synthetic_dataset(
            num_queries=4, pair_rating_override=ratings
        )
        agg = _run_on_temp_files(slates, rev_a, rev_b)
        ag = agg["agreement_summary"]
        assert ag["dual_rated_eligible_pairs"] == 12
        assert ag["both_numeric_pairs"] == 10
        assert ag["either_uncertain_pairs"] == 2
        assert ag["both_uncertain_pairs"] == 1
        assert ag["one_uncertain_pairs"] == 1
        assert ag["exact_ordinal_agreement_count"] == 6
        assert ag["exact_ordinal_agreement_rate"] == 0.6
        assert ag["exact_all_rating_agreement_count"] == 7
        assert ag["numeric_disagreement_count"] == 4
        assert ag["adjacent_ordinal_disagreement_count"] == 4
        assert ag["major_ordinal_disagreement_count"] == 0
        # 4 numeric disagreements + 2 uncertain pairs (including both-uncertain) = 6.
        assert ag["adjudication_needed_count"] == 6
        assert ag["weighted_kappa"]["meaningful"] is True
        assert abs(ag["weighted_kappa"]["value"] - (21.0 / 26.0)) < 1e-6

    # 4. Adversarial: reviewer rates an ineligible candidate -> prohibited.
    def test_04_adversarial_ineligible_candidate_reviewed() -> None:
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        inelig_cand_id = slates[0]["candidates"][3]["candidate_id"]
        extra = dict(rev_a[0])
        extra["candidate_id"] = inelig_cand_id
        rev_a.append(extra)
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "ineligible candidate",
        )

    # 5. Adversarial: reviewer misses an eligible candidate -> incomplete coverage.
    def test_05_adversarial_missing_eligible_coverage() -> None:
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_b.pop()
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "incomplete coverage",
        )

    # 6. Adversarial: duplicate candidates (slate & review) and unknown candidates.
    def test_06_adversarial_duplicate_and_unknown_candidates() -> None:
        # 6a. Duplicate candidate inside slate query group.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        slates[0]["candidates"][1]["candidate_id"] = slates[0]["candidates"][0]["candidate_id"]
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "duplicate candidate",
        )
        # 6b. Duplicate judgment pair in reviewer file.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_a.append(dict(rev_a[0]))
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "duplicate (query_id, candidate_id)",
        )
        # 6c. Unknown candidate_id in reviewer file.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_b[0]["candidate_id"] = "cand_unknown_999"
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "unknown candidate_id",
        )

    # 7. Adversarial: slate SHA-256 hash mismatch.
    def test_07_adversarial_slate_hash_mismatch() -> None:
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_b[0]["slate_sha256"] = "0" * 64
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "slate sha-256",
        )

    # 8. Adversarial: identical reviewer IDs, same file path, or mixed IDs in one file.
    def test_08_adversarial_reviewer_identity_and_separation() -> None:
        # 8a. Distinct files but identical reviewer_id.
        slates, rev_a, rev_b = _make_synthetic_dataset(
            num_queries=4, reviewer_a_id="rev_same_01", reviewer_b_id="rev_same_01"
        )
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "reviewer ids must be distinct",
        )
        # 8b. Same file path passed for both reviewer A and reviewer B.
        slates, rev_a, _ = _make_synthetic_dataset(num_queries=4)
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            s_path = root / "slate.jsonl"
            a_path = root / "rev_a.jsonl"
            _write_jsonl(s_path, slates)
            _write_jsonl(a_path, rev_a)
            _expect_validation_error(
                lambda: validate_pilot_files(s_path, a_path, a_path, expected_slate_sha256=compute_slate_hash(slates)),
                "must be separate",
            )
        # 8c. Inconsistent reviewer_id within a single reviewer file.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_a[1]["reviewer_id"] = "rev_intruder_99"
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "inconsistent reviewer_id",
        )

    # 9. Adversarial: PII and raw query text rejected everywhere.
    def test_09_adversarial_pii_and_raw_text_rejected() -> None:
        # 9a. Forbidden raw query_text field.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        slates[0]["query_text"] = "khoa hoc ielts cho nguoi moi"
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "forbidden pii or raw-text",
        )
        # 9b. Vietnamese phone number embedded in reviewer_id.
        slates, rev_a, rev_b = _make_synthetic_dataset(
            num_queries=4, reviewer_a_id="rev_0912345678"
        )
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "phone-number-like pii",
        )
        # 9c. Email embedded in reviewer_id.
        slates, rev_a, rev_b = _make_synthetic_dataset(
            num_queries=4, reviewer_b_id="tutor@edu.vn"
        )
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "email-like pii",
        )
        # 9d. Free text with whitespace in query_id.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        slates[0]["query_id"] = "hoc tieng anh giao tiep"
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "whitespace/free-text",
        )

    # 10. Adversarial: clicked/enrollment outcomes or auto-merged labels rejected.
    def test_10_adversarial_outcomes_as_qrels_rejected() -> None:
        # 10a. Click/enrollment field in candidate.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        slates[0]["candidates"][0]["enrolled"] = True
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "forbidden outcome-proxy",
        )
        # 10b. Behavioral evidence_basis in review.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_a[0]["evidence_basis"] = "enrollment_outcome"
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "evidence_basis",
        )
        # 10c. Auto-averaged / peer judgment field in review.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_b[0]["other_reviewer_judgment"] = 2
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "forbidden outcome-proxy or auto-merge",
        )

    # 11. Adversarial: strict field types (bool-as-int, float, stringified int, out-of-range).
    def test_11_adversarial_strict_field_types() -> None:
        # 11a. Boolean True masquerading as int grade 1.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_a[0]["judgment"] = True
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "judgment",
        )
        # 11b. Stringified int grade "2".
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_a[0]["judgment"] = "2"
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "judgment",
        )
        # 11c. Out-of-range int grade 4.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_b[0]["judgment"] = 4
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "judgment",
        )
        # 11d. Boolean masquerading as course_fee_vnd int.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        slates[0]["candidates"][0]["eligibility"]["evidence"]["course_fee_vnd"] = False
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "course_fee_vnd",
        )

    # 12. Adversarial: eligibility flag contradicts structured evidence.
    def test_12_adversarial_eligibility_evidence_contradiction() -> None:
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        # Course fee exceeds max_budget_vnd (6_000_000) while claiming budget_ok=True.
        slates[0]["candidates"][0]["eligibility"]["evidence"]["course_fee_vnd"] = 9_000_000
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "budget_ok contradicts",
        )
        # Missing prerequisite contradicts completed prerequisite.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        slates[0]["candidates"][0]["eligibility"]["evidence"]["missing_prereq_codes"] = [
            "PRE_ENG_A2"
        ]
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "contradicts query_constraints.completed_prereq_codes",
        )

    # 13. Adversarial: whole query family split leakage.
    def test_13_adversarial_query_family_split_leakage() -> None:
        slates, _, _ = _make_synthetic_dataset(num_queries=6)
        # Copy a train query_family_id into a val/test slate.
        slates[-1]["query_family_id"] = slates[0]["query_family_id"]
        new_hash = compute_slate_hash(slates)
        _, rev_a, rev_b = _make_synthetic_dataset(num_queries=6)
        for r in rev_a + rev_b:
            r["slate_sha256"] = new_hash
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "query family(ies) span multiple splits",
        )

    # 14. Adversarial: catalog course group split leakage.
    def test_14_adversarial_course_group_split_leakage() -> None:
        slates, _, _ = _make_synthetic_dataset(num_queries=6)
        slates[-1]["candidates"][0]["course_group_id"] = (
            slates[0]["candidates"][0]["course_group_id"]
        )
        new_hash = compute_slate_hash(slates)
        _, rev_a, rev_b = _make_synthetic_dataset(num_queries=6)
        for r in rev_a + rev_b:
            r["slate_sha256"] = new_hash
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "catalog course group(s) span multiple splits",
        )

    # 15. Adversarial: chronological split boundary overlap & pre-snapshot review.
    def test_15_adversarial_chronological_boundaries_and_review_time() -> None:
        # 15a. Later split timestamp earlier than or equal to train max timestamp.
        slates, _, _ = _make_synthetic_dataset(num_queries=6)
        slates[-1]["snapshot_utc"] = slates[0]["snapshot_utc"]
        new_hash = compute_slate_hash(slates)
        _, rev_a, rev_b = _make_synthetic_dataset(num_queries=6)
        for r in rev_a + rev_b:
            r["slate_sha256"] = new_hash
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "chronological leakage violation",
        )
        # 15b. Review timestamp precedes frozen slate snapshot_utc.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        rev_a[0]["reviewed_utc"] = "2026-09-01T00:00:00Z"
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "precedes frozen slate snapshot_utc",
        )

    # 16. Adversarial catalog version drift + normal CLI end-to-end roundtrip.
    def test_16_catalog_drift_and_cli_roundtrip() -> None:
        # 16a. Catalog version drift within slate.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=4)
        slates[1]["catalog_version"] = "cat_vn_edu_2026_11_99"
        _expect_validation_error(
            lambda: _run_on_temp_files(slates, rev_a, rev_b),
            "inconsistent catalog version",
        )
        # 16b. End-to-end CLI invocation writes output JSON aggregate cleanly.
        slates, rev_a, rev_b = _make_synthetic_dataset(num_queries=6)
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            s_path = root / "slate.jsonl"
            a_path = root / "rev_a.jsonl"
            b_path = root / "rev_b.jsonl"
            out_path = root / "aggregate.json"
            _write_jsonl(s_path, slates)
            _write_jsonl(a_path, rev_a)
            _write_jsonl(b_path, rev_b)

            rc = main(
                [
                    "--slate",
                    str(s_path),
                    "--expected-slate-sha256",
                    compute_slate_hash(slates),
                    "--reviewer-a",
                    str(a_path),
                    "--reviewer-b",
                    str(b_path),
                    "--output",
                    str(out_path),
                ]
            )
            assert rc == 0
            loaded = json.loads(out_path.read_text(encoding="utf-8"))
            assert loaded["schema_version"] == AGGREGATE_SCHEMA_VERSION
            assert loaded["leakage_checks"]["passed"] is True

            # Invalid CLI input must fail non-zero and must NOT create output file.
            bad_out = root / "should_not_exist.json"
            rev_b.pop()
            _write_jsonl(b_path, rev_b)
            bad_rc = main(
                [
                    "--slate",
                    str(s_path),
                    "--expected-slate-sha256",
                    compute_slate_hash(slates),
                    "--reviewer-a",
                    str(a_path),
                    "--reviewer-b",
                    str(b_path),
                    "--output",
                    str(bad_out),
                ]
            )
            assert bad_rc != 0
            assert not bad_out.exists()

    record("test_01_positive_full_pilot_meets_minimums", test_01_positive_full_pilot_meets_minimums)
    record("test_02_positive_degenerate_kappa_not_meaningful", test_02_positive_degenerate_kappa_not_meaningful)
    record("test_03_positive_exact_qwk_and_uncertain_adjudication", test_03_positive_exact_qwk_and_uncertain_adjudication)
    record("test_04_adversarial_ineligible_candidate_reviewed", test_04_adversarial_ineligible_candidate_reviewed)
    record("test_05_adversarial_missing_eligible_coverage", test_05_adversarial_missing_eligible_coverage)
    record("test_06_adversarial_duplicate_and_unknown_candidates", test_06_adversarial_duplicate_and_unknown_candidates)
    record("test_07_adversarial_slate_hash_mismatch", test_07_adversarial_slate_hash_mismatch)
    record("test_08_adversarial_reviewer_identity_and_separation", test_08_adversarial_reviewer_identity_and_separation)
    record("test_09_adversarial_pii_and_raw_text_rejected", test_09_adversarial_pii_and_raw_text_rejected)
    record("test_10_adversarial_outcomes_as_qrels_rejected", test_10_adversarial_outcomes_as_qrels_rejected)
    record("test_11_adversarial_strict_field_types", test_11_adversarial_strict_field_types)
    record("test_12_adversarial_eligibility_evidence_contradiction", test_12_adversarial_eligibility_evidence_contradiction)
    record("test_13_adversarial_query_family_split_leakage", test_13_adversarial_query_family_split_leakage)
    record("test_14_adversarial_course_group_split_leakage", test_14_adversarial_course_group_split_leakage)
    record("test_15_adversarial_chronological_boundaries_and_review_time", test_15_adversarial_chronological_boundaries_and_review_time)
    record("test_16_catalog_drift_and_cli_roundtrip", test_16_catalog_drift_and_cli_roundtrip)

    return {
        "self_test_passed": True,
        "total_tests": len(passed_tests),
        "tests": passed_tests,
    }


def _build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Offline dual-reviewer pilot validator for M4 course relevance qrels "
            "(pilot readiness validation only; not model quality evaluation)."
        )
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Run built-in synthetic positive and adversarial validation tests.",
    )
    parser.add_argument(
        "--slate",
        type=pathlib.Path,
        help="Path to frozen anonymized query-and-candidate slate JSONL file.",
    )
    parser.add_argument(
        "--reviewer-a",
        type=pathlib.Path,
        help="Path to independent reviewer A JSONL file.",
    )
    parser.add_argument(
        "--reviewer-b",
        type=pathlib.Path,
        help="Path to independent reviewer B JSONL file.",
    )
    parser.add_argument("--expected-slate-sha256", help="Canonical slate SHA-256 from independent pre-review manifest; mandatory outside self-test.")
    parser.add_argument(
        "--output",
        type=pathlib.Path,
        help="Optional output path for JSON aggregate report (defaults to stdout).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = _build_arg_parser()
    args = parser.parse_args(argv)

    if args.self_test:
        if args.slate or args.reviewer_a or args.reviewer_b or args.output or args.expected_slate_sha256:
            print(
                "ERROR: --self-test cannot be combined with input/output file paths.",
                file=sys.stderr,
            )
            return 2
        try:
            summary = run_self_tests()
        except Exception as exc:  # pragma: no cover - defensive failure reporting
            print(f"SELF-TEST FAILED: {exc}", file=sys.stderr)
            return 1
        print(json.dumps(summary, indent=2, sort_keys=False))
        return 0

    if not (args.slate and args.reviewer_a and args.reviewer_b and args.expected_slate_sha256):
        print(
            "ERROR: Provide --slate, --reviewer-a, --reviewer-b and --expected-slate-sha256 (or --self-test).",
            file=sys.stderr,
        )
        return 2

    try:
        aggregate = validate_pilot_files(args.slate, args.reviewer_a, args.reviewer_b, expected_slate_sha256=args.expected_slate_sha256)
    except ValidationError as exc:
        print("VALIDATION ERROR: check frozen inputs, declared evidence and schema locally.", file=sys.stderr)
        return 2
    except OSError as exc:
        print("IO ERROR: check local input paths.", file=sys.stderr)
        return 2

    rendered = json.dumps(aggregate, indent=2, sort_keys=False) + "\n"
    if args.output is not None and str(args.output) != "-":
        try:
            with args.output.open("x", encoding="utf-8", newline="\n") as f:
                f.write(rendered)
        except OSError as exc:
            print("IO ERROR: output must be new in an existing local directory.", file=sys.stderr)
            return 2
    else:
        sys.stdout.write(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
