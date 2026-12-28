import sys,pathlib,json,hashlib,copy
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[2] / "SpaceX-ML-Target-Intake-20261226" / "m4"))
import m4_reviewed as v
p=pathlib.Path(__file__).parent/"browser-fixture";p.mkdir(exist_ok=False)
s,_,_=v._make_synthetic_dataset(num_queries=2)
def pack(name,rows,meta_modify=None):
    pin=v.compute_slate_hash(rows)
    cat=rows[0]["catalog_version"]
    meta={"schema_version":"m4_review_metadata_v1","catalog_version":cat,"slate_sha256":pin,"queries":[{"query_id":q["query_id"],"sanitized_task_description":"Fictional request: introductory software exercise."} for q in rows],"courses":[{"candidate_id":c["candidate_id"],"title":"Fictional course","summary":"Fictional lab covering basic software exercises."} for q in rows for c in q["candidates"]]}
    if meta_modify:meta_modify(meta)
    slate_path=p/(name+".jsonl");meta_path=p/(name+".json")
    slate_path.write_text("\n".join(json.dumps(q,ensure_ascii=False) for q in rows)+"\n",encoding="utf-8",newline="\n")
    meta_path.write_text(json.dumps(meta,ensure_ascii=False),encoding="utf-8",newline="\n")
    return {"slate":str(slate_path),"meta":str(meta_path),"canonical":pin,"rawSlate":hashlib.sha256(slate_path.read_bytes()).hexdigest(),"rawMeta":hashlib.sha256(meta_path.read_bytes()).hexdigest()}
fixtures={"good":pack("good",s)}
d=copy.deepcopy(s);d[0]["candidates"][0]["eligibility"]["eligible"]=False;fixtures["badEligibility"]=pack("bad-elig",d)
d=copy.deepcopy(s);d[0]["candidates"][1]["candidate_id"]=d[0]["candidates"][0]["candidate_id"];fixtures["dup"]=pack("duplicate",d)
fixtures["badMeta"]=pack("bad-meta",s,lambda m:m["courses"][0].update(candidate_id="unknown_01"))
fixtures["pii"]=pack("pii",s,lambda m:m["queries"][0].update(sanitized_task_description="fiction@example.test"))
fixtures["injection"]=pack("injection",s,lambda m:m["courses"][0].update(summary="<img src=x onerror=alert(1)>"))
fixtures["unknownKey"]=pack("unknown-key",s,lambda m:m["courses"][0].update(model_score=1))
fixtures["expected"]={"eligible":sum(c["eligibility"]["eligible"] for q in s for c in q["candidates"]),"ineligible":sum(not c["eligibility"]["eligible"] for q in s for c in q["candidates"])}
(p/"fixtures.json").write_text(json.dumps(fixtures),encoding="utf-8")
print(fixtures["expected"])
