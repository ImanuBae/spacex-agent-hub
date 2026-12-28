from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import random
import re
import unicodedata

SEED = 20261225
LABELS = (
    "GOAL", "KNOWN_SKILL", "MISSING_SKILL", "REFUSED", "MODE",
    "AVAILABILITY", "BRANCH", "LANGUAGE", "BACKGROUND", "LEVEL",
)
LABEL2ID = {lb: i + 1 for i, lb in enumerate(LABELS)}
K = len(LABELS) + 1
OLD_BASELINE = {
    "micro_f1": 0.4425, "precision": 0.6173, "recall": 0.3448,
    "no_slot_fp": 1, "no_slot_total": 23,
}
CONFIGS = (
    {"name": "dp_balanced", "l2": 0.15, "pos_w": 2.0, "ns_w": 2.5, "tau": 0.20, "decoder": "dp"},
    {"name": "dp_recall", "l2": 0.10, "pos_w": 2.5, "ns_w": 2.0, "tau": 0.00, "decoder": "dp"},
    {"name": "dp_precision", "l2": 0.20, "pos_w": 1.8, "ns_w": 3.0, "tau": 0.55, "decoder": "dp"},
    {"name": "dp_strict_ns", "l2": 0.30, "pos_w": 1.5, "ns_w": 4.0, "tau": 0.90, "decoder": "dp"},
    {"name": "greedy_balanced", "l2": 0.15, "pos_w": 2.0, "ns_w": 2.5, "tau": 0.20, "decoder": "greedy"},
)
WS_RE = re.compile(r"\s+")


def norm_text(s):
    return WS_RE.sub(" ", unicodedata.normalize("NFC", s).strip().casefold())


def strip_accents(s):
    d = unicodedata.normalize("NFD", s)
    return "".join("d" if c == "\u0111" else c for c in d if unicodedata.category(c) != "Mn")


def load_jsonl(path):
    rows = []
    with Path(path).open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            for key in ("id", "family_id", "split", "text", "spans", "is_no_slot"):
                assert key in r, f"Missing {key} in {path}"
            txt = r["text"]
            assert isinstance(txt, str), f"Non-str text in {r['id']}"
            assert bool(r["is_no_slot"]) == (len(r["spans"]) == 0), f"is_no_slot mismatch in {r['id']}"
            for sp in r["spans"]:
                s, e, lb = sp["start"], sp["end"], sp["label"]
                assert isinstance(s, int) and isinstance(e, int) and 0 <= s < e <= len(txt), f"Bad offset in {r['id']}"
                assert lb in LABEL2ID, f"Unknown label {lb} in {r['id']}"
                assert txt[s:e] == sp["text"], f"Unicode offset mismatch in {r['id']}"
            rows.append(r)
    assert rows, f"Empty dataset: {path}"
    return rows


def check_assertions(fit_rows, dev_rows):
    fit_ids = [r["id"] for r in fit_rows]
    dev_ids = [r["id"] for r in dev_rows]
    assert len(fit_ids) == len(set(fit_ids)) and len(dev_ids) == len(set(dev_ids)), "Duplicate row ids"
    assert set(fit_ids).isdisjoint(dev_ids), "Cross-split id leakage"
    fit_fams = {r["family_id"] for r in fit_rows}
    dev_fams = {r["family_id"] for r in dev_rows}
    assert fit_fams.isdisjoint(dev_fams), "Cross-split family_id leakage"
    assert {r["split"] for r in fit_rows}.isdisjoint({r["split"] for r in dev_rows}), "Split tag overlap"
    fit_norms = [norm_text(r["text"]) for r in fit_rows]
    dev_norms = [norm_text(r["text"]) for r in dev_rows]
    assert set(fit_norms).isdisjoint(dev_norms), "Cross-split normalized text duplicate"
    return {
        "exact_unicode_offsets": True,
        "cross_split_id_overlap": 0,
        "cross_split_family_overlap": 0,
        "cross_split_norm_text_overlap": 0,
        "within_fit_norm_dups": len(fit_norms) - len(set(fit_norms)),
        "within_dev_norm_dups": len(dev_norms) - len(set(dev_norms)),
    }


def tokenize(text):
    toks, n, i = [], len(text), 0
    while i < n:
        ch = text[i]
        if ch.isspace():
            i += 1
            continue
        cat = unicodedata.category(ch)[0]
        j = i + 1
        if cat in ("L", "M"):
            while j < n and unicodedata.category(text[j])[0] in ("L", "M"):
                j += 1
            kind = "W"
        elif cat == "N":
            while j < n and unicodedata.category(text[j])[0] == "N":
                j += 1
            kind = "N"
        else:
            kind = cat
        toks.append((i, j, text[i:j], kind))
        i = j
    return toks


def prep_row(row):
    toks = tokenize(row["text"])
    lows = [unicodedata.normalize("NFC", t[2]).casefold() for t in toks]
    plains = [strip_accents(w) for w in lows]
    kinds = [t[3] for t in toks]
    has_up = [any(c.isupper() for c in t[2]) for t in toks]
    all_up = [any(c.isalpha() for c in t[2]) and t[2].isupper() for t in toks]
    s_map = {t[0]: idx for idx, t in enumerate(toks)}
    e_map = {t[1]: idx for idx, t in enumerate(toks)}
    gold_tok = {}
    for sp in row["spans"]:
        i = s_map.get(sp["start"])
        j = e_map.get(sp["end"])
        if i is not None and j is not None and i <= j:
            gold_tok[(i, j)] = LABEL2ID[sp["label"]]
    return {
        "row": row, "toks": toks, "lows": lows, "plains": plains, "kinds": kinds,
        "has_up": has_up, "all_up": all_up, "gold_tok": gold_tok,
    }


def iter_cands(n, max_len):
    for i in range(n):
        hi = min(n, i + max_len)
        for j in range(i, hi):
            yield i, j


def span_feats(pr, i, j):
    lows, plains, kinds = pr["lows"], pr["plains"], pr["kinds"]
    n, L = len(lows), j - i + 1
    f0, e0 = lows[i], lows[j]
    l1 = lows[i - 1] if i > 0 else "<BOS>"
    l2 = lows[i - 2] if i > 1 else "<BOS>"
    l3 = lows[i - 3] if i > 2 else "<BOS>"
    r1 = lows[j + 1] if j + 1 < n else "<EOS>"
    r2 = lows[j + 2] if j + 2 < n else "<EOS>"
    pl1 = plains[i - 1] if i > 0 else "<BOS>"
    pr1 = plains[j + 1] if j + 1 < n else "<EOS>"
    f = [
        f"L={min(L, 8)}", f"PB={int(3 * i / max(1, n))}", f"SK={kinds[i]}", f"EK={kinds[j]}",
        f"F0={f0}", f"E0={e0}", f"L1={l1}", f"L2={l2}", f"L3={l3}",
        f"L21={l2}_{l1}", f"L321={l3}_{l2}_{l1}", f"R1={r1}", f"R2={r2}", f"R12={r1}_{r2}",
        f"SR={l1}|{r1}", f"L1F={l1}|{f0}", f"ER1={e0}|{r1}", f"PL1={pl1}", f"PR1={pr1}",
    ]
    if i == 0:
        f.append("BOS")
    if j == n - 1:
        f.append("EOS")
    if i == 0 and j == n - 1:
        f.append("FULL")
    sl, sk = lows[i:j + 1], kinds[i:j + 1]
    if "N" in sk:
        f.append("HAS_N")
        if all(k == "N" for k in sk):
            f.append("ALL_N")
    if "P" in sk:
        f.append("HAS_P")
    if "S" in sk:
        f.append("HAS_S")
    if any(pr["has_up"][i:j + 1]):
        f.append("HAS_UP")
    if all(pr["all_up"][i:j + 1]):
        f.append("ALL_UP")
    if L >= 2:
        f.extend((f"FE={f0}|{e0}", f"H2={sl[0]}_{sl[1]}", f"T2={sl[-2]}_{sl[-1]}"))
    if L <= 5:
        f.append("EX=" + " ".join(sl))
    if L <= 4:
        f.append("PL=" + " ".join(plains[i:j + 1]))
    for w in dict.fromkeys(sl):
        f.append(f"IN={w}")
    for a, b in dict.fromkeys(zip(sl, sl[1:])):
        f.append(f"IN2={a}_{b}")
    lw = lows[max(0, i - 6):i]
    for w in dict.fromkeys(lw):
        f.append(f"LW={w}")
    for a, b in dict.fromkeys(zip(lw, lw[1:])):
        f.append(f"LW2={a}_{b}")
    for w in dict.fromkeys(lows[j + 1:min(n, j + 5)]):
        f.append(f"RW={w}")
    if len(f0) >= 2:
        f.append(f"FP2={f0[:2]}")
    if len(f0) >= 3:
        f.append(f"FP3={f0[:3]}")
    if len(e0) >= 2:
        f.append(f"ES2={e0[-2:]}")
    if len(e0) >= 3:
        f.append(f"ES3={e0[-3:]}")
    st = " ".join(sl)
    cs = f"^{st[:12]}{st[-12:] if len(st) > 24 else st[12:]}$"
    for c3 in dict.fromkeys(cs[k:k + 3] for k in range(len(cs) - 2)):
        f.append(f"C3={c3}")
    return f


def encode_feats(feats, vocab, add=False):
    if add:
        out = []
        for ft in feats:
            fid = vocab.get(ft)
            if fid is None:
                fid = len(vocab)
                vocab[ft] = fid
            out.append(fid)
        return tuple(out)
    return tuple(fid for ft in feats if (fid := vocab.get(ft)) is not None)


def score_fids(W, b, fids, scale=1.0):
    if not fids:
        return b[:]
    acc = [0.0] * K
    for fid in fids:
        wf = W[fid]
        for k in range(K):
            acc[k] += wf[k]
    mult = scale / math.sqrt(len(fids))
    return [b[k] + acc[k] * mult for k in range(K)]


def sgd_fit(examples, vocab_size, l2_epoch, epochs, rng, lr0=0.25):
    W = [[0.0] * K for _ in range(vocab_size)]
    b = [0.0] * K
    n_ex = max(1, len(examples))
    l2_step = l2_epoch / n_ex
    total_steps = max(1, epochs * n_ex)
    scale, step = 1.0, 0
    order = list(range(len(examples)))
    for _ in range(epochs):
        rng.shuffle(order)
        for idx in order:
            fids, y, sw = examples[idx]
            if not fids:
                continue
            step += 1
            lr = lr0 / (1.0 + 2.0 * step / total_steps)
            logits = score_fids(W, b, fids, scale)
            m = max(logits)
            exps = [math.exp(v - m) for v in logits]
            z = sum(exps)
            scale *= (1.0 - lr * l2_step)
            inv_n = 1.0 / math.sqrt(len(fids))
            w_mult = lr * sw * inv_n / scale
            b_mult = lr * sw
            dgs = [0.0] * K
            for k in range(K):
                g = exps[k] / z - (1.0 if k == y else 0.0)
                b[k] -= b_mult * g
                dgs[k] = w_mult * g
            for fid in fids:
                wf = W[fid]
                for k in range(K):
                    wf[k] -= dgs[k]
            if scale < 1e-4:
                for wf in W:
                    for k in range(K):
                        wf[k] *= scale
                scale = 1.0
    if scale != 1.0:
        for wf in W:
            for k in range(K):
                wf[k] *= scale
    return W, b


def train_model(fit_preps, max_len, l2_epoch, pos_w, ns_w, seed):
    rng = random.Random(seed)
    vocab, examples, seen = {}, [], set()
    for ridx, pr in enumerate(fit_preps):
        n = len(pr["toks"])
        gmap = pr["gold_tok"]
        cands = list(iter_cands(n, max_len))
        if gmap:
            near, rest = [], []
            for i, j in cands:
                if (i, j) in gmap:
                    seen.add((ridx, i, j))
                    examples.append((encode_feats(span_feats(pr, i, j), vocab, True), gmap[(i, j)], pos_w))
                    continue
                d_min = min((abs(i - gi) + abs(j - gj) for gi, gj in gmap if not (j < gi or i > gj)), default=99)
                if d_min <= 4:
                    near.append((d_min, i, j))
                else:
                    rest.append((i, j))
            near.sort()
            for _, i, j in near[:12 * len(gmap)]:
                seen.add((ridx, i, j))
                examples.append((encode_feats(span_feats(pr, i, j), vocab, True), 0, 1.0))
            rng.shuffle(rest)
            for i, j in rest[:8]:
                seen.add((ridx, i, j))
                examples.append((encode_feats(span_feats(pr, i, j), vocab, True), 0, 1.0))
        else:
            rng.shuffle(cands)
            for i, j in cands[:16]:
                seen.add((ridx, i, j))
                examples.append((encode_feats(span_feats(pr, i, j), vocab, True), 0, ns_w))
    W1, b1 = sgd_fit(examples, len(vocab), l2_epoch, 6, rng)
    frozen_vocab1 = dict(vocab)
    for ridx, pr in enumerate(fit_preps):
        is_ns = pr["row"]["is_no_slot"]
        hard = []
        for i, j in iter_cands(len(pr["toks"]), max_len):
            if (ridx, i, j) in seen:
                continue
            fids = encode_feats(span_feats(pr, i, j), frozen_vocab1, False)
            logits = score_fids(W1, b1, fids)
            margin = max(logits[1:]) - logits[0]
            if margin > -1.0:
                hard.append((margin, i, j))
        hard.sort(reverse=True)
        lim, sw = (12, ns_w) if is_ns else (8, 1.2)
        for _, i, j in hard[:lim]:
            seen.add((ridx, i, j))
            examples.append((encode_feats(span_feats(pr, i, j), vocab, True), 0, sw))
    W, b = sgd_fit(examples, len(vocab), l2_epoch, 8, random.Random(seed + 997))
    return W, b, vocab


def decode_row(pr, max_len, W, b, vocab, tau, mode):
    toks, n = pr["toks"], len(pr["toks"])
    cands = []
    for i, j in iter_cands(n, max_len):
        fids = encode_feats(span_feats(pr, i, j), vocab, False)
        logits = score_fids(W, b, fids)
        best_c = max(range(1, K), key=lambda c: logits[c])
        margin = logits[best_c] - logits[0]
        if margin > tau:
            cands.append((i, j, best_c, margin))
    if mode == "dp":
        by_end = defaultdict(list)
        for i, j, c, m in cands:
            by_end[j].append((i, c, m, m - tau))
        dp, back = [0.0] * (n + 1), [None] * (n + 1)
        for t in range(1, n + 1):
            best, choice = dp[t - 1], None
            for i, c, m, w in by_end[t - 1]:
                val = dp[i] + w
                if val > best + 1e-12:
                    best, choice = val, (i, t - 1, c, m)
            dp[t], back[t] = best, choice
        chosen, t = [], n
        while t > 0:
            if back[t] is None:
                t -= 1
            else:
                chosen.append(back[t])
                t = back[t][0]
        chosen.reverse()
    else:
        cands.sort(key=lambda x: (-x[3], -(x[1] - x[0]), x[0]))
        used, chosen = [False] * n, []
        for i, j, c, m in cands:
            if not any(used[i:j + 1]):
                for t in range(i, j + 1):
                    used[t] = True
                chosen.append((i, j, c, m))
        chosen.sort()
    txt = pr["row"]["text"]
    return [
        {"start": toks[i][0], "end": toks[j][1], "label": LABELS[c - 1], "text": txt[toks[i][0]:toks[j][1]]}
        for i, j, c, _ in chosen
    ]


def prf(tp, fp, fn):
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * p * r / (p + r) if p + r else 0.0
    return round(p, 4), round(r, 4), round(f1, 4)


def evaluate(dev_preps, all_preds):
    tp = fp = fn = ns_rows = ns_fp_rows = ns_fp_spans = 0
    per = {lb: [0, 0, 0] for lb in LABELS}
    for pr, preds in zip(dev_preps, all_preds):
        row = pr["row"]
        gset = {(s["start"], s["end"], s["label"]) for s in row["spans"]}
        pset = {(s["start"], s["end"], s["label"]) for s in preds}
        if row["is_no_slot"]:
            ns_rows += 1
            if pset:
                ns_fp_rows += 1
                ns_fp_spans += len(pset)
        tp += len(gset & pset)
        fp += len(pset - gset)
        fn += len(gset - pset)
        for _, _, lb in gset & pset:
            per[lb][0] += 1
        for _, _, lb in pset - gset:
            per[lb][1] += 1
        for _, _, lb in gset - pset:
            per[lb][2] += 1
    p, r, f1 = prf(tp, fp, fn)
    per_slot = {}
    for lb, (ltp, lfp, lfn) in per.items():
        lp, lr, lf1 = prf(ltp, lfp, lfn)
        per_slot[lb] = {
            "gold": ltp + lfn, "pred": ltp + lfp, "tp": ltp, "fp": lfp, "fn": lfn,
            "precision": lp, "recall": lr, "f1": lf1,
        }
    return {
        "tp": tp, "fp": fp, "fn": fn, "precision": p, "recall": r, "micro_f1": f1,
        "no_slot_fp_rows": ns_fp_rows, "no_slot_total": ns_rows, "no_slot_fp_spans": ns_fp_spans,
        "per_slot": per_slot,
    }


def main():
    fit_rows, dev_rows = load_jsonl("fit.jsonl"), load_jsonl("dev.jsonl")
    assertions = check_assertions(fit_rows, dev_rows)
    fit_preps = [prep_row(r) for r in fit_rows]
    dev_preps = [prep_row(r) for r in dev_rows]
    fit_gold_total = sum(len(r["spans"]) for r in fit_rows)
    fit_gold_aligned = sum(len(pr["gold_tok"]) for pr in fit_preps)
    max_len = max([1] + [j - i + 1 for pr in fit_preps for i, j in pr["gold_tok"]])
    dev_gold_total = sum(len(r["spans"]) for r in dev_rows)
    oracle_hits = 0
    for pr in dev_preps:
        toks = pr["toks"]
        cand_spans = {(toks[i][0], toks[j][1]) for i, j in iter_cands(len(toks), max_len)}
        oracle_hits += sum(1 for sp in pr["row"]["spans"] if (sp["start"], sp["end"]) in cand_spans)
    fit_label_counts = Counter(sp["label"] for r in fit_rows for sp in r["spans"])
    model_cache, results = {}, []
    for idx, cfg in enumerate(CONFIGS):
        mkey = (cfg["l2"], cfg["pos_w"], cfg["ns_w"])
        if mkey not in model_cache:
            model_cache[mkey] = train_model(fit_preps, max_len, cfg["l2"], cfg["pos_w"], cfg["ns_w"], SEED + idx)
        W, b, vocab = model_cache[mkey]
        preds = [decode_row(pr, max_len, W, b, vocab, cfg["tau"], cfg["decoder"]) for pr in dev_preps]
        ev = evaluate(dev_preps, preds)
        results.append({"config": cfg, "eval": ev, "mkey": mkey})
    best = max(
        results,
        key=lambda x: (
            x["eval"]["no_slot_fp_rows"] <= OLD_BASELINE["no_slot_fp"],
            x["eval"]["micro_f1"],
            -x["eval"]["no_slot_fp_rows"],
            x["eval"]["precision"],
        ),
    )
    bev = best["eval"]
    beats_f1 = bev["micro_f1"] > OLD_BASELINE["micro_f1"]
    safe_ns = bev["no_slot_fp_rows"] <= OLD_BASELINE["no_slot_fp"]
    decision = "PROMISING_CANDIDATE" if (beats_f1 and safe_ns) else "REJECT"
    out_dir = Path("outputs")
    out_dir.mkdir(parents=True, exist_ok=True)
    weights_path = None
    if decision == "PROMISING_CANDIDATE":
        W, b, vocab = model_cache[best["mkey"]]
        weights_file = out_dir / "slot_weights.json"
        weights_path = str(weights_file).replace("\\", "/")
        sparse_w = {
            ft: [round(v, 6) for v in W[fid]]
            for ft, fid in vocab.items()
            if any(abs(v) > 1e-6 for v in W[fid])
        }
        weights_file.write_text(
            json.dumps({
                "seed": SEED, "labels": list(LABELS), "max_tok_len": max_len,
                "config": best["config"], "bias": [round(v, 6) for v in b], "weights": sparse_w,
            }, ensure_ascii=False),
            encoding="utf-8",
        )
    report = {
        "note": "DEV selection only; no independent test evaluation.",
        "seed": SEED,
        "assertions": assertions,
        "fit_counts": {
            "rows": len(fit_rows),
            "slot_rows": sum(not r["is_no_slot"] for r in fit_rows),
            "no_slot_rows": sum(r["is_no_slot"] for r in fit_rows),
            "gold_spans": fit_gold_total,
            "gold_aligned": fit_gold_aligned,
            "max_fit_gold_tok_len": max_len,
            "per_label_gold": {lb: fit_label_counts[lb] for lb in LABELS},
        },
        "dev_counts": {
            "rows": len(dev_rows),
            "slot_rows": sum(not r["is_no_slot"] for r in dev_rows),
            "no_slot_rows": sum(r["is_no_slot"] for r in dev_rows),
            "gold_spans": dev_gold_total,
            "candidate_oracle_hits": oracle_hits,
            "candidate_oracle_recall": round(oracle_hits / dev_gold_total, 4) if dev_gold_total else 0.0,
        },
        "old_dev_baseline": OLD_BASELINE,
        "dev_configs": [
            {
                **r["config"],
                "micro_f1": r["eval"]["micro_f1"],
                "precision": r["eval"]["precision"],
                "recall": r["eval"]["recall"],
                "no_slot_fp_rows": r["eval"]["no_slot_fp_rows"],
                "no_slot_total": r["eval"]["no_slot_total"],
                "no_slot_fp_spans": r["eval"]["no_slot_fp_spans"],
            }
            for r in results
        ],
        "selected": {"config": best["config"], **bev},
        "comparison_vs_old_dev_baseline": {
            "delta_f1": round(bev["micro_f1"] - OLD_BASELINE["micro_f1"], 4),
            "delta_precision": round(bev["precision"] - OLD_BASELINE["precision"], 4),
            "delta_recall": round(bev["recall"] - OLD_BASELINE["recall"], 4),
            "beats_baseline_f1": beats_f1,
            "no_slot_safety_ok": safe_ns,
        },
        "decision": decision,
        "weights_path": weights_path,
    }
    (out_dir / "slot_dev_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({
        "decision": decision,
        "note": report["note"],
        "selected_config": best["config"]["name"],
        "candidate_oracle_recall": report["dev_counts"]["candidate_oracle_recall"],
        "dev_micro_p_r_f1": [bev["precision"], bev["recall"], bev["micro_f1"]],
        "old_dev_baseline_f1": OLD_BASELINE["micro_f1"],
        "no_slot_fp": f"{bev['no_slot_fp_rows']}/{bev['no_slot_total']}",
        "weights_path": weights_path,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()