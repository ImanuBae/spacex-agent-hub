from common import *
import pyarrow.csv as pc
from collections import defaultdict,deque
assert not Path('runs/m3a-video.json').exists()
a=pc.read_csv(verify('video-days.csv'))
ids,vid,t,seconds,end,speed=[a.column(k).to_numpy() for k in a.column_names]
A,B,C=[int(datetime.fromisoformat(s+'T00:00:00+00:00').timestamp()) for s in ('2020-03-01','2020-04-01','2020-06-01')]
cohort=np.array([part(i) for i in range(120000)])[ids]
history=defaultdict(list)
for i in np.flatnonzero((cohort<30)&(t+86400<A)):
    history[int(vid[i])].append((seconds[i],end[i]))
bank={}
for k,values in history.items():
    if len(values)<8:continue
    y,z=np.asarray(values).T
    length=np.quantile(z,.95)
    if 60<=length<=7200:
        bank[k]=[length,np.median(y),np.mean(y),np.mean(z>=.7*length),len(y)]
print('metadata',len(bank),'rows',len(ids),flush=True)
sets=[[],[],[]]
columns=['estimated_length','ref_median','ref_mean','ref_high_reach_share','ref_count','history_n','hist_speed','hist_seconds','hist_ratio','hist_median_ratio','hist_gap_days','hist_ratio_last','hist_speed_last']
last=None
for i in np.lexsort((t,ids)):
    if cohort[i]<30 or vid[i] not in bank:continue
    if ids[i]!=last:
        last=ids[i]; pending=deque();past=deque(maxlen=15)
    while pending and pending[0][0]+86400<=t[i]:past.append(pending.popleft())
    info=bank[vid[i]]
    group=0 if cohort[i]<65 else 1 if cohort[i]<82 else 2
    if [0,A,B][group]<=t[i] and t[i]+86400<[A,B,C][group]:
        features=[len(past),1,0,.75,.75,-1,.75,1]
        if past:
            dates,s,d,ratio=np.asarray(past).T
            features=[len(past),np.median(s),np.median(d),np.mean(ratio),np.median(ratio),(t[i]-dates[-1])/86400,ratio[-1],s[-1]]
        sets[group].append(info+features+[seconds[i],ids[i]])
    pending.append((t[i],speed[i],seconds[i],min(3,seconds[i]/info[0])))
data=[np.asarray(s,dtype='float32') for s in sets]
counts=list(map(len,data))
learners=[len(np.unique(d[:,-1])) for d in data]
assert all(len(d)>600 for d in data) and len(np.unique(np.concatenate([d[:,-1] for d in data])))==sum(learners)
print(counts,learners,flush=True)
train,dev,test=data
models=[]
for leaves,steps in [(7,60),(15,110),(23,150)]:
    m=LGBMRegressor(objective='regression_l1',**config(leaves,steps))
    m.fit(train[:,:-2],train[:,-2])
    pred=m.booster_.predict(dev[:,:-2],num_threads=2)
    models.append((np.abs(pred-dev[:,-2]).mean(),m))
best=min(models,key=lambda x:x[0])[1]
artifact=save(best,'m3a-video',columns)
dump('runs/m3a-video-reference.json',{str(k):v for k,v in bank.items()})
x,y=test[:,:-2],test[:,-2]
pred=best.booster_.predict(x,num_threads=2)
mae=np.abs(y-pred).mean()
bases={name:np.abs(y-b).mean() for name,b in dict(overall_mean=train[:,-2].mean(),overall_median=np.median(train[:,-2]),historical_length=x[:,0],per_video_median=x[:,1],per_video_mean=x[:,2]).items()}
gain={name:100*(1-mae/err) for name,err in bases.items()}
finish('m3a-video',dict(source='MOOCCubeX, first 24 hours of watch segments, no tab visibility and no explicit close receipt. Duration proxy from disjoint early reference viewers.',projection_sha=sha('video_data.py'),notes_sha=sha('video-notes.md'),counts=counts,learners=learners,videos=len(bank),dev=[v for v,m in models],artifact=artifact,local_latency=latency(best.booster_,x),test=dict(mae_seconds=mae,baselines_seconds=bases,reduction_pct=gain,source_mean_threshold=bool(gain['overall_mean']>=20))))
