from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import re
import runpy
import unicodedata

TRAINER = Path("slot_trainer_fixed.py")
INPUTS = {
    "baseline_fit": Path("recovered_fit_without_branch_families.jsonl"),
    "expanded_fit": Path("expanded_fit_utf8.jsonl"),
    "fresh_holdout": Path("fresh_holdout.jsonl"),
}
REPORT_PATH = Path("outputs-ab/report.json")
CFG = {"l2": 0.10, "pos_w": 2.5, "ns_w": 2.0, "tau": 0.0, "decoder": "dp", "seed": 20261226}
ROW_KEYS = {"id", "family_id", "split", "text", "spans", "is_no_slot"}
SPAN_KEYS = {"start", "end", "label", "text"}
WS_RE = re.compile(r"\s+")

def norm_text(s: str) -> str:
    return WS_RE.sub(" ", unicodedata.normalize("NFKC", s).casefold()).strip()

def fold_text(s: str) -> str:
    d = unicodedata.normalize("NFKD", norm_text(s))
    return WS_RE.sub(" ", "".join(c for c in d if unicodedata.category(c) != "Mn").replace("\u0111", "d")).strip()

def char3(s: str) -> set[str]:
    return {s[i:i + 3] for i in range(len(s) - 2)} if len(s) >= 3 else ({s} if s else set())

def jaccard(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if (a or b) else 0.0

def read_and_hash(path: Path) -> tuple[bytes, dict]:
    if not path.is_file():
        raise FileNotFoundError(f"Missing required input: {path}")
    raw = path.read_bytes()
    return raw, {"path": str(path), "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}

def validate_rows(name: str, rows: list, raw_utf8: str) -> None:
    if rows != [json.loads(ln) for ln in raw_utf8.splitlines() if ln.strip()]:
        raise ValueError(f"{name}: loaded rows differ from strict UTF-8 JSONL parse")
    seen: set[str] = set()
    for idx, r in enumerate(rows):
        if not isinstance(r, dict) or not ROW_KEYS.issubset(r) or not set(r).issubset(ROW_KEYS | {"accented", "intent", "is_negative_handoff", "is_ambiguity_control"}):
            raise ValueError(f"{name}[{idx}]: irregular row schema")
        for k in ("id", "family_id", "split", "text"):
            if not isinstance(r[k], str) or not r[k].strip() or "\ufffd" in r[k]:
                raise ValueError(f"{name}[{idx}]: invalid {k}")
        if r["id"] in seen:
            raise ValueError(f"{name}: duplicate id {r['id']}")
        seen.add(r["id"])
        if not isinstance(r["is_no_slot"], bool) or not isinstance(r["spans"], list) or (len(r["spans"]) == 0) != r["is_no_slot"]:
            raise ValueError(f"{name}[{idx}]: invalid spans/is_no_slot")
        bounds = []
        for s in r["spans"]:
            if not isinstance(s, dict) or set(s) != SPAN_KEYS:
                raise ValueError(f"{name}[{idx}]: irregular span schema")
            st, en, lb, tx = s["start"], s["end"], s["label"], s["text"]
            if type(st) is not int or type(en) is not int or not isinstance(lb, str) or not lb.strip() or not isinstance(tx, str):
                raise ValueError(f"{name}[{idx}]: invalid span field types")
            if "\ufffd" in lb or "\ufffd" in tx or not (0 <= st < en <= len(r["text"])) or r["text"][st:en] != tx:
                raise ValueError(f"{name}[{idx}]: invalid span offsets/text")
            bounds.append((st, en))
        bounds.sort()
        if any(a[1] > b[0] for a, b in zip(bounds, bounds[1:])):
            raise ValueError(f"{name}[{idx}]: overlapping spans")

def verify_splits(base: list, exp: list, hold: list) -> dict:
    if len(base) != 112 or len(exp) != 157 or len(hold) != 40:
        raise ValueError(f"Unexpected counts: base={len(base)}, exp={len(exp)}, hold={len(hold)}")
    bmap, emap = {r["id"]: r for r in base}, {r["id"]: r for r in exp}
    if not set(bmap).issubset(emap) or len(emap) - len(bmap) != 45:
        raise ValueError("Expansion must keep all 112 baseline IDs and add 45 new IDs")
    for rid, br in bmap.items():
        if emap[rid] != br:
            raise ValueError(f"Baseline row changed in expansion: {rid}")
    checks = {}
    hn, hf = [norm_text(r["text"]) for r in hold], [fold_text(r["text"]) for r in hold]
    hc3 = [(char3(a), char3(b)) for a, b in zip(hn, hf)]
    h_ids, h_fams = {r["id"] for r in hold}, {r["family_id"] for r in hold}
    for arm, fit in (("baseline_fit", base), ("expanded_fit", exp)):
        if {r["id"] for r in fit} & h_ids or {r["family_id"] for r in fit} & h_fams:
            raise ValueError(f"{arm} vs fresh_holdout: id or family_id overlap")
        fn, ff = [norm_text(r["text"]) for r in fit], [fold_text(r["text"]) for r in fit]
        if (set(fn) & set(hn)) or (set(ff) & set(hf)):
            raise ValueError(f"{arm} vs fresh_holdout: normalized or accent-fold exact overlap")
        max_j = 0.0
        for i, (fa, fb) in enumerate((char3(a), char3(b)) for a, b in zip(fn, ff)):
            for j, (ha, hb) in enumerate(hc3):
                sim = max(jaccard(fa, ha), jaccard(fb, hb))
                max_j = max(max_j, sim)
                if sim >= 0.8:
                    raise ValueError(f"{arm} near-dup {fit[i]['id']}~{hold[j]['id']} (char3_j={sim:.4f})")
        checks[arm] = {"max_cross_jaccard_char3": round(max_j, 6), "fit_families": len({r["family_id"] for r in fit})}
    return checks

def pred_to_set(pred) -> set[tuple]:
    if isinstance(pred, dict):
        return {(k[0], k[1], v[0] if isinstance(v, (list, tuple)) else v) for k, v in pred.items()}
    return {(x["start"], x["end"], x["label"]) if isinstance(x, dict) else tuple(x[:3]) for x in pred}

def num_delta(a: dict, b: dict) -> dict:
    return {
        k: b.get(k, 0) - a.get(k, 0)
        for k in sorted(set(a) | set(b))
        if type(a.get(k, 0)) in (int, float) and type(b.get(k, 0)) in (int, float)
    }

def run_arm(mod: dict, fit_rows: list, hold_preps: list) -> tuple[dict, list[set[tuple]]]:
    fit_preps = [mod["prep_row"](r) for r in fit_rows]
    fit_lens = [j - i + 1 for pr in fit_preps for (i, j) in pr["gold_tok"] if 0 <= i <= j < len(pr["toks"])]
    if not fit_lens or len(fit_lens) != sum(len(pr["gold_tok"]) for pr in fit_preps):
        raise ValueError("Invalid or empty fit gold token spans")
    max_len = max(fit_lens)
    gold_total = sum(len(pr["row"]["spans"]) for pr in hold_preps)
    reachable = 0
    for pr in hold_preps:
        candidate_offsets = {(pr["toks"][i][0], pr["toks"][j][1]) for i,j in mod["iter_cands"](len(pr["toks"]), max_len)}
        reachable += sum((s["start"], s["end"]) in candidate_offsets for s in pr["row"]["spans"])
    W, b, vocab = mod["train_model"](fit_preps, max_len, CFG["l2"], CFG["pos_w"], CFG["ns_w"], CFG["seed"])
    preds = [mod["decode_row"](pr, max_len, W, b, vocab, CFG["tau"], CFG["decoder"]) for pr in hold_preps]
    ev = mod["evaluate"](hold_preps, preds)
    if any(not math.isfinite(ev[k]) for k in ("precision", "recall", "micro_f1")):
        raise ValueError("Non-finite evaluation metric")
    psets = [pred_to_set(p) for p in preds]
    exact = sum(ps == {(s["start"], s["end"], s["label"]) for s in pr["row"]["spans"]} for pr, ps in zip(hold_preps, psets))
    return {
        "fit_rows": len(fit_rows),
        "fit_support_by_slot": dict(sorted(Counter(s["label"] for pr in fit_preps for s in pr["row"]["spans"]).items())),
        "derived_max_len": max_len,
        "candidate_oracle": {"reachable": reachable, "gold_tok_total": gold_total, "recall": reachable / gold_total if gold_total else 1.0},
        "metrics": ev,
        "no_slot_fp_rate": ev["no_slot_fp_rows"] / ev["no_slot_total"] if ev["no_slot_total"] else 0.0,
        "exact_span_row_matches": exact,
    }, psets

def main() -> None:
    all_h, hashes, datasets = hashlib.sha256(), {}, {}
    raw_tr, hashes["trainer"] = read_and_hash(TRAINER)
    all_h.update(raw_tr)
    mod = runpy.run_path("slot_trainer_fixed.py", run_name="import_only")
    for k, p in INPUTS.items():
        raw, hashes[k] = read_and_hash(p)
        all_h.update(raw)
        datasets[k] = mod["load_jsonl"](p)
        validate_rows(k, datasets[k], raw.decode("utf-8"))
    hashes["all_inputs_sha256"] = all_h.hexdigest()
    base, exp, hold = datasets["baseline_fit"], datasets["expanded_fit"], datasets["fresh_holdout"]
    mod["check_assertions"](base, hold)
    mod["check_assertions"](exp, hold)
    split_checks = verify_splits(base, exp, hold)
    hold_preps = [mod["prep_row"](r) for r in hold]
    h_gold = [{(s["start"], s["end"], s["label"]) for s in pr["row"]["spans"]} for pr in hold_preps]
    b_res, b_ps = run_arm(mod, base, hold_preps)
    e_res, e_ps = run_arm(mod, exp, hold_preps)
    bs, es = b_res["metrics"].get("per_slot", {}), e_res["metrics"].get("per_slot", {})
    report = {
        "experiment": "paired_ab_synthetic_slot_utf8",
        "deployable": False, "weights_exported": False, "compared_to_prior_mojibake": False,
        "config": CFG, "input_hashes": hashes, "split_checks": split_checks,
        "holdout": {
            "rows": len(hold), "families": len({r["family_id"] for r in hold}),
            "no_slot_rows": sum(r["is_no_slot"] for r in hold),
            "gold_raw_spans": sum(len(r["spans"]) for r in hold),
            "gold_tok_spans": sum(len(pr["gold_tok"]) for pr in hold_preps),
            "support_by_slot": dict(sorted(Counter(s["label"] for pr in hold_preps for s in pr["row"]["spans"]).items())),
        },
        "arms": {"baseline": b_res, "expanded": e_res},
        "diff_expanded_minus_baseline": {
            "overall": num_delta(b_res["metrics"], e_res["metrics"]),
            "no_slot_fp_rate": e_res["no_slot_fp_rate"] - b_res["no_slot_fp_rate"],
            "derived_max_len": e_res["derived_max_len"] - b_res["derived_max_len"],
            "candidate_oracle_recall": e_res["candidate_oracle"]["recall"] - b_res["candidate_oracle"]["recall"],
            "exact_span_row_matches": e_res["exact_span_row_matches"] - b_res["exact_span_row_matches"],
            "paired_row_outcomes": {
                "both_exact": sum(b == g and e == g for b, e, g in zip(b_ps, e_ps, h_gold)),
                "expanded_only_exact": sum(b != g and e == g for b, e, g in zip(b_ps, e_ps, h_gold)),
                "baseline_only_exact": sum(b == g and e != g for b, e, g in zip(b_ps, e_ps, h_gold)),
                "neither_exact": sum(b != g and e != g for b, e, g in zip(b_ps, e_ps, h_gold)),
                "changed_prediction_rows": sum(b != e for b, e in zip(b_ps, e_ps)),
            },
            "per_slot": {s: num_delta(bs.get(s, {}), es.get(s, {})) for s in sorted(set(bs) | set(es))},
        },
    }
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main()