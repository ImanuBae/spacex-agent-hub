"""Frozen candidate comparison: one fresh independently authored synthetic cohort."""
import hashlib,json,pathlib
import reviewed as bio
import slot_trainer_fixed as direct
ROOT=pathlib.Path(__file__).resolve().parent
PINS={"fit.jsonl":"dba00d56e24a76b6c9f3507ce2d4655ae0c392b268d7db5a2f5dc7ad5e2fd590","reviewed.py":"ec767bf843cb66727954871b1272750b263a83471e4a785bd8709811c041a380","slot_trainer_fixed.py":"41f95a4104078a2d74f21f3dc27a95dd7c5eb0e9c8383a4b4d7523c1cd6bdb6c"}
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def main():
    assert all(sha(ROOT/n)==v for n,v in PINS.items())
    assert not (ROOT/"score-receipt.json").exists(),"challenge already scored"
    admit=json.loads((ROOT/"admission.json").read_text(encoding="utf-8"))
    assert admit["admitted"] and sha(ROOT/"challenge.jsonl")==admit["challenge_sha256"]
    fit=bio.parse_and_validate_jsonl_bytes((ROOT/"fit.jsonl").read_bytes(),157)
    chal=[json.loads(l) for l in (ROOT/"challenge.jsonl").read_text(encoding="utf-8").splitlines()]
    assert len(chal)==admit["rows"] and {r["family_id"] for r in fit}.isdisjoint(r["family_id"] for r in chal)
    fitprep=bio.prepare_rows(fit); assert all(not r["unaligned_spans"] for r in fitprep)
    testprep=bio.prepare_rows(chal)
    scores={}
    for arm in ("baseline","candidate"):
        key=arm+"_feats"
        model=bio.train_averaged_structured_perceptron([(r[key],r["gold_bio"]) for r in fitprep],epochs=6,seed=20261226)
        preds=[bio.decode_bio_to_spans(r["tokens"],bio.viterbi_decode(r[key],*model)) for r in testprep]
        scores[arm]=bio.evaluate_exact_spans(chal,preds)
    # Secondary comparator: original direct span fixed config; inference receives only text and blank labels.
    trainp=[direct.prep_row(r) for r in fit]
    assert sum(len(r["gold_tok"]) for r in trainp)==sum(len(r["spans"]) for r in fit)
    max_len=max(j-i+1 for r in trainp for i,j in r["gold_tok"])
    W,b,v=direct.train_model(trainp,max_len,.10,2.5,2.,20261226)
    unlabelled=[direct.prep_row({**r,"spans":[],"is_no_slot":True}) for r in chal]
    predictions=[direct.decode_row(r,max_len,W,b,v,0.,"dp") for r in unlabelled]
    scores["prior_direct_span"]=bio.evaluate_exact_spans(chal,[[(s["start"],s["end"],s["label"]) for s in p] for p in predictions])
    report={"scope":"Fresh AI-authored synthetic challenge, no human or real target corpus; not release readiness","fit_sha":PINS["fit.jsonl"],"challenge_sha":admit["challenge_sha256"],"geometry":bio.summarize_geometry(testprep),"scores":scores,"primary_gate":bio.assess_diagnostic_improvement(scores["baseline"],scores["candidate"]),"secondary_gate":bio.assess_diagnostic_improvement(scores["prior_direct_span"],scores["candidate"]),"weights_exported":False}
    with (ROOT/"score-receipt.json").open("x",encoding="utf-8",newline="\n") as f:json.dump(report,f,ensure_ascii=False,indent=2)
    print(json.dumps({"geometry":report["geometry"],"micro":{k:v["micro"] for k,v in scores.items()},"no_slot":{k:v["no_slot"] for k,v in scores.items()},"primary_gate":report["primary_gate"],"secondary_gate":report["secondary_gate"]},ensure_ascii=True))
if __name__=="__main__":main()
