"""One-time, pre-score admission of independently authored synthetic challenge."""
import argparse, collections, hashlib, json, pathlib, re, unicodedata
import guard_final as guard
ROOT=pathlib.Path(__file__).resolve().parent
FIT_SHA="dba00d56e24a76b6c9f3507ce2d4655ae0c392b268d7db5a2f5dc7ad5e2fd590"
INTENTS=guard.INTENTS; LABELS=guard.LABELS
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def markup(text):
    if not isinstance(text,str) or not text.strip() or unicodedata.normalize("NFC",text)!=text:raise ValueError("invalid_marker_text")
    chunks=[];spans=[];end=0;curr=0
    for m in re.finditer(r"\[\[([A-Z_]+)\|([^\[\]\r\n]+)\]\]",text):
        literal=text[end:m.start()]
        if "[[" in literal or "]]" in literal:raise ValueError("broken_marker")
        chunks.append(literal);curr+=len(literal);label,value=m.groups()
        if label not in LABELS or value!=value.strip() or not value:raise ValueError("bad_marker")
        spans.append({"start":curr,"end":curr+len(value),"label":label,"text":value});chunks.append(value);curr+=len(value);end=m.end()
    tail=text[end:]
    if "[[" in tail or "]]" in tail:raise ValueError("broken_marker")
    chunks.append(tail);return "".join(chunks),spans
def load_author():
    src=ROOT.parent/"author"/"ANTI-CHALLENGE.txt"
    raw=src.read_text(encoding="utf-8-sig")
    m=re.fullmatch(r"\s*```jsonl\s*\n(.*?)\n```\s*",raw,flags=re.S)
    if not m:raise ValueError("expected_single_jsonl_block")
    lines=m[1].splitlines()
    rows=[json.loads(line) for line in lines if line.strip()]
    if len(rows)!=88:raise ValueError("expected_88_raw_rows")
    if {r.get("id") for r in rows}!={f"blind-{i:03d}" for i in range(1,89)}:raise ValueError("id_mismatch")
    return src,rows
def main():
    p=argparse.ArgumentParser();p.add_argument("--manual-quarantine",required=True,choices=["reviewed-quarantine.json"]);a=p.parse_args()
    fitpath=ROOT/"fit.jsonl"
    if digest(fitpath)!=FIT_SHA:raise ValueError("fit_hash")
    fit=[json.loads(x) for x in fitpath.read_text(encoding="utf-8").splitlines()]
    src,raw=load_author();q=json.loads((ROOT/a.manual_quarantine).read_text(encoding="utf-8-sig"))
    if not isinstance(q,dict) or not set(q)<=set(r["id"] for r in raw) or not all(isinstance(v,str) and v.strip() for v in q.values()):raise ValueError("invalid_review")
    original_folds={guard.fold_text(r["text"]) for r in fit}
    oldgrams=[guard.char3(x) for x in original_folds]
    keep=[];dropped=[];seen=set();grams=[]
    for r in sorted(raw,key=lambda x:x["id"]):
        rid=r["id"]
        if rid in q:dropped.append({"id":rid,"reason":"review:"+q[rid]});continue
        try:
            if set(r)!={"id","intent","marked_text","handoff"} or r["intent"] not in INTENTS or r["handoff"] not in ("yes","no","ambiguous"):raise ValueError("schema")
            text,spans=markup(r["marked_text"])
            row={"id":rid,"family_id":rid,"split":"holdout","intent":r["intent"],"text":text,"spans":spans,"is_no_slot":not spans}
            errors=guard.validate_row(row)
            if errors:raise ValueError(",".join(errors))
            f=guard.fold_text(text)
            if not f or f in original_folds or f in seen:raise ValueError("folded_duplicate")
            g=guard.char3(f)
            def near(o):return len(g&o)/len(g|o)>=.8 if g|o else True
            if any(near(o) for o in oldgrams) or any(near(o) for o in grams):raise ValueError("char3_near_duplicate")
            keep.append(row);seen.add(f);grams.append(g)
        except (ValueError,TypeError,KeyError) as e:dropped.append({"id":rid,"reason":str(e)})
    ic=collections.Counter(r["intent"] for r in keep); sc=collections.Counter(s["label"] for r in keep for s in r["spans"]); ns=sum(r["is_no_slot"] for r in keep)
    passed=len(keep)>=70 and all(ic[i]>=5 for i in INTENTS) and all(sc[l]>=4 for l in LABELS) and ns>=20
    output=ROOT/"challenge.jsonl"; rec=ROOT/"admission.json"
    if output.exists() or rec.exists():raise ValueError("admission_already_frozen")
    report={"raw_rows":len(raw),"rows":len(keep),"intents":dict(ic),"slots":dict(sc),"no_slot":ns,"quarantined":dropped,"admitted":passed,"author_sha":digest(src),"manual_review_sha":digest(ROOT/a.manual_quarantine),"fit_sha":FIT_SHA}
    if passed:
        data="".join(json.dumps(r,ensure_ascii=False)+"\n" for r in keep).encode("utf-8")
        verified=guard.audit_streams([("fit","fit.jsonl",fitpath.read_bytes()),("holdout","challenge.jsonl",data)])
        if not verified["admitted"]:raise ValueError("guard_rejected")
        with output.open("xb") as f:f.write(data)
        report["challenge_sha256"]=digest(output)
    with rec.open("x",encoding="utf-8",newline="\n") as f:json.dump(report,f,ensure_ascii=False,indent=2)
    print(json.dumps(report,ensure_ascii=True));return 0 if passed else 2
if __name__=="__main__":raise SystemExit(main())
