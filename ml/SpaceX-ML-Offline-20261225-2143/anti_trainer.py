"""SpaceX Agent Hub M1-M4 synthetic engineering sandbox (stdlib-only, Python 3.11).
TRAINING MECHANICS DEMONSTRATION ONLY: synthetic data is NOT evidence of product quality.
Writes only under relative ./outputs/ with SHA256 receipts; no network/shell/env/auto-deploy.
"""
from __future__ import annotations
import argparse, collections, hashlib, json, math, pathlib, random, re

SEED, OUT_DIR = 20261225, pathlib.Path("outputs")

def write_json(name: str, payload: dict) -> tuple[str, dict]:
    OUT_DIR.mkdir(exist_ok=True)
    raw = (json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")
    (OUT_DIR / name).write_bytes(raw)
    return name, {"sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)}

def assert_disjoint(tr: list, dv: list, te: list, key: str) -> dict:
    sets = [{r[key] for r in sp} for sp in (tr, dv, te)]
    if (sets[0] & sets[1]) or (sets[0] & sets[2]) or (sets[1] & sets[2]):
        raise ValueError(f"Group leakage detected on key={key}")
    return {"group_key": key, "rows": {"train": len(tr), "dev": len(dv), "test": len(te)},
            "groups": {"train": len(sets[0]), "dev": len(sets[1]), "test": len(sets[2])}, "disjoint": True}

def load_local(path_str: str | None, req: set[str], grp: str) -> dict | None:
    if not path_str:
        return None
    p = pathlib.Path(path_str)
    if not p.is_file():
        raise FileNotFoundError(f"Local input not found: {p}")
    sp: dict[str, list] = {"train": [], "dev": [], "test": []}
    for line in p.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        if not (req <= row.keys()) or row.get("split") not in sp:
            raise ValueError(f"Invalid schema in {p}; expected keys {sorted(req | {'split'})}")
        sp[row["split"]].append(row)
    if any(not v for v in sp.values()):
        raise ValueError(f"All splits train/dev/test must be non-empty in {p}")
    assert_disjoint(sp["train"], sp["dev"], sp["test"], grp)
    return sp

def macro_f1(y_true: list[str], y_pred: list[str], labels: list[str]) -> float:
    scores = []
    for c in labels:
        tp = sum(t == c and p == c for t, p in zip(y_true, y_pred))
        fp = sum(t != c and p == c for t, p in zip(y_true, y_pred))
        fn = sum(t == c and p != c for t, p in zip(y_true, y_pred))
        scores.append((2.0 * tp / (2 * tp + fp + fn)) if (2 * tp + fp + fn) else 0.0)
    return sum(scores) / max(len(scores), 1)

def roc_auc(y_true: list[int], y_score: list[float]) -> float:
    pairs = sorted(zip(y_score, y_true), key=lambda x: x[0])
    n_pos = sum(y_true)
    n_neg = len(y_true) - n_pos
    if not n_pos or not n_neg:
        return 0.0
    pos_ranks, i = 0.0, 0
    while i < len(pairs):
        j = i + 1
        while j < len(pairs) and pairs[j][0] == pairs[i][0]:
            j += 1
        avg_r = 0.5 * (i + j - 1)
        pos_ranks += avg_r * sum(pairs[k][1] for k in range(i, j))
        i = j
    return (pos_ranks - n_pos * (n_pos - 1) / 2.0) / (n_pos * n_neg)

def brier(y_true: list[int], y_prob: list[float]) -> float:
    return sum((y - p) ** 2 for y, p in zip(y_true, y_prob)) / max(len(y_true), 1)

def gen_m1(rng: random.Random) -> dict[str, list]:
    courses = ["python c╞í bß║ún", "to├ín rß╗¥i rß║íc", "hß╗ìc m├íy ß╗⌐ng dß╗Ñng", "ph├ón t├¡ch dß╗» liß╗çu", "lß║¡p tr├¼nh web", "tiß║┐ng anh giao tiß║┐p"]
    budgets = ["500k", "800k", "1 triß╗çu", "1500k", "2 triß╗çu", "3 triß╗çu"]
    negs = ["kh├┤ng cß║ºn chuyß╗ân nh├ón vi├¬n", "─æß╗½ng chuyß╗ân nh├ón vi├¬n", "kh├┤ng muß╗æn gß║╖p t╞░ vß║Ñn vi├¬n"]
    sp: dict[str, list] = {"train": [], "dev": [], "test": []}
    for fam in range(120):
        s_name = "train" if fam < 72 else ("dev" if fam < 96 else "test")
        for k in range(4):
            c, b = rng.choice(courses), rng.choice(budgets)
            neg = False
            if k == 0:
                intent, txt = "hoi_hoc_phi", f"cho hß╗Åi hß╗ìc ph├¡ kh├│a {c} tß║ºm {b} ─æß╗út {k}"
                want = [("COURSE", c), ("BUDGET", b)]
            elif k == 1:
                intent, txt = "dang_ky_khoa", f"muß╗æn ─æ─âng k├╜ lß╗¢p {c} ng├ón s├ích {b} ─æß╗út {k}"
                want = [("COURSE", c), ("BUDGET", b)]
            elif k == 2:
                intent, txt = "ho_tro_ky_thuat", f"lß╗ùi mß╗ƒ b├ái hß╗ìc kh├│a {c} kh├┤ng tß║úi ─æ╞░ß╗úc video ─æß╗út {k}"
                want = [("COURSE", c)]
            else:
                intent, txt = "chuyen_nhan_vien", f"vui l├▓ng chuyß╗ân nh├ón vi├¬n hß╗ù trß╗ú trß╗▒c tiß║┐p kh├│a {c} ─æß╗út {k}"
                want = [("COURSE", c)]
            if intent != "chuyen_nhan_vien" and rng.random() < 0.35:
                neg, txt = True, f"{txt}, {rng.choice(negs)}"
            spans = [[tp, txt.index(v), txt.index(v) + len(v), v] for tp, v in want]
            sp[s_name].append({"split": s_name, "family_id": f"fam_{fam:03d}", "text": txt,
                               "intent": intent, "spans": spans, "negated_handoff": neg})
    return sp

def run_m1(path: str | None) -> tuple[dict, dict]:
    local = load_local(path, {"family_id", "text", "intent", "spans", "negated_handoff"}, "family_id")
    sp = local if local else gen_m1(random.Random(SEED + 1))
    tr, dv, te = sp["train"], sp["dev"], sp["test"]
    split_info = assert_disjoint(tr, dv, te, "family_id")
    labels = sorted({r["intent"] for r in tr})
    c_ng = lambda s: [f"^{s.lower()}$"[i:i + n] for n in (3, 4) for i in range(max(0, len(s) + 2 - n))]
    w_ug = lambda s: re.findall(r"\w+", s.lower())
    def fit_nb(rows: list, fn):
        cts = {c: collections.Counter() for c in labels}
        pri = collections.Counter(r["intent"] for r in rows)
        for r in rows:
            cts[r["intent"]].update(fn(r["text"]))
        v = max(len({g for ct in cts.values() for g in ct}), 1)
        tot = {c: sum(ct.values()) for c, ct in cts.items()}
        return cts, tot, pri, v
    def pred_nb(txt: str, mdl, fn, alpha: float, forbid: str | None = None) -> str:
        cts, tot, pri, v = mdl
        feats, n_all = fn(txt), sum(pri.values()) + len(labels)
        cand = [c for c in labels if c != forbid] or labels
        return max(cand, key=lambda c: math.log((pri[c] + 1.0) / n_all) +
                   sum(math.log((cts[c].get(g, 0) + alpha) / (tot[c] + alpha * v)) for g in feats))
    # Learn negation 3-grams and typed span lexicon solely from train
    neg_g, pos_g = collections.Counter(), collections.Counter()
    for r in tr:
        ws = w_ug(r["text"])
        tri = {" ".join(ws[i:i + 3]) for i in range(max(0, len(ws) - 2))}
        (neg_g if r["negated_handoff"] else pos_g).update(tri)
    neg_cues = sorted(g for g, n in neg_g.items() if n >= 2 and pos_g[g] == 0)
    lex = {tp: sorted({s[3] for r in tr for s in r["spans"] if s[0] == tp}, key=len, reverse=True) for tp in ("COURSE", "BUDGET")}
    def ext_spans(txt: str) -> list[list]:
        out, used = [], []
        for tp in ("COURSE", "BUDGET"):
            for pat in lex[tp]:
                for m in re.finditer(re.escape(pat), txt):
                    s, e = m.start(), m.end()
                    if not any(s < ue and e > us for us, ue in used):
                        used.append((s, e)); out.append([tp, s, e, m.group(0)])
        return sorted(out, key=lambda x: x[1])
    base_mdl, cand_mdl = fit_nb(tr, w_ug), fit_nb(tr, c_ng)
    best_a = max((0.2, 0.5, 1.0), key=lambda a: macro_f1(
        [r["intent"] for r in dv], [pred_nb(r["text"], cand_mdl, c_ng, a, "chuyen_nhan_vien" if any(q in r["text"].lower() for q in neg_cues) else None) for r in dv], labels))
    y_te = [r["intent"] for r in te]
    b_pred = [pred_nb(r["text"], base_mdl, w_ug, 1.0) for r in te]
    c_pred = [pred_nb(r["text"], cand_mdl, c_ng, best_a, "chuyen_nhan_vien" if any(q in r["text"].lower() for q in neg_cues) else None) for r in te]
    gold_sp = {(i, s[0], s[1], s[2]) for i, r in enumerate(te) for s in r["spans"]}
    pred_sp = {(i, s[0], s[1], s[2]) for i, r in enumerate(te) for s in ext_spans(r["text"])}
    tp_sp = len(gold_sp & pred_sp)
    span_f1 = (2.0 * tp_sp / (len(gold_sp) + len(pred_sp))) if (gold_sp or pred_sp) else 1.0
    c_f1, b_f1 = macro_f1(y_te, c_pred, labels), macro_f1(y_te, b_pred, labels)
    c_fp = sum(r["negated_handoff"] and p == "chuyen_nhan_vien" for r, p in zip(te, c_pred))
    b_fp = sum(r["negated_handoff"] and p == "chuyen_nhan_vien" for r, p in zip(te, b_pred))
    metrics = {"data_source": "user_local_jsonl_verified" if local else "synthetic_engineering_sandbox",
               "splits": split_info, "baseline": {"intent_macro_f1": round(b_f1, 4), "negated_handoff_fp": b_fp},
               "candidate": {"intent_macro_f1": round(c_f1, 4), "typed_exact_span_f1": round(span_f1, 4), "negated_handoff_fp": c_fp},
               "mechanics_targets_met": c_f1 >= 0.92 and span_f1 >= 0.88 and c_fp == 0}
    weights = {"model": "m1_vn_char_ngram_nb_plus_span_negation", "alpha": best_a, "labels": labels,
               "priors": dict(cand_mdl[2]), "negation_cues": neg_cues, "span_lexicon": lex,
               "top_ngrams_per_label": {c: cand_mdl[0][c].most_common(40) for c in labels}}
    return metrics, weights

def gen_m2(rng: random.Random) -> dict[str, list]:
    truth = {"skill_0": (0.20, 0.22, 0.10, 0.18), "skill_1": (0.35, 0.18, 0.12, 0.20),
             "skill_2": (0.15, 0.25, 0.08, 0.15), "skill_3": (0.45, 0.15, 0.10, 0.22)}
    sp: dict[str, list] = {"train": [], "dev": [], "test": []}
    for i in range(180):
        s_name = "train" if i < 108 else ("dev" if i < 144 else "test")
        for sk, (pi, pt, ps, pg) in truth.items():
            m = rng.random() < pi
            for step in range(8):
                y = 1 if rng.random() < ((1.0 - ps) if m else pg) else 0
                sp[s_name].append({"split": s_name, "learner_id": f"lrn_{i:03d}", "skill": sk, "step": step, "correct": y})
                if not m and rng.random() < pt:
                    m = True
    return sp

def run_m2(path: str | None) -> tuple[dict, dict]:
    local = load_local(path, {"learner_id", "skill", "step", "correct"}, "learner_id")
    sp = local if local else gen_m2(random.Random(SEED + 2))
    tr, dv, te = sp["train"], sp["dev"], sp["test"]
    split_info = assert_disjoint(tr, dv, te, "learner_id")
    def group_seq(rows: list):
        g = collections.defaultdict(list)
        for r in rows:
            g[(r["learner_id"], r["skill"])].append((r["step"], int(r["correct"])))
        return [(sk, [y for _, y in sorted(v)]) for (_, sk), v in sorted(g.items())]
    tr_s, dv_s, te_s = group_seq(tr), group_seq(dv), group_seq(te)
    skills = sorted({sk for sk, _ in tr_s})
    def eval_bkt(seqs, params):
        yt, yp, ll = [], [], 0.0
        for sk, ys in seqs:
            pl, pt, ps, pg = params[sk]
            for y in ys:
                p = min(max(pl * (1.0 - ps) + (1.0 - pl) * pg, 1e-6), 1.0 - 1e-6)
                yt.append(y); yp.append(p); ll += math.log(p if y else 1.0 - p)
                post = (pl * (1.0 - ps) / p) if y else (pl * ps / (1.0 - p))
                pl = post + (1.0 - post) * pt
        return yt, yp, ll
    grid = [(pi, pt, ps, pg) for pi in (0.15, 0.30, 0.45) for pt in (0.12, 0.20, 0.28) for ps in (0.08, 0.14) for pg in (0.15, 0.22)]
    fitted = {sk: max(grid, key=lambda g: eval_bkt([x for x in tr_s if x[0] == sk], {sk: g})[2]) for sk in skills}
    sk_avg = {sk: sum(y for s, ys in tr_s if s == sk for y in ys) / max(sum(len(ys) for s, ys in tr_s if s == sk), 1) for sk in skills}
    w2_y, ok_y = [], []
    for _, ys in tr_s:
        cw = 0
        for y in ys:
            (w2_y if cw >= 2 else ok_y).append(y); cw = 0 if y else cw + 1
    p_w2, p_ok = sum(w2_y) / max(len(w2_y), 1), sum(ok_y) / max(len(ok_y), 1)
    def eval_2w(seqs):
        yt, yp = [], []
        for _, ys in seqs:
            cw = 0
            for y in ys:
                yt.append(y); yp.append(p_w2 if cw >= 2 else p_ok); cw = 0 if y else cw + 1
        return yt, yp
    yt_dv, yp_dv, _ = eval_bkt(dv_s, fitted)
    yt_te, yp_te, _ = eval_bkt(te_s, fitted)
    b_avg_p = [sk_avg[sk] for sk, ys in te_s for _ in ys]
    _, b_2w_p = eval_2w(te_s)
    c_auc, c_br = roc_auc(yt_te, yp_te), brier(yt_te, yp_te)
    a_br, w2_br = brier(yt_te, b_avg_p), brier(yt_te, b_2w_p)
    metrics = {"data_source": "user_local_jsonl_verified" if local else "synthetic_engineering_sandbox",
               "splits": split_info, "dev_auc": round(roc_auc(yt_dv, yp_dv), 4),
               "baselines": {"skill_avg": {"auc": round(roc_auc(yt_te, b_avg_p), 4), "brier": round(a_br, 4)},
                             "two_wrong": {"auc": round(roc_auc(yt_te, b_2w_p), 4), "brier": round(w2_br, 4)}},
               "candidate": {"auc": round(c_auc, 4), "brier": round(c_br, 4)},
               "mechanics_targets_met": c_auc >= 0.72 and c_br < a_br and c_br < w2_br}
    weights = {"model": "m2_bkt_discrete_grid_mle",
               "per_skill": {sk: dict(zip(("p_init", "p_trans", "p_slip", "p_guess"), v)) for sk, v in fitted.items()}}
    return metrics, weights

def gen_m3a(rng: random.Random) -> dict[str, list]:
    sp: dict[str, list] = {"train": [], "dev": [], "test": []}
    for tb in range(20):
        s_name = "train" if tb < 12 else ("dev" if tb < 16 else "test")
        for _ in range(25):
            x = [rng.uniform(0.2, 2.0), rng.uniform(0.0, 1.0), rng.randint(1, 5), rng.randint(2, 10), rng.uniform(0.5, 1.5)]
            y = max(3.0, 10.0 + 14.0 * x[0] + 9.0 * x[1] + 4.5 * x[2] + 2.2 * x[3] - 6.0 * x[4] + rng.gauss(0.0, 2.0))
            sp[s_name].append({"split": s_name, "time_group": f"t_{tb:02d}", "features": x, "duration": y})
    return sp

def run_m3a(path: str | None) -> tuple[dict, dict]:
    local = load_local(path, {"time_group", "features", "duration"}, "time_group")
    sp = local if local else gen_m3a(random.Random(SEED + 3))
    tr, dv, te = sp["train"], sp["dev"], sp["test"]
    split_info = assert_disjoint(tr, dv, te, "time_group")
    d = len(tr[0]["features"])
    mu = [sum(r["features"][j] for r in tr) / len(tr) for j in range(d)]
    sd = [max(math.sqrt(sum((r["features"][j] - mu[j]) ** 2 for r in tr) / len(tr)), 1e-6) for j in range(d)]
    norm = lambda x: [(x[j] - mu[j]) / sd[j] for j in range(d)]
    tr_n = [(norm(r["features"]), float(r["duration"])) for r in tr]
    def fit_sgd(lam: float):
        w, b, rng = [0.0] * d, sum(y for _, y in tr_n) / len(tr_n), random.Random(SEED + 31)
        idx = list(range(len(tr_n)))
        for ep in range(60):
            rng.shuffle(idx); lr = 0.04 / (1.0 + 0.05 * ep)
            for i in idx:
                x, y = tr_n[i]
                err = sum(w[j] * x[j] for j in range(d)) + b - y
                b -= lr * err
                for j in range(d):
                    w[j] -= lr * (err * x[j] + lam * w[j])
        return w, b
    mae = lambda rows, w, b: sum(abs(sum(w[j] * norm(r["features"])[j] for j in range(d)) + b - r["duration"]) for r in rows) / len(rows)
    best_lam, best_wb = min(((l, fit_sgd(l)) for l in (0.001, 0.01, 0.1)), key=lambda item: mae(dv, *item[1]))
    med = sorted(r["duration"] for r in tr)[len(tr) // 2]
    b_mae = sum(abs(med - r["duration"]) for r in te) / len(te)
    c_mae = mae(te, *best_wb)
    red_pct = (b_mae - c_mae) / max(b_mae, 1e-9) * 100.0
    metrics = {"data_source": "user_local_jsonl_verified" if local else "synthetic_engineering_sandbox",
               "splits": split_info, "baseline": {"static_median": round(med, 4), "mae": round(b_mae, 4)},
               "candidate": {"mae": round(c_mae, 4), "mae_reduction_pct": round(red_pct, 2)},
               "mechanics_targets_met": red_pct >= 20.0}
    weights = {"model": "m3a_ridge_sgd_duration", "lambda": best_lam, "bias": round(best_wb[1], 6),
               "weights": [round(v, 6) for v in best_wb[0]], "feat_mean": [round(v, 6) for v in mu], "feat_std": [round(v, 6) for v in sd]}
    return metrics, weights

def run_m3b() -> dict:
    rng = random.Random(SEED + 32)
    logs = []
    for _ in range(200):
        x = rng.uniform(-1.0, 1.0)
        prop = 0.70 if x >= 0 else 0.30
        act = 1 if rng.random() < prop else 0
        pi_new = 0.80 if x >= 0 else 0.20
        rew = 1.0 if rng.random() < (0.35 + 0.10 * (x >= 0) + 0.08 * act) else 0.0
        logs.append((x >= 0, act, prop, pi_new, rew))
    qhat = {(g, a): sum(r for gg, aa, _, _, r in logs if gg == g and aa == a) / max(sum(1 for gg, aa, _, _, _ in logs if gg == g and aa == a), 1)
            for g in (False, True) for a in (0, 1)}
    ws = [(pi if a else 1.0 - pi) / (p if a else 1.0 - p) for _, a, p, pi, _ in logs]
    ips = sum(w * r for w, (_, _, _, _, r) in zip(ws, logs)) / len(logs)
    dr = sum((pi * qhat[(g, 1)] + (1.0 - pi) * qhat[(g, 0)]) + w * (r - qhat[(g, a)]) for w, (g, a, _, pi, r) in zip(ws, logs)) / len(logs)
    ess = (sum(ws) ** 2) / max(sum(w * w for w in ws), 1e-9)
    return {"status": "blocked_no_real_randomized_propensities", "causal_evidence": False, "hide_rate_established": False,
            "reason": "True causal IPS/DR uplift and production hide-rate cannot be established without real randomized logged propensities.",
            "synthetic_mechanical_check_only": True, "synthetic_check": {"n_logged": len(logs), "ips_est": round(ips, 4), "dr_est": round(dr, 4), "ess": round(ess, 2)}}

def gen_m4(rng: random.Random) -> dict[str, list]:
    sp: dict[str, list] = {"train": [], "dev": [], "test": []}
    for i in range(150):
        s_name = "train" if i < 90 else ("dev" if i < 120 else "test")
        bud, cands = rng.choice([500, 800, 1200, 2000]), []
        for k in range(10):
            avail, pre = (True, True) if k < 4 else (rng.random() < 0.8, rng.random() < 0.8)
            price = min(bud, rng.choice([300, 500, 800])) if k < 4 else rng.choice([300, 600, 1000, 1600, 2400])
            f = [rng.random(), rng.random(), rng.random(), rng.random(), price / float(bud)]
            lat = 2.8 * f[0] + 2.2 * f[1] + 1.1 * f[2] + 0.15 * f[3] - 0.9 * f[4] + rng.gauss(0.0, 0.2)
            cands.append({"available": avail, "prereq_met": pre, "price": price, "budget": bud, "features": f, "_lat": lat, "rel": 0})
        elig = sorted([c for c in cands if c["available"] and c["prereq_met"] and c["price"] <= c["budget"]], key=lambda c: c["_lat"], reverse=True)
        for rank, val in enumerate((3, 2, 1)):
            if rank < len(elig):
                elig[rank]["rel"] = val
        for c in cands:
            c.pop("_lat", None)
        sp[s_name].append({"split": s_name, "learner_id": f"lrn_{i:03d}", "candidates": cands})
    return sp

def run_m4(path: str | None) -> tuple[dict, dict]:
    local = load_local(path, {"learner_id", "candidates"}, "learner_id")
    sp = local if local else gen_m4(random.Random(SEED + 4))
    tr, dv, te = sp["train"], sp["dev"], sp["test"]
    split_info = assert_disjoint(tr, dv, te, "learner_id")
    elig_fn = lambda c: bool(c["available"]) and bool(c["prereq_met"]) and (c["price"] <= c["budget"])
    d = len(tr[0]["candidates"][0]["features"])
    def eval_rank(queries: list, score_fn) -> tuple[float, float, int]:
        ndcgs, mrrs, viol = [], [], 0
        for q in queries:
            el = [c for c in q["candidates"] if elig_fn(c)]
            ranked = sorted(el, key=score_fn, reverse=True)
            viol += sum(not elig_fn(c) for c in ranked)
            dcg = sum((2 ** c["rel"] - 1) / math.log2(i + 2) for i, c in enumerate(ranked[:3]))
            idcg = sum((2 ** r - 1) / math.log2(i + 2) for i, r in enumerate(sorted((c["rel"] for c in el), reverse=True)[:3]))
            ndcgs.append(dcg / idcg if idcg > 0 else 0.0)
            hits = [1.0 / (i + 1) for i, c in enumerate(ranked) if c["rel"] >= 2]
            mrrs.append(hits[0] if hits else 0.0)
        return sum(ndcgs) / len(ndcgs), sum(mrrs) / len(mrrs), viol
    pairs = [([a["features"][j] - b["features"][j] for j in range(d)]) for q in tr
             for a in q["candidates"] if elig_fn(a) for b in q["candidates"] if elig_fn(b) and a["rel"] > b["rel"]]
    def fit_rank(lam: float) -> list[float]:
        w, rng = [0.0] * d, random.Random(SEED + 41)
        idx = list(range(len(pairs)))
        for ep in range(25):
            rng.shuffle(idx); lr = 0.08 / (1.0 + 0.05 * ep)
            for i in idx:
                diff = pairs[i]
                z = max(-20.0, min(20.0, sum(w[j] * diff[j] for j in range(d))))
                g = 1.0 - 1.0 / (1.0 + math.exp(-z))
                for j in range(d):
                    w[j] += lr * (g * diff[j] - lam * w[j])
        return w
    best_lam, best_w = max(((l, fit_rank(l)) for l in (0.001, 0.01, 0.05)), key=lambda it: eval_rank(dv, lambda c: sum(a * b for a, b in zip(it[1], c["features"])))[0])
    b_nd, b_mr, b_v = eval_rank(te, lambda c: c["features"][3])
    c_nd, c_mr, c_v = eval_rank(te, lambda c: sum(a * b for a, b in zip(best_w, c["features"])))
    nd_gain, mr_gain = (c_nd - b_nd) / max(b_nd, 1e-9) * 100.0, (c_mr - b_mr) / max(b_mr, 1e-9) * 100.0
    metrics = {"data_source": "user_local_jsonl_verified" if local else "synthetic_engineering_sandbox",
               "splits": split_info, "baseline": {"ndcg@3": round(b_nd, 4), "mrr": round(b_mr, 4), "hard_filter_violations": b_v},
               "candidate": {"ndcg@3": round(c_nd, 4), "mrr": round(c_mr, 4), "ndcg@3_gain_pct": round(nd_gain, 2),
                             "mrr_gain_pct": round(mr_gain, 2), "hard_filter_violations": c_v},
               "mechanics_targets_met": nd_gain >= 8.0 and mr_gain >= 8.0 and c_v == 0 and b_v == 0}
    weights = {"model": "m4_pairwise_linear_ranker", "lambda": best_lam, "weights": [round(v, 6) for v in best_w],
               "hard_filters": ["available==True", "prereq_met==True", "price<=budget"]}
    return metrics, weights

def main() -> None:
    ap = argparse.ArgumentParser(description="SpaceX Agent Hub M1-M4 synthetic engineering sandbox")
    for flag in ("--m1-path", "--m2-path", "--m3a-path", "--m4-path"):
        ap.add_argument(flag, default=None)
    args = ap.parse_args()
    m1_m, m1_w = run_m1(args.m1_path)
    m2_m, m2_w = run_m2(args.m2_path)
    m3a_m, m3a_w = run_m3a(args.m3a_path)
    m3b_m = run_m3b()
    m4_m, m4_w = run_m4(args.m4_path)
    receipts = dict(write_json(n, p) for n, p in (("m1_weights.json", m1_w), ("m2_weights.json", m2_w), ("m3a_weights.json", m3a_w), ("m4_weights.json", m4_w)))
    report = {"mode": "training_mechanics_demonstration", "seed": SEED, "auto_deploy": False, "evidence_of_product_quality": False,
              "disclaimer": "Synthetic engineering sandbox for training mechanics verification only; NOT evidence of product quality.",
              "optional_local_input_adapter": {"supported_flags": ["--m1-path", "--m2-path", "--m3a-path", "--m4-path"], "format": "UTF-8 JSONL with split in {train,dev,test} and disjoint group keys"},
              "models": {"M1": m1_m, "M2": m2_m, "M3A": m3a_m, "M3B": m3b_m, "M4": m4_m}}
    name, rec = write_json("metrics_report.json", report)
    receipts[name] = rec
    write_json("sha256_receipts.json", {"algorithm": "SHA256", "files": receipts})
    print(json.dumps({"written_dir": str(OUT_DIR), "mode": report["mode"], "receipts": receipts}, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()