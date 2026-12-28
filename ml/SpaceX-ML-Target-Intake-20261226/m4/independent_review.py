import contextlib,copy,io,json,os,pathlib,tempfile
import m4_reviewed as m
tests=[]
def run(name,check):check();tests.append(name)
def cli(args):
 out,err=io.StringIO(),io.StringIO()
 with contextlib.redirect_stdout(out),contextlib.redirect_stderr(err): rc=m.main(args)
 return rc,out.getvalue(),err.getvalue()
def reject(fn):
 try:fn()
 except m.ValidationError:return
 raise AssertionError("expected rejection")
with tempfile.TemporaryDirectory(dir=pathlib.Path(__file__).resolve().parent) as t:
 t=pathlib.Path(t);s,a,b=(t/f for f in ("s.jsonl","a.jsonl","b.jsonl"));out=t/"aggregate.json"
 sl,ra,rb=m._make_synthetic_dataset(6);pin=m.compute_slate_hash(sl)
 def files():
  for p,v in ((s,sl),(a,ra),(b,rb)):m._write_jsonl(p,v)
 files()
 args=["--slate",str(s),"--reviewer-a",str(a),"--reviewer-b",str(b)]
 full=args+["--expected-slate-sha256",pin]
 def no_pin():
  rc,_,_=cli(args);assert rc==2
 run("required_external_pin",no_pin)
 def rewrite():
  cp=copy.deepcopy(sl);cp[0]["query_constraints"]["max_budget_vnd"]+=1
  altered=m.compute_slate_hash(cp);assert altered!=pin
  aa,bb=copy.deepcopy(ra),copy.deepcopy(rb)
  for row in aa+bb:row["slate_sha256"]=altered
  for p,v in ((s,cp),(a,aa),(b,bb)):m._write_jsonl(p,v)
  reject(lambda:m.validate_pilot_files(s,a,b,expected_slate_sha256=pin));files()
 run("coherent_tamper_both_review_hashes_rejected",rewrite)
 def write_once():
  rc,_,_=cli(full+["--output",str(out)]);assert rc==0
  raw=out.read_bytes()
  rc,_,_=cli(full+["--output",str(out)]);assert rc==2 and out.read_bytes()==raw
 run("existing_output_not_overwritten",write_once)
 def input_as_output():
  raw=s.read_bytes();rc,_,_=cli(full+["--output",str(s)]);assert rc==2 and s.read_bytes()==raw
 run("input_not_overwritten",input_as_output)
 def hardlink():
  h=t/"hardlink.jsonl";os.link(a,h)
  reject(lambda:m.validate_pilot_files(s,a,h,expected_slate_sha256=pin))
 run("hardlink_not_independent",hardlink)
 def cap():
  h=t/"too-big.jsonl"
  with h.open("xb") as f:f.truncate(8*1024*1024+1)
  reject(lambda:m._read_jsonl_objects(h,"fixture"))
 run("input_size_cap",cap)
 def privacy_error():
  cp=copy.deepcopy(ra);cp[0]["private_name_DO_NOT_LEAK"]="private_fixture_DO_NOT_LEAK"
  m._write_jsonl(a,cp);rc,o,e=cli(full);assert rc==2 and "DO_NOT_LEAK" not in (o+e);files()
 run("invalid_input_does_not_echo_value_or_key",privacy_error)
 def privacy_summary():
  r=m.validate_pilot_files(s,a,b,expected_slate_sha256=pin);x=json.dumps(r)
  assert all(v not in x for v in (ra[0]["query_id"],ra[0]["candidate_id"],ra[0]["reviewer_id"]))
  assert r["integrity_checks"]["training_allowed"] is False and r["evaluates_model_quality"] is False
  assert r["agreement_summary"]["adjudication_needed_count"]>=r["agreement_summary"]["both_uncertain_pairs"]
 run("aggregate_no_individual_labels_and_uncertain_adjudication",privacy_summary)
 def independence_boundary():
  bb=copy.deepcopy(ra)
  for row in bb:row["reviewer_id"]="rev_copied_03"
  m._write_jsonl(b,bb)
  r=m.validate_pilot_files(s,a,b,expected_slate_sha256=pin)
  assert r["integrity_checks"]["human_independence_not_proven"] is True and r["integrity_checks"]["catalog_evidence_truth_not_proven"] is True
  files()
 run("copying_labels_cannot_be_proven_independent",independence_boundary)
result={"passed":len(tests),"tests":tests,"synthetic_only":True,"training_allowed":False}
p=pathlib.Path(__file__).with_name("independent-review-receipt.json")
with p.open("x",encoding="utf8") as f:json.dump(result,f,indent=2)
print(json.dumps(result))
