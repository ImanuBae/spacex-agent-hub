#!/usr/bin/env python3
"""Fail-closed Vietnamese M1 dataset admission guard (Python 3.11 stdlib)."""
import argparse, collections, hashlib, itertools, json, pathlib, re, sys, unicodedata

LABELS = frozenset("GOAL KNOWN_SKILL MISSING_SKILL REFUSED MODE AVAILABILITY BRANCH LANGUAGE BACKGROUND LEVEL".split())
INTENTS = frozenset("adjust career clarify compare detail handoff out_of_scope roadmap schedule search social".split())
REQ_KEYS = frozenset("id family_id split text spans is_no_slot".split())
SPAN_KEYS = frozenset("start end label text".split())
BRANCH_EXACT = frozenset(("hcm", "tphcm", "tp hcm", "sg", "hn", "dn", "hp", "ct"))
BRANCH_CITIES = frozenset((
    "ho chi minh|sai gon|saigon|ha noi|hanoi|da nang|danang|hai phong|haiphong|can tho|cantho|binh duong|dong nai|bien hoa|vung tau|ba ria|"
    "hue|nha trang|khanh hoa|da lat|lam dong|quy nhon|binh dinh|vinh|nghe an|thanh hoa|thai nguyen|bac ninh|quang ninh|ha long|nam dinh|"
    "hai duong|hung yen|long an|tien giang|an giang|kien giang|phu quoc|buon ma thuot|dak lak|gia lai|thai binh|ninh binh|quang nam|hoi an|"
    "phu tho|lao cai|lang son|bac giang|vinh phuc|ha tinh|quang binh|quang tri|quang ngai|phu yen|ninh thuan|binh thuan|tay ninh|binh phuoc|"
    "ben tre|tra vinh|vinh long|dong thap|soc trang|bac lieu|ca mau|hau giang"
).split("|"))
VN_DIAC_RE = re.compile(r"[\u00c0-\u00c3\u00c8-\u00ca\u00cc\u00cd\u00d2-\u00d5\u00d9\u00da\u00dd\u00e0-\u00e3\u00e8-\u00ea\u00ec\u00ed\u00f2-\u00f5\u00f9\u00fa\u00fd\u0102\u0103\u0110\u0111\u0128\u0129\u0168\u0169\u01a0\u01a1\u01af\u01b0\u1ea0-\u1ef9]")
NON_ASCII_RE = re.compile(r"[^\x00-\x7f]+")
BOX_BLOCK_RE = re.compile(r"[\u2500-\u25a0]")
RESIDUE_RE = re.compile(r"[\u00a1-\u00ac\u00ae-\u00bf\u00c4-\u00c7\u00d1\u00d6\u00dc\u00df\u00e4-\u00e7\u00eb\u00ee\u00ef\u00f1\u00f6\u00f7\u00fb\u00fc\u00ff\u0192\u2020\u2021\u2030\u20a7\u2122\u2200-\u22ff\u2310\u2320\u2321\u0393-\u03c9]|(?:\u00c2|\u00c3|A)[\u00a0\u00ad\u2018-\u2026]|[A-Za-z][\u00a0\u00ad][A-Za-z]")
BRANCH_TERM_RE = re.compile(r"\b(?:chi nhanh|co so)\b")
BRANCH_PFX_RE = re.compile(r"^(?:tp|thanh pho|tinh|khu vuc)\s+")
SAFE_ID_RE = re.compile(r"[A-Za-z0-9._:-]{1,64}")

def fold_text(s):
    s = s.replace("\u0111", "d").replace("\u0110", "d")
    s = "".join(c for c in unicodedata.normalize("NFKD", s) if unicodedata.category(c) != "Mn")
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s.lower()).split())

def char3(s):
    return {s[i:i + 3] for i in range(len(s) - 2)} if len(s) >= 3 else ({s} if s else set())

def valid_branch(span_text):
    f = fold_text(span_text)
    if not f:
        return False
    if BRANCH_TERM_RE.search(f):
        return True
    core = BRANCH_PFX_RE.sub("", f)
    return core in BRANCH_EXACT or core in BRANCH_CITIES or any(re.search(r"\b" + re.escape(c) + r"\b", f) for c in BRANCH_CITIES)

def detect_reversible(text):
    hits, runs = [], NON_ASCII_RE.findall(text)
    for enc, reason in (("cp437", "reversible_cp437_mojibake"), ("cp1252", "reversible_cp1252_mojibake")):
        for seg in (text, *runs) if runs else ():
            if len(seg) < 2:
                continue
            try:
                dec = seg.encode(enc).decode("utf-8")
            except UnicodeError:
                continue
            if dec != seg and len(dec) < len(seg) and (VN_DIAC_RE.search(dec) or any(0x00C0 <= ord(c) <= 0x024F or 0x2010 <= ord(c) <= 0x2027 for c in dec)):
                hits.append(reason); break
    return hits

def check_text(text):
    if any(0xD800 <= ord(c) <= 0xDFFF for c in text):
        return ["unpaired_surrogate"]
    checks = (("\ufffd" in text, "replacement_char_fffd"), (unicodedata.normalize("NFC", text) != text, "non_nfc_text"),
              (any(unicodedata.category(c) == "Cc" for c in text), "control_char"),
              (bool(BOX_BLOCK_RE.search(text)), "box_or_block_char"), (bool(RESIDUE_RE.search(text)), "mojibake_residue"))
    return [r for cond, r in checks if cond] + detect_reversible(text)

def validate_row(row):
    if not isinstance(row, dict):
        return ["row_not_object"]
    errs = ["missing_required_fields"] if not REQ_KEYS.issubset(row) else []
    for k in ("id", "family_id", "split"):
        v = row.get(k)
        if not isinstance(v, str) or not v.strip() or check_text(v):
            errs.append("invalid_" + k)
    text = row.get("text")
    text_ok = isinstance(text, str) and bool(text.strip())
    errs.extend(check_text(text) if text_ok else ["invalid_text"])
    no_slot = row.get("is_no_slot")
    if type(no_slot) is not bool:
        errs.append("invalid_is_no_slot")
    if "intent" in row and (not isinstance(row["intent"], str) or row["intent"] not in INTENTS):
        errs.append("invalid_intent")
    for flag in ("accented", "negative", "is_negative_handoff", "is_ambiguity_control"):
        if flag in row and type(row[flag]) is not bool:
            errs.append("invalid_" + flag + "_flag")
    spans = row.get("spans")
    if not isinstance(spans, list):
        return errs + ["invalid_spans"]
    if no_slot is True and spans: errs.append("no_slot_with_spans")
    elif no_slot is False and not spans: errs.append("empty_spans_without_no_slot")
    iv = []
    for sp in spans:
        if not isinstance(sp, dict) or not SPAN_KEYS.issubset(sp):
            errs.append("invalid_span_object"); continue
        st, en, lb, stxt = sp["start"], sp["end"], sp["label"], sp["text"]
        if type(st) is not int or type(en) is not int or not isinstance(lb, str) or not isinstance(stxt, str):
            errs.append("invalid_span_types"); continue
        if lb not in LABELS: errs.append("invalid_label")
        if text_ok:
            if not (0 <= st < en <= len(text)): errs.append("invalid_span_bounds")
            elif text[st:en] != stxt: errs.append("span_text_mismatch")
            else: iv.append((st, en))
        if lb == "BRANCH" and not valid_branch(stxt): errs.append("branch_review_required")
    iv.sort()
    if any(a[1] > b[0] for a, b in zip(iv, iv[1:])): errs.append("span_overlap")
    return errs

def audit_streams(streams):
    files, lhashes, row_ids, real_idxs = [], [], [], []
    row_errs, split_rows = collections.defaultdict(set), collections.defaultdict(list)
    by_split, by_label, by_intent, reasons_ct = (collections.Counter() for _ in range(4))
    seen_ids, fam_split, fold_split = set(), {}, {}
    acc_ct = noacc_ct = noslot_ct = 0
    for role, name, raw in streams:
        files.append({"role": role, "name": name, "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)})
        lines = raw[:-1].split(b"\n") if raw.endswith(b"\n") else (raw.split(b"\n") if raw else [])
        nonempty = 0
        for ln, raw_ln in enumerate(lines, 1):
            raw_ln = raw_ln[:-1] if raw_ln.endswith(b"\r") else raw_ln
            if not raw_ln.strip(): continue
            nonempty += 1; idx = len(row_ids); real_idxs.append(idx)
            lhashes.append(f"{role}:{ln}:{hashlib.sha256(raw_ln).hexdigest()}")
            fb = f"{role}:line:{ln}"
            try: line_str = raw_ln.decode("utf-8", "strict")
            except UnicodeDecodeError: row_ids.append(fb); row_errs[idx].add("invalid_utf8_bytes"); continue
            try: row = json.loads(line_str)
            except json.JSONDecodeError: row_ids.append(fb); row_errs[idx].add("invalid_json"); continue
            rid = row.get("id") if isinstance(row, dict) else None
            row_ids.append(rid if isinstance(rid, str) and SAFE_ID_RE.fullmatch(rid) else fb)
            row_errs[idx].update(validate_row(row))
            if not isinstance(row, dict): continue
            sp_val = row.get("split") if isinstance(row.get("split"), str) and row.get("split").strip() else "_unknown"
            skey = f"{role}:{sp_val}"; by_split[skey] += 1
            if sp_val != role: row_errs[idx].add("split_role_mismatch")
            if isinstance(rid, str) and rid:
                if rid in seen_ids: row_errs[idx].add("duplicate_row_id")
                else: seen_ids.add(rid)
            fid = row.get("family_id")
            if isinstance(fid, str) and fid:
                if fid in fam_split and fam_split[fid] != skey: row_errs[idx].add("cross_split_family_dup")
                else: fam_split.setdefault(fid, skey)
            if row.get("is_no_slot") is True: noslot_ct += 1
            if isinstance(row.get("intent"), str) and row["intent"] in INTENTS: by_intent[row["intent"]] += 1
            if isinstance(row.get("spans"), list):
                for sp in row["spans"]:
                    if isinstance(sp, dict) and isinstance(sp.get("label"), str) and sp["label"] in LABELS: by_label[sp["label"]] += 1
            txt = row.get("text")
            if isinstance(txt, str) and txt.strip() and "unpaired_surrogate" not in row_errs[idx]:
                if VN_DIAC_RE.search(txt): acc_ct += 1
                elif txt.isascii(): noacc_ct += 1
                ft = fold_text(txt)
                if ft:
                    if ft in fold_split and fold_split[ft] != skey: row_errs[idx].add("cross_split_folded_dup")
                    else: fold_split.setdefault(ft, skey)
                    split_rows[skey].append((idx, ft, char3(ft)))
        if nonempty == 0:
            row_errs[len(row_ids)].add("empty_file"); row_ids.append(f"{role}:empty")
    for s1, s2 in itertools.combinations(sorted(split_rows), 2):
        inv = collections.defaultdict(list)
        for k, (_, _, g1) in enumerate(split_rows[s1]):
            for g in g1: inv[g].append(k)
        for idx2, f2, g2 in split_rows[s2]:
            ov = collections.Counter()
            for g in g2:
                for k in inv.get(g, ()): ov[k] += 1
            for k, inter in ov.items():
                _, f1, g1 = split_rows[s1][k]
                if f1 != f2 and inter / (len(g1) + len(g2) - inter) >= 0.8:
                    row_errs[idx2].add("cross_split_near_dup"); break
    invalid = [{"id": row_ids[i], "reasons": sorted(row_errs[i])} for i in sorted(row_errs) if row_errs[i]]
    for item in invalid:
        for r in item["reasons"]: reasons_ct[r] += 1
    total = len(real_idxs)
    valid_ct = sum(1 for i in real_idxs if not row_errs.get(i))
    admitted = total > 0 and not invalid and bool(streams)
    return {
        "status": "ADMITTED" if admitted else "REJECTED", "admitted": admitted, "files": files,
        "dataset_hash": hashlib.sha256("\n".join(lhashes).encode("ascii")).hexdigest(),
        "counts": {
            "total_rows": total, "valid_rows": valid_ct, "rejected_rows": total - valid_ct,
            "review_flagged_rows": reasons_ct.get("branch_review_required", 0),
            "accented_text_rows": acc_ct, "accentless_text_rows": noacc_ct, "no_slot_rows": noslot_ct,
            "by_split": dict(by_split), "by_label": dict(by_label), "by_intent": dict(by_intent), "reason_counts": dict(reasons_ct),
        },
        "invalid_rows": invalid,
    }

def resolve_cwd_jsonl(name):
    if not name or name.startswith(".") or any(ch in name for ch in ("/", "\\", ":", "..")):
        raise ValueError("invalid_basename")
    p = pathlib.Path(name)
    if p.is_absolute() or p.name != name or p.suffix.lower() != ".jsonl" or not p.stem:
        raise ValueError("invalid_basename")
    cwd = pathlib.Path.cwd().resolve()
    full = cwd / name
    if full.is_symlink() or not full.is_file() or full.resolve().parent != cwd:
        raise ValueError("file_not_found_in_cwd")
    return full

def run_self_test():
    def rb(rid, fid, sp, txt, spans, ns=False, **kw):
        return (json.dumps({"id": rid, "family_id": fid, "split": sp, "text": txt, "spans": spans, "is_no_slot": ns, **kw}, ensure_ascii=False) + "\n").encode("utf-8")
    rs = lambda rep: {r for x in rep["invalid_rows"] for r in x["reasons"]}
    t1 = "MU\u1ed0N H\u1eccC PYTHON T\u1ea0I H\u00c0 N\u1ed8I"
    sp1 = [{"start": t1.index("PYTHON"), "end": t1.index("PYTHON") + 6, "label": "GOAL", "text": "PYTHON"}, {"start": t1.index("H\u00c0"), "end": len(t1), "label": "BRANCH", "text": "H\u00c0 N\u1ed8I"}]
    r1 = audit_streams([("fit", "f.jsonl", rb("r1", "f1", "fit", t1, sp1, intent="search", accented=True, negative=False))])
    r2 = audit_streams([("fit", "f.jsonl", rb("r2", "f2", "fit", "muon hoc java co so cau giay", [{"start": 9, "end": 13, "label": "GOAL", "text": "java"}, {"start": 14, "end": 28, "label": "BRANCH", "text": "co so cau giay"}], accented=False))])
    r3 = audit_streams([("fit", "f.jsonl", rb("r3", "f3", "fit", "\u0110\u00c3 BI\u1ebeT R\u1ed2I C\u1ea2M \u01a0N", [], True, intent="social"))])
    orig4 = "Ti\u1ebfng Vi\u1ec7t"; bad4 = orig4.encode("utf-8").decode("cp437"); raw4 = rb("r4", "f4", "fit", bad4, [], True)
    r4 = audit_streams([("fit", "f.jsonl", raw4)])
    r5 = audit_streams([("fit", "f.jsonl", rb("r5", "f5", "fit", orig4.encode("utf-8").decode("cp1252"), [], True))])
    r6 = audit_streams([("fit", "f.jsonl", b'{"id":"r6","family_id":"f6","split":"fit","text":"a\xff\xfe","spans":[],"is_no_slot":true}\n')])
    st7 = "".join(c for c in unicodedata.normalize("NFKD", "H\u1ecdc N\u1ed9i".encode("utf-8").decode("cp437")) if unicodedata.category(c) != "Mn")
    r7a = audit_streams([("fit", "f.jsonl", rb("r7a", "f7a", "fit", st7, [], True))])
    r7b = audit_streams([("fit", "f.jsonl", rb("r7b", "f7b", "fit", BOX_BLOCK_RE.sub("", st7), [], True))])
    r8 = audit_streams([("fit", "f.jsonl", rb("r8", "f8", "fit", "hoc \ufffd python", [], True))])
    r9a = audit_streams([("fit", "f.jsonl", rb("r9a", "f9a", "fit", "Tie\u0302\u0301ng", [], True))])
    r9b = audit_streams([("fit", "f.jsonl", b'{"id":"r9b","family_id":"f9b","split":"fit","text":"a\\ud800b","spans":[],"is_no_slot":true}\n')])
    r10 = audit_streams([("fit", "f.jsonl", rb("r10", "f10", "fit", "hoc python", [{"start": 0, "end": 3, "label": "GOAL", "text": "pyt"}]))])
    r11 = audit_streams([("fit", "f.jsonl", rb("r11", "f11", "fit", "hoc python co ban", [{"start": 0, "end": 10, "label": "GOAL", "text": "hoc python"}, {"start": 4, "end": 17, "label": "LEVEL", "text": "python co ban"}]))])
    r12 = audit_streams([("fit", "f.jsonl", rb("r12", "f12", "fit", "hoc python", [{"start": 4, "end": 10, "label": "SALARY", "text": "python"}], intent="BAD", accented="yes"))])
    br_sp = {"start": 4, "end": 11, "label": "BRANCH", "text": "backend"}
    r13 = audit_streams([("fit", "f.jsonl", rb("r13", "f13", "fit", "hoc backend", [br_sp]))])
    r14 = audit_streams([("fit", "fit.jsonl", rb("d1", "fam1", "fit", "Mu\u1ed1n h\u1ecdc Python c\u01a1 b\u1ea3n", [], True) + rb("d2", "fam2", "fit", "toi muon hoc lap trinh python co ban tai ha noi", [], True)),
                         ("holdout", "hold.jsonl", rb("d3", "fam1", "holdout", "em can tim lop java buoi toi o da nang", [], True) + rb("d4", "fam4", "holdout", "muon hoc python co ban", [], True) + rb("d5", "fam5", "holdout", "toi muon hoc lap trinh python co ban tai ha noi nhe", [], True))])
    bad_paths = all(not _path_ok(p) for p in ("../a.jsonl", "/a.jsonl", "sub/a.jsonl", "a.txt"))
    r4_dump = json.dumps(r4, ensure_ascii=False)
    cases = [
        ("clean_diacritics_upper", r1["admitted"] and r1["counts"]["accented_text_rows"] == 1),
        ("clean_accentless", r2["admitted"] and r2["counts"]["accentless_text_rows"] == 1),
        ("clean_no_slot_tilde", r3["admitted"] and r3["counts"]["no_slot_rows"] == 1),
        ("cp437_mojibake", not r4["admitted"] and {"reversible_cp437_mojibake", "box_or_block_char"} <= rs(r4)),
        ("cp1252_mojibake", not r5["admitted"] and "reversible_cp1252_mojibake" in rs(r5)),
        ("invalid_utf8_bytes", not r6["admitted"] and "invalid_utf8_bytes" in rs(r6)),
        ("stripped_damaged_output", not r7a["admitted"] and not r7b["admitted"] and "mojibake_residue" in rs(r7a) and "mojibake_residue" in rs(r7b)),
        ("fffd_rejected", not r8["admitted"] and "replacement_char_fffd" in rs(r8)),
        ("non_nfc_and_surrogate", not r9a["admitted"] and "non_nfc_text" in rs(r9a) and not r9b["admitted"] and "unpaired_surrogate" in rs(r9b)),
        ("span_offset_mismatch", not r10["admitted"] and "span_text_mismatch" in rs(r10)),
        ("span_overlap", not r11["admitted"] and "span_overlap" in rs(r11)),
        ("wrong_label_intent_flag", not r12["admitted"] and {"invalid_label", "invalid_intent", "invalid_accented_flag"} <= rs(r12)),
        ("branch_misuse_no_relabel", not r13["admitted"] and "branch_review_required" in rs(r13) and br_sp["label"] == "BRANCH"),
        ("cross_split_dups_neardups", not r14["admitted"] and {"cross_split_family_dup", "cross_split_folded_dup", "cross_split_near_dup"} <= rs(r14)),
        ("no_auto_repair_and_path_guard", orig4 not in r4_dump and bad4 not in r4_dump and raw4 == rb("r4", "f4", "fit", bad4, [], True) and bad_paths),
    ]
    passed = sum(1 for _, ok in cases if ok)
    rep = {"mode": "self_test", "passed": passed, "failed": len(cases) - passed, "total": len(cases), "results": [{"name": n, "ok": ok} for n, ok in cases]}
    print(json.dumps(rep, ensure_ascii=True))
    return 0 if passed == len(cases) else 1

def _path_ok(name):
    try: resolve_cwd_jsonl(name); return True
    except ValueError: return False

def main(argv=None):
    ap = argparse.ArgumentParser(add_help=True)
    ap.add_argument("--fit"); ap.add_argument("--holdout"); ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args(argv)
    if args.self_test:
        if args.fit or args.holdout:
            print(json.dumps({"status": "REJECTED", "admitted": False, "error": "self_test_disallows_files"})); return 1
        return run_self_test()
    if not args.fit and not args.holdout:
        print(json.dumps({"status": "REJECTED", "admitted": False, "error": "no_input_specified"})); return 1
    if args.fit and args.holdout and args.fit == args.holdout:
        print(json.dumps({"status": "REJECTED", "admitted": False, "error": "duplicate_input_file"})); return 1
    streams = []
    for role, fname in (("fit", args.fit), ("holdout", args.holdout)):
        if not fname: continue
        try: p = resolve_cwd_jsonl(fname)
        except ValueError as e:
            print(json.dumps({"status": "REJECTED", "admitted": False, "error": str(e), "role": role})); return 1
        streams.append((role, p.name, p.read_bytes()))
    rep = audit_streams(streams)
    print(json.dumps(rep, ensure_ascii=True))
    return 0 if rep["admitted"] else 1

if __name__ == "__main__":
    sys.exit(main())
