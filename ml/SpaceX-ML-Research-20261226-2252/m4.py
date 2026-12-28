"""Predict next month registrations. Retrieval does not see any future positives."""
from common import *
import pyarrow as pa, pyarrow.csv as csv, pyarrow.compute as pc
enhanced='--v2' in sys.argv
name='m4-v2' if enhanced else 'm4'
assert not Path('runs',name+'.json').exists()
data=csv.read_csv(verify('course-days.csv'),convert_options=csv.ConvertOptions(column_types={'seq':pa.int32(),'date':pa.date32(),'course':pa.string()}))
u=data['seq'].to_numpy()
day=data['date'].to_numpy().astype('datetime64[D]').astype('int32')
c=pc.dictionary_encode(data.column('course').combine_chunks())
course,ids=c.indices.to_numpy(),c.dictionary.to_pylist()
N=len(ids)
assert 500<N<6000 and np.all(np.diff(u)>=0)
assert np.all((np.diff(u)!=0)|(np.diff(day)>=0))
del data,c
# Make lagged edges only from earlier days. Freeze learned parameters before the audit.
edges=np.zeros((N,N),np.float32)
prev=-1
K=60
cols=['conditional','weighted_conditional','peak','last','n_links','lift','pop_all','pop_60','pop_14','pop_3','trend','age','previous_age','gap','prefix_n','static']
if enhanced:
    cols+=['co_max','co_sum','co_recent','co_last','co_cosine','co_cosine_sum','recent_edges','current_edges','all_recent','frequency_last','next_short','next_long','max_pred','mean_pred','rank','normalized_score']
    co=np.zeros_like(edges)
    short=np.zeros_like(edges)
    long=np.zeros_like(edges)
    old_test=set()
    for m in (10,11):
        d=int(np.datetime64('2020-%02d-01'%m,'D').astype('int32'))
        e=int(np.datetime64('2020-%02d-01'%(m+1),'D').astype('int32'))
        ix=np.flatnonzero((day[1:]>=d)&(day[1:]<e)&(day[:-1]<d)&(u[1:]==u[:-1]))+1
        old_test.update(u[np.random.default_rng(2600+m).choice(ix,min(5000,len(ix)),replace=False)].tolist())
def dataset(m):
    global prev
    cutoff=int(np.datetime64('2020-%02d-01'%m,'D').astype('int32'))
    end=int(np.datetime64('2020-%02d-01'%(m+1),'D').astype('int32'))
    before=day<cutoff
    new=before&(day>=prev)
    for lag in [1,2,3]:
        ix=np.flatnonzero(new[lag:]&(u[lag:]==u[:-lag])&(day[lag:]>day[:-lag]))+lag
        np.add.at(edges,(course[ix-lag],course[ix]),1/lag)
    if enhanced:
        recent=np.zeros_like(edges)
        current=np.zeros_like(edges)
        for lag in range(1,9):
            pair=u[lag:]==u[:-lag]
            ix=np.flatnonzero(new[lag:]&pair)+lag
            a,b=course[ix-lag],course[ix]
            np.add.at(co,(a,b),1)
            np.add.at(co,(b,a),1)
            gap=day[ix]-day[ix-lag]
            for keep,matrix in [((gap>0)&(gap<=30),short),(gap>30,long)]:
                np.add.at(matrix,(a[keep],b[keep]),1)
            ix=np.flatnonzero(before[lag:]&(day[lag:]>=cutoff-60)&pair)+lag
            a,b=course[ix-lag],course[ix]
            np.add.at(recent,(a,b),1)
            np.add.at(recent,(b,a),1)
            select=day[ix]>=cutoff-14
            np.add.at(current,(a[select],b[select]),1)
            np.add.at(current,(b[select],a[select]),1)
    prev=cutoff
    pop,p60,p14,p3=[np.bincount(course[before&(day>=cutoff-period)],minlength=N).astype('float32') for period in (1500,60,14,3)]
    first=np.full(N,cutoff,np.int32)
    last=np.zeros(N,np.int32)
    np.minimum.at(first,course[before],day[before])
    np.maximum.at(last,course[before],day[before])
    prob=edges/(edges.sum(axis=1)[:,None]+20)
    denom=p60/max(p60.sum(),1)
    static_pop=p14/max(p14.sum(),1)
    trend=(p14+5)/(p60+20)
    # Population for ranking conditional on enrolling again. Include cold target items and retrieval misses.
    ix=np.flatnonzero((day[1:]>=cutoff)&(day[1:]<end)&before[:-1]&(u[1:]==u[:-1]))+1
    rng=np.random.default_rng(2600+m)
    starts=np.sort(rng.choice(ix,min(5000,len(ix)),replace=False))
    if enhanced and m>=10:
        pool=ix[~np.isin(u[ix],list(old_test))]
        starts=np.sort(np.random.default_rng(4800+m).choice(pool,12000,replace=False))
        assert old_test.isdisjoint(u[starts].tolist())
    x=np.empty((len(starts),K,len(cols)),np.float32)
    labels=np.zeros((len(starts),K),np.int32)
    positive=np.zeros(len(starts),np.int32)
    for row,i in enumerate(starts):
        j=i-1
        while j>0 and u[j-1]==u[i]:j-=1
        history=course[j:i]
        h=history[-3:][::-1]
        cond=prob[h]
        weighted=cond[0].copy()
        for b in range(1,len(h)):weighted+=cond[b]*(.6**b)
        score=weighted+.12*denom+.08*static_pop
        score[pop==0]=-np.inf
        score[history]=-np.inf
        k=np.argpartition(-score,K-1)[:K]
        assert np.isfinite(score[k]).all() and not np.isin(k,history).any()
        # Prevent ties from leaking the original file order.
        k=k[np.argsort(np.asarray(ids_as_numbers[k]))]
        g=cond[:,k]
        x[row,:,:16]=np.column_stack((g.sum(axis=0),weighted[k],g.max(axis=0),g[0],(g>0).sum(axis=0),weighted[k]/(denom[k]+.0001),pop[k],p60[k],p14[k],p3[k],trend[k],cutoff-first[k],cutoff-last[k],np.full(K,cutoff-day[i-1]),np.full(K,len(history)),score[k]))
        if enhanced:
            hist=history[-8:][::-1]
            ij=hist[:,None],k[None,:]
            z=co[ij]
            norm=z/np.sqrt((pop[hist,None]+10)*(pop[k]+10))
            freq=pop[hist,None]+15
            r=recent[ij]
            days_since=cutoff-day[i-1]
            conditional=(long if days_since>30 else short)[ij]/freq
            x[row,:,16:]=np.column_stack(((z/freq).max(0),(z/freq).sum(0),r.max(0),z[0],norm.max(0),norm.sum(0),(r/(p60[hist,None]+10)).max(0),(current[ij]/(p14[hist,None]+10)).max(0),r.sum(0),np.full(K,pop[hist[0]]),short[ij].sum(0),long[ij].sum(0),conditional.max(0),conditional.mean(0),np.argsort(np.argsort(-score[k])),score[k]/max(1e-9,score[k].max())))
        # Construct labels only after the slate and all features have been locked.
        j=i
        while j<len(u) and u[j]==u[i] and day[j]<end:j+=1
        truth=course[i:j]
        positive[row]=len(truth)
        labels[row]=np.isin(k,truth)
    print('month',m,'available',len(ix),'sample',len(starts),flush=True)
    return x,labels,positive
def combine(months):
    return tuple(np.concatenate(z) for z in zip(*(dataset(m) for m in months)))
ids_as_numbers=np.array([int(i.removeprefix('C_')) for i in ids])
def calc(scores,y,pos):
    relevance=np.take_along_axis(y,np.argsort(-scores,axis=1,kind='stable'),axis=1)
    disc=1/np.log2(np.arange(2,5))
    ndcg=(relevance[:,:3]@disc)/disc.cumsum()[np.minimum(3,pos)-1]
    mrr=np.max(relevance/np.arange(1,K+1),axis=1)
    return dict(ndcg3=ndcg.mean(),mrr=mrr.mean())
def evaluate(data,model):
    x,y,p=data
    scores=model.booster_.predict(x.reshape(-1,len(cols)),num_threads=2).reshape(y.shape)
    return calc(scores,y,p)
def baselines(data):
    x,y,p=data
    return {col:calc(x[:,:,cols.index(col)],y,p) for col in ['static','pop_60','weighted_conditional','last']}
fit=combine(range(2,8))
dev=combine([8,9])
X,Y,_=fit
mask=Y.sum(axis=1)>0
configurations=[]
for l,t in [(7,55),(15,80),(23,110)]:
    model=LGBMRanker(objective='lambdarank',lambdarank_truncation_level=6,**config(l,t))
    model.fit(X[mask].reshape(-1,len(cols)),Y[mask].ravel(),group=np.full(mask.sum(),K,dtype=np.int32))
    configurations.append((evaluate(dev,model),model))
devscore,best=max(configurations,key=lambda pair:sum(pair[0].values()))
art=save(best,name,cols)
devbase=baselines(dev)
print('dev',devscore,devbase,flush=True)
audit=combine([10,11])
times=[]
for slate in audit[0][:550]:
    start=time.perf_counter_ns()
    best.booster_.predict(slate,num_threads=1)
    times.append((time.perf_counter_ns()-start)/1e6)
latency_slate=dict(p95_ms=np.percentile(times[30:],95),p99_ms=np.percentile(times[30:],99),calls=520)
scores=evaluate(audit,best)
ref=baselines(audit)
delta={k:100*(v/max(b[k] for b in ref.values())-1) for k,v in scores.items()}
if not enhanced:assert art['sha256']=='17d9cb18e13342101935dd0f5564dae3ee9d7ffa06b08628fd41789b3dbffeb8'
finish(name,dict(excluded_prior_audit_users=len(old_test) if enhanced else 0,source='MOOCCubeX course registrations, external research, calendar month forecasting, no target query or eligibility labels',num_sequences=int(len(np.unique(u))),catalog_size=N,counts=[len(a[0]) for a in (fit,dev,audit)],fit_queries_with_hit=int(mask.sum()),test_queries_with_hit=int((audit[1].sum(axis=1)>0).sum()),coverage=np.mean(audit[1].sum(axis=1)>0),dev=[s for s,_ in configurations],baselines_dev=devbase,artifact=art,local_scoring_only=latency_slate,test=dict(scores=scores,baselines=ref,gain_pct=delta,source_threshold=bool(min(delta.values())>=8))))
