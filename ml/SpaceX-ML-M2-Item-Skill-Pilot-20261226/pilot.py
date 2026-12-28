import argparse, hashlib, json, pathlib, re, tempfile, unittest
PILOT = {"schema":"m2-item-skill-pilot-v1","trainingAllowed":False,"source":"checked-in demo quiz only","commit":"23676affc65eca09856e1f8202be24905c87c9f6","source_sha256":"161a79dfed5cadf4607b1a741e096f21a6679760569cdfea500e9346e566abad","route_sha256":"0114187082616003371044d5724d9ff3700acea4154be578baa0637344fc22f5","courseCode":"DEMO-PYTHON","quizId":"python-practice","quizVersion":1,"renderRevision":None,"items":[{"itemId":"first-index","sourceSkill":"python.list.index"},{"itemId":"threshold","sourceSkill":"python.condition"},{"itemId":"csv-number","sourceSkill":"python.csv"}]}
def canonical(v): return json.dumps(v,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode("utf-8")
PIN=hashlib.sha256(canonical(PILOT)).hexdigest()
def strict_pairs(pairs):
    d={}
    for k,v in pairs:
        if k in d: raise ValueError("duplicate field")
        d[k]=v
    return d
def load(p):
    if p.stat().st_size>65536: raise ValueError("file too large")
    return json.loads(p.read_text(encoding="utf-8-sig"),object_pairs_hook=strict_pairs)
def write(p,v):
    with p.open("x",encoding="utf-8") as f: json.dump(v,f,ensure_ascii=False,indent=2); f.write("\n")
def keys(v,expected):
    if type(v) is not dict or set(v)!=set(expected): raise ValueError("invalid shape")
def blank():
    return {"schema":"m2-item-skill-review-v1","manifestPin":PIN,"reviewerId":None,"items":[{"itemId":x["itemId"],"decision":None,"skill":None,"singleSkill":None,"lessonAlignment":None} for x in PILOT["items"]]}
def validate(v):
    keys(v,["schema","manifestPin","reviewerId","items"])
    if v["schema"]!="m2-item-skill-review-v1" or v["manifestPin"]!=PIN: raise ValueError("bad manifest pin")
    if type(v["reviewerId"]) is not str or not re.fullmatch(r"R-[A-Z0-9]{6}",v["reviewerId"]): raise ValueError("reviewer id required")
    if type(v["items"]) is not list: raise ValueError("items list required")
    seen={}
    known={x["itemId"]:x["sourceSkill"] for x in PILOT["items"]}
    for row in v["items"]:
        keys(row,["itemId","decision","skill","singleSkill","lessonAlignment"])
        i=row["itemId"]
        if type(i) is not str or i not in known or i in seen: raise ValueError("unknown or repeated item")
        d=row["decision"]
        if d not in ("confirm","reject","uncertain"): raise ValueError("incomplete decision")
        if d=="confirm":
            if row["skill"]!=known[i] or row["singleSkill"] is not True or row["lessonAlignment"] is not True: raise ValueError("confirm requires known skill and checks")
        else:
            if row["skill"] is not None or row["singleSkill"] is not None or row["lessonAlignment"] is not None: raise ValueError("reject/uncertain leaves checks blank")
        seen[i]=row
    if set(seen)!=set(known): raise ValueError("incomplete coverage")
    return seen
def evaluate(a,b):
    va,vb=validate(a),validate(b)
    if a["reviewerId"]==b["reviewerId"]: raise ValueError("reviewers must be distinct")
    confirm=sum(va[i]["decision"]==vb[i]["decision"]=="confirm" for i in va)
    agree=sum(va[i]["decision"]==vb[i]["decision"] for i in va)
    return {"items":len(va),"bothConfirmed":confirm,"decisionAgreement":agree,"needsAdjudication":len(va)-confirm,"trainingAllowed":False,"humanIndependenceVerified":False,"catalogRuntimeVerified":False,"consentVerified":False}
def fixture(reviewer="R-AAAAAA"):
    a=blank();a["reviewerId"]=reviewer
    for row in a["items"]:
        row.update(decision="confirm",skill=next(x["sourceSkill"] for x in PILOT["items"] if x["itemId"]==row["itemId"]),singleSkill=True,lessonAlignment=True)
    return a
class Tests(unittest.TestCase):
    def test_valid(self): self.assertEqual(evaluate(fixture(),fixture("R-BBBBBB"))["bothConfirmed"],3)
    def test_uncertain(self):
        b=fixture("R-BBBBBB");b["items"][0].update(decision="uncertain",skill=None,singleSkill=None,lessonAlignment=None)
        self.assertEqual(evaluate(fixture(),b)["needsAdjudication"],1)
    def test_blank(self): self.assertRaises(ValueError,validate,blank())
    def test_pin(self):
        a=fixture();a["manifestPin"]="wrong";self.assertRaises(ValueError,validate,a)
    def test_same_reviewer(self): self.assertRaises(ValueError,evaluate,fixture(),fixture())
    def test_missing(self):
        a=fixture();a["items"].pop();self.assertRaises(ValueError,validate,a)
    def test_repeat(self):
        a=fixture();a["items"].append(a["items"][0]);self.assertRaises(ValueError,validate,a)
    def test_wrong_skill(self):
        a=fixture();a["items"][0]["skill"]="fiction.other";self.assertRaises(ValueError,validate,a)
    def test_bool(self):
        a=fixture();a["items"][0]["singleSkill"]=1;self.assertRaises(ValueError,validate,a)
    def test_extra(self):
        a=fixture();a["items"][0]["learner"]="fiction";self.assertRaises(ValueError,validate,a)
    def test_duplicate(self): self.assertRaises(ValueError,json.loads,'{"x":1,"x":2}',object_pairs_hook=strict_pairs)
    def test_no_overwrite(self):
        with tempfile.TemporaryDirectory() as t:
            p=pathlib.Path(t)/"x";write(p,blank());self.assertRaises(FileExistsError,write,p,{})
def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest="command",required=True)
    sub.add_parser("self-test")
    b=sub.add_parser("prepare");b.add_argument("directory",type=pathlib.Path)
    c=sub.add_parser("check");c.add_argument("manifest",type=pathlib.Path);c.add_argument("a",type=pathlib.Path);c.add_argument("b",type=pathlib.Path);c.add_argument("output",type=pathlib.Path)
    a=p.parse_args()
    if a.command=="self-test":
        return 0 if unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Tests)).wasSuccessful() else 1
    try:
        if a.command=="prepare":
            a.directory.mkdir(exist_ok=False)
            write(a.directory/"manifest.json",PILOT);write(a.directory/"review-a.json",blank());write(a.directory/"review-b.json",blank())
            print("prepared 3 blank demo items; manifest pin "+PIN)
        else:
            if hashlib.sha256(canonical(load(a.manifest))).hexdigest()!=PIN: raise ValueError("manifest changed")
            if a.a.samefile(a.b): raise ValueError("review files must be separate")
            write(a.output,evaluate(load(a.a),load(a.b)))
    except (OSError,ValueError,TypeError) as e:
        print("validation failed; input/output rejected");return 1
    return 0
if __name__=="__main__": raise SystemExit(main())
