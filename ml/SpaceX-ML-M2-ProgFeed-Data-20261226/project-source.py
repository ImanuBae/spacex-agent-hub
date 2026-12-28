"""ProgFeed public-source projection: adults consenting to research only.
No raw CSV, source code, feedback, demographic fields, or absolute timestamps retained.
No product training or learner identification. Do not upload projected rows to Anti.
"""
import csv, hashlib, io, json, pathlib, re, urllib.request
from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal, InvalidOperation
from urllib.parse import urlparse
ROOT=pathlib.Path(__file__).resolve().parent
COMMIT="e020c7c013187dba7b4130991eadc539d115526a"
BASE=f"https://raw.githubusercontent.com/umass-ml4ed/progFeed-dataset-public/{COMMIT}/"
SEED="progfeed-M2-source-v1-20261226"
MAX_RAW=80*1024*1024
def sha(data): return hashlib.sha256(data).hexdigest()
def fetch(name, limit):
    req=urllib.request.Request(BASE+name,headers={"User-Agent":"SpaceX-offline-research/1.0","Accept":"application/octet-stream"})
    with urllib.request.urlopen(req,timeout=60) as r:
        if r.status!=200 or urlparse(r.geturl()).hostname!="raw.githubusercontent.com":
            raise ValueError("unexpected source response")
        n=r.headers.get("Content-Length")
        if n and int(n)>limit: raise ValueError("source too large")
        b=r.read(limit+1)
        if len(b)>limit: raise ValueError("source too large")
        return b
def main():
    prereg={"commit":COMMIT,"seed":SEED,"eligibility":"consented true, age_18_plus true; status passed+full or failed+zero; valid timestamp, lab and ID; drop ambiguous duplicate key; no code/feedback/surveys retained","prediction":"source-domain next graded item correctness by earlier submission events only (ties grouped)","split":"learner-disjoint, hash order 60/20/20; audit sealed; no repeated tuning","license":"CC BY 4.0, research-consented source domain only","repository":"https://github.com/umass-ml4ed/progFeed-dataset-public"}
    (ROOT/"preregistration.json").write_text(json.dumps(prereg,indent=2),encoding="utf-8")
    docs={n:fetch(n,256000) for n in ("README.md","DATA_DICTIONARY.md","LICENSE")}
    if b"consent" not in docs["README.md"].lower() or b"CC BY 4.0" not in docs["README.md"] or b"Attribution 4.0" not in docs["LICENSE"]:
        raise ValueError("source documentation changed")
    raw=fetch("all_submissions_consolidated.csv",MAX_RAW)
    raw_hash=sha(raw); raw_bytes=len(raw)
    csv.field_size_limit(5*1024*1024)
    rows=csv.DictReader(io.TextIOWrapper(io.BytesIO(raw),encoding="utf-8-sig",newline=""))
    required={"student_id","lab","submission_timestamp","consented","age_18_plus","test_name","score","max_score","status"}
    if not rows.fieldnames or not required.issubset(rows.fieldnames) or len(set(rows.fieldnames))!=len(rows.fieldnames):
        raise ValueError("source schema mismatch")
    stat=Counter(); groups=defaultdict(set)
    for row in rows:
        stat["raw_rows"]+=1
        if None in row or not all(isinstance(row.get(k),str) for k in required):
            stat["malformed"]+=1;continue
        if row["consented"].strip().lower() not in ("true","1") or row["age_18_plus"].strip().lower() not in ("true","1"):
            stat["non_adult_or_consent_unverified"]+=1;continue
        sid=row["student_id"].strip()
        lab=row["lab"].strip().lower().replace("_","-")
        test=row["test_name"].strip()
        if not re.fullmatch(r"student_\d{4}",sid) or not re.fullmatch(r"(?:lab|pre-?lab)\d{2}",lab) or not test or len(test)>256:
            stat["unknown_key"]+=1;continue
        try:
            stamp=datetime.strptime(row["submission_timestamp"].strip(),"%Y-%m-%d-%H-%M-%S")
            score=Decimal(row["score"]); maximum=Decimal(row["max_score"])
            if not score.is_finite() or not maximum.is_finite() or maximum<=0: raise ValueError()
        except (ValueError,InvalidOperation):
            stat["invalid_time_or_score"]+=1;continue
        status=row["status"].strip().lower()
        if status=="passed" and score==maximum: y=1
        elif status=="failed" and score==0: y=0
        else: stat["fractional_or_conflicting_status"]+=1;continue
        learner=sha(("learner:progfeed:"+sid).encode())[:32]
        item=sha(("task:progfeed:"+lab+"\0"+test).encode())[:32]
        key=(learner,stamp,lab,item)
        if groups[key]: stat["duplicate_records"]+=1
        groups[key].add(y)
    del raw,rows
    events=defaultdict(list)
    for (u,ts,lab,item), ys in groups.items():
        if len(ys)!=1: stat["conflicting_keys"]+=1;continue
        events[u].append((ts,lab,item,next(iter(ys))))
    ids=sorted(events,key=lambda x:sha((SEED+":"+x).encode()))
    n=len(ids)
    if n<100: raise ValueError("too few eligible adult learners")
    cuts=(int(.60*n),int(.80*n))
    split_ids={"fit":ids[:cuts[0]],"dev":ids[cuts[0]:cuts[1]],"test":ids[cuts[1]:]}
    assert sum(map(len,split_ids.values()))==len(set(ids))
    (ROOT/"sealed-audit").mkdir()
    receipt={**prereg,"source_csv_sha256":raw_hash,"source_csv_bytes":raw_bytes,"doc_sha256":{k:sha(v) for k,v in docs.items()},"filters":dict(stat),"splits":{}}
    stats=[]
    for role, users in split_ids.items():
        target=(ROOT/"sealed-audit"/"test.csv") if role=="test" else ROOT/(role+".csv")
        ct=Counter(); items=set(); seen_count=0
        with target.open("x",newline="",encoding="utf-8") as out:
            w=csv.writer(out);w.writerow(["learner_id","item_id","lab_id","event_index","correct"])
            for u in sorted(users):
                ordered=sorted(events[u])
                tmap={ts:i for i,ts in enumerate(sorted({e[0] for e in ordered}))}
                for ts,lab,item,y in ordered:
                    w.writerow([u,item,lab,tmap[ts],y]);ct["rows"]+=1;items.add(item)
                    if tmap[ts]>0: seen_count+=1
                    # Only FIT/DEV label coverage recorded; held-out outcomes remain sealed.
                    if role!="test" and tmap[ts]>0: ct[f"class_{y}"]+=1
        receipt["splits"][role]={"learners":len(users),"rows":ct["rows"],"items":len(items),"eligible_after_first_event":seen_count,"sha256":sha(target.read_bytes())}
        if role!="test": receipt["splits"][role]["class_coverage"]={str(y):ct[f"class_{y}"] for y in (0,1)}
    receipt["admitted"]=all(v["learners"]>=20 and v["eligible_after_first_event"]>=200 for v in receipt["splits"].values()) and all(min(receipt["splits"][role]["class_coverage"].values())>0 for role in ("fit","dev"))
    (ROOT/"source-receipt.json").write_text(json.dumps(receipt,indent=2),encoding="utf-8")
    print(json.dumps(receipt,indent=2))
    if not receipt["admitted"]: raise ValueError("admission failed: insufficient data")
if __name__=="__main__": main()