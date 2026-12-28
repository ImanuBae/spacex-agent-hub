"""Single predeclared M2 source FIT-only mechanism comparison, no target claims."""
import hashlib, json, math, pathlib, random
import m2_base as base
ROOT=pathlib.Path(__file__).resolve().parent
SOURCE_SHA="7aefdfeb3f68614b07b6953bd101d2252b675ba8bc19d159c6664174bf3ec9a3"
SEED=20261226
def rows_for(seqs,ids,mu):
    result=[]
    for uid in sorted(ids):
        state=base.LearnerState(mu)
        # Count intervening response events, not time; tie groups update after prediction.
        last_skill_end={}
        for key,group in seqs[uid]:
            pending=[]
            for q,s,y in group:
                feats=state.extract_dense_features(q,s)
                prior=s in last_skill_end
                gap=min(5.0,math.log1p(state.total_events-last_skill_end[s]))/5.0 if prior else 0.
                extras=(gap,gap*feats[4],gap*feats[5])
                if state.total_events>=2: pending.append((q,s,feats,extras,y))
            result.extend(pending)
            state.update_after_tie_group(key,group)
            for _,s,_ in group: last_skill_end[s]=state.total_events
    return result
def sigmoid(x):return 1/(1+math.exp(-max(-35,min(35,x))))
def train(rows,candidate):
    qids={v:i for i,v in enumerate(sorted({r[0] for r in rows}))}
    skills={v:i for i,v in enumerate(sorted({r[1] for r in rows}))}
    w=[0.]*((23 if candidate else 20)+1); qi=[0.]*len(qids); si=[0.]*len(skills)
    order=list(range(len(rows))); rng=random.Random(SEED)
    for epoch in range(12):
        rng.shuffle(order);lr=.035/(1+.12*epoch)
        for i in order:
            q,s,f,g,y=rows[i]; x=f+g if candidate else f
            iq,isk=qids[q],skills[s]
            z=w[0]+qi[iq]+si[isk]+sum(a*b for a,b in zip(w[1:],x))
            err=sigmoid(z)-y
            w[0]-=lr*err
            for j,v in enumerate(x,1):w[j]-=lr*(err*v+.003*w[j])
            qi[iq]-=lr*(err+.003*qi[iq]);si[isk]-=lr*(err+.003*si[isk])
    return qids,skills,w,qi,si
def predict(rows,m,candidate):
    qids,skills,w,qi,si=m; out=[]
    for q,s,f,g,y in rows:
        x=f+g if candidate else f
        z=w[0]+(qi[qids[q]] if q in qids else 0)+(si[skills[s]] if s in skills else 0)+sum(a*b for a,b in zip(w[1:],x))
        out.append((y,sigmoid(z)))
    return out
def metrics(examples):
    n=len(examples); pos=sum(y for y,p in examples); neg=n-pos; assert pos and neg
    ordered=sorted(examples,key=lambda z:z[1]); rank=0.; i=0
    while i<n:
        j=i+1
        while j<n and ordered[j][1]==ordered[i][1]:j+=1
        rank+=(i+1+j)/2*sum(y for y,p in ordered[i:j]); i=j
    return {"rows":n,"auc":(rank-pos*(pos+1)/2)/(pos*neg),"brier":sum((y-p)**2 for y,p in examples)/n}
def selftest():
    seq={"toy":[(1,[("q","s",1),("q2","x",0)]),(2,[("q2","x",1),("q","s",0)]),(3,[("q3","z",0)]),(4,[("q","s",1)])]}
    rows=rows_for(seq,{"toy"},.5)
    assert len(rows)==4 and rows[0][3][0]==rows[1][3][0]==0
    assert rows[-1][3][0]>0
    rev={"toy":[(k,list(reversed(g))) for k,g in seq["toy"]]}
    assert sorted(rows,key=lambda x:(x[0],x[1],x[4],x[2]))==sorted(rows_for(rev,{"toy"},.5),key=lambda x:(x[0],x[1],x[4],x[2]))
    assert metrics([(0,.1),(1,.9)])["auc"]==1 and metrics([(0,.5),(1,.5)])["auc"]==.5
def main():
    selftest()
    raw=ROOT/"forget_se.csv"; assert hashlib.sha256(raw.read_bytes()).hexdigest()==SOURCE_SHA
    allseq,stats=base.load_and_validate_dataset(raw)
    fit,olddev,oldtest,manifest=base.split_learners_deterministic(list(allseq),base.SPLIT_SEED_STR)
    assert len(fit)==112 and len(olddev)==37 and len(oldtest)==37
    seq={k:allseq[k] for k in fit};del allseq
    ordered=sorted(fit,key=lambda k:hashlib.sha256(f"{SEED}:{k}".encode()).hexdigest())
    foldsets=[set(ordered[i::5]) for i in range(5)]
    assert set.union(*foldsets)==fit and sum(map(len,foldsets))==len(fit)
    pooled=[[],[]]; folds=[]
    for i,valid in enumerate(foldsets):
        tr=fit-valid;assert not tr&valid
        ys=[y for uid in tr for _,g in seq[uid] for _,_,y in g];mu=sum(ys)/len(ys)
        train_rows=rows_for(seq,tr,mu); valid_rows=rows_for(seq,valid,mu)
        predictions=[predict(valid_rows,train(train_rows,c),c) for c in (False,True)]
        assert [x[0] for x in predictions[0]]==[x[0] for x in predictions[1]]
        for a,b in zip(pooled,predictions):a.extend(b)
        folds.append({"fold":i,"learners_train":len(tr),"learners_validation":len(valid),"train_rows":len(train_rows),"baseline":metrics(predictions[0]),"candidate":metrics(predictions[1])})
    a,b=map(metrics,pooled)
    # Gate fixed before scoring: AUC +0.005 and Brier no increase.
    report={"source":"FORGET-SE, source-only original FIT learners", "source_license":"CC BY 4.0; https://github.com/alyssa-sha/FORGET-SE", "source_hash":SOURCE_SHA,"old_dev_test_scored":False,"folds":folds,"baseline":a,"candidate":b,"passes_diagnostic":b["auc"]-a["auc"]>=.005 and b["brier"]<=a["brier"],"limits":"Original FIT only, already exposed dataset, opportunity count not clock time, no production quality or weight export"}
    print(json.dumps(report,sort_keys=True))
if __name__=="__main__":main()
