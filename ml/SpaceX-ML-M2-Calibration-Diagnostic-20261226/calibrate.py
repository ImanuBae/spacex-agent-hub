"""Nested learner-disjoint FIT-only Platt diagnostic; no weights or target claim."""
import csv,hashlib,json,math,pathlib,sys
ROOT=pathlib.Path(__file__).resolve().parent
PRIOR=ROOT.parent/"SpaceX-ML-M2-Gap-Diagnostic-20261226"
RAW=PRIOR/"forget_se.csv"
SOURCE_SHA="7aefdfeb3f68614b07b6953bd101d2252b675ba8bc19d159c6664174bf3ec9a3"
BASE_SHA="df84c09b104534b1f65c69169df074e91b7423a53fb60a1009b0b0947dfbdcd1"
MANIFEST="c09a46ee7bfb0e7cacdab67f6751683ec8810cd2b74799e63ee624821044aa12"
assert hashlib.sha256((PRIOR/"m2_base.py").read_bytes()).hexdigest()==BASE_SHA
sys.path.insert(0,str(PRIOR))
import m2_base as base
assert base.CANDIDATE_LR==.35 and base.EWMA_ALPHA_SKILL==.35 and base.EWMA_ALPHA_USER==.25 and base.SPLIT_SEED_INT==202612252217
base.CANDIDATE_L2_GRID=(.5,)
base.CANDIDATE_EPOCH_CHECKPOINTS=(8,)
SEED=20261226
RIDGE=10.
def partitions(ids,k,seed):
    order=sorted(ids,key=lambda u:hashlib.sha256(f"{seed}:{u}".encode()).hexdigest())
    parts=[set(order[i::k]) for i in range(k)]
    assert set.union(*parts)==ids and sum(map(len,parts))==len(ids)
    return parts

def load_fit():
    assert hashlib.sha256(RAW.read_bytes()).hexdigest()==SOURCE_SHA
    # First pass only accesses user IDs, not outcomes. Pinned original manifest
    # proves no membership drift due to all-fractional or malformed learners.
    with RAW.open(encoding="utf-8-sig",newline="") as f:
        ids={r["user_id"].strip() for r in csv.DictReader(f)}
    fit,dev,test,manifest=base.split_learners_deterministic(list(ids),base.SPLIT_SEED_STR)
    assert (len(fit),len(dev),len(test))==(112,37,37)
    assert manifest["manifest_hashes_sha256"]["combined"]==MANIFEST
    path=ROOT/"source-fit-only.csv"
    with RAW.open(encoding="utf-8-sig",newline="") as f,path.open("x",encoding="utf8",newline="") as w:
        reader=csv.DictReader(f); writer=csv.DictWriter(w,fieldnames=reader.fieldnames);writer.writeheader()
        for row in reader:
            if row["user_id"].strip() in fit: writer.writerow(row)
    seq,stats=base.load_and_validate_dataset(path)
    assert set(seq)==fit and not set(seq)&(dev|test)
    return seq,fit

def fit_predict(seq,train,valid):
    assert train and valid and train.isdisjoint(valid)
    ys=[y for u in train for _,g in seq[u] for _,_,y in g];mu=sum(ys)/len(ys)
    # Frozen singleton checkpoint: base computes validation metrics once but cannot choose a different recipe.
    model,trace,items,n=base.fit_and_tune_candidate_online_kt(seq,train,valid,mu)
    assert len(trace)==1 and trace[0]["l2"]==.5 and trace[0]["epochs"]==8
    qs={q:i for i,q in enumerate(model["item_weights"])};ss={s:i for i,s in enumerate(model["skill_weights"])}
    records,_,n2=base.extract_chronological_split_records(seq,valid,mu,qs,ss,True)
    labels, probs=base.predict_candidate_records(records,model["intercept"],list(model["item_weights"].values()),list(model["skill_weights"].values()),[model["dense_weights"][k] for k in model["dense_feature_names"]])
    assert n==n2 and [y for _,y in items]==labels
    return list(zip(labels,probs))

def objective(rows,a,b):
    return sum(math.log1p(math.exp(-abs(a+b*z)))+max(0.,a+b*z)-y*(a+b*z) for y,z in rows)+RIDGE/2*(a*a+(b-1)**2)

def fit_platt(preds):
    rows=[(y,base.safe_logit(p)) for y,p in preds]
    assert {y for y,z in rows}=={0,1}
    a,b=0.,1.
    for _ in range(50):
        ga,gb=RIDGE*a,RIDGE*(b-1); haa,hbb,hab=RIDGE,RIDGE,0.
        for y,z in rows:
            p=base.safe_sigmoid(a+b*z);g=p-y;h=p*(1-p)
            ga+=g;gb+=g*z;haa+=h;hbb+=h*z*z;hab+=h*z
        det=haa*hbb-hab*hab;assert det>0
        da=(hbb*ga-hab*gb)/det;db=(haa*gb-hab*ga)/det
        if max(abs(da),abs(db))<1e-9:break
        old=objective(rows,a,b)
        for j in range(30):
            scale=2.**-j;na,nb=a-scale*da,b-scale*db
            if nb>0 and objective(rows,na,nb)<=old:
                a,b=na,nb;break
        else:raise AssertionError("positive slope optimization failed")
    assert math.isfinite(a) and math.isfinite(b) and b>0
    return a,b

def metrics(pairs,n):
    y,p=map(list,zip(*pairs));m=base.compute_metrics(y,p,n)
    m["log_loss"]=-sum(v*math.log(base.clamp_prob(q))+(1-v)*math.log1p(-base.clamp_prob(q)) for v,q in pairs)/len(pairs)
    return {k:m[k] for k in ("auc","brier","log_loss","support","calibration_bias_mean_pred_minus_rate")}

def main():
    seq,fit=load_fit()
    outer=partitions(fit,5,SEED);pool_a=[];pool_b=[];folds=[]
    for i,v in enumerate(outer):
        tr=fit-v;inner=partitions(tr,3,f"{SEED}:inner:{i}")
        preds=[]
        for iv in inner:
            it=tr-iv
            assert not (it|iv)&v
            preds.extend(fit_predict(seq,it,iv))
        a,b=fit_platt(preds)
        # Only after calibration is frozen, obtain the outer validation predictions.
        raw=fit_predict(seq,tr,v)
        calibrated=[(y,base.safe_sigmoid(a+b*base.safe_logit(p))) for y,p in raw]
        ma,mb=metrics(raw,len(v)),metrics(calibrated,len(v))
        assert abs(ma["auc"]-mb["auc"])<1e-8
        folds.append({"outer":i,"train_learners":len(tr),"heldout_learners":len(v),"inner_oof_rows":len(preds),"baseline":ma,"calibrated":mb})
        pool_a+=raw;pool_b+=calibrated
    ma,mb=metrics(pool_a,len(fit)),metrics(pool_b,len(fit))
    # Predetermined gate: both proper scoring rules improve >=0.001, pooled AUC drop <=0.002,
    # and no outer fold Brier regression >0.003.
    gate=ma["brier"]-mb["brier"]>=.001 and ma["log_loss"]-mb["log_loss"]>=.001 and ma["auc"]-mb["auc"]<=.002 and all(f["calibrated"]["brier"]-f["baseline"]["brier"]<=.003 for f in folds)
    result={"source":"FORGET-SE original FIT only; reused exposed FIT; no prior DEV or TEST outcomes used","attribution":"CC BY 4.0 https://github.com/alyssa-sha/FORGET-SE","source_sha256":SOURCE_SHA,"base_sha256":BASE_SHA,"manifest_sha256":MANIFEST,"baseline_recipe":{"optimizer":"online_adagrad_proximal_l2","l2":.5,"epochs":8,"learning_rate":.35},"calibrator":"positive slope Platt intercept/slope ridge 10 toward (0,1), nested OOF","folds":folds,"baseline":ma,"calibrated":mb,"passes_diagnostic":gate,"old_dev_test_scored":False,"weight_exported":False,"deployment_ready":False}
    with (ROOT/"report.json").open("x",encoding="utf8") as f:json.dump(result,f,indent=2,sort_keys=True)
    print(json.dumps({"baseline":ma,"calibrated":mb,"passes_diagnostic":gate}))
if __name__=="__main__":main()
