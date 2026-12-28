"""Independent synthetic randomized educational policy experiment, no real interventions."""
from common import *
from scipy.special import expit
from scipy.optimize import minimize
assert not Path('runs/m3b-policy.json').exists()
# 9 arms per learner. One observation per simulated person. No labels from the fitted model.
def generate(seed,n):
    r=np.random.default_rng(seed)
    ability=r.beta(3,1.7,n)
    hour=r.choice([8,14,20],size=n,p=[.26,.23,.51])
    preferred=np.where(r.random(n)<.76,hour,r.choice([8,14,20],n))
    fatigue=r.beta(1.2,6,n)
    valid=r.integers(7,43,n)
    past=r.binomial(2,ability[:,None],size=(n,7))
    prior=past.sum(axis=1)/14
    streak=np.cumprod(past[:,::-1]<2,axis=1).sum(axis=1)
    hide=r.binomial(7,fatigue)/7
    later=r.binomial(7,.4*fatigue+.08)/7
    X=np.column_stack([prior,valid,streak,14-past.sum(axis=1),hour,hide,later])
    avg=np.where(streak>=2,np.ceil(past[:,-2:].sum(axis=1)/2),np.ceil(prior*2))
    rule=np.where(((streak>=2)|(prior<.7))&(avg==1),-1,np.where(prior==1,1,0))
    base=(rule+1)*3+2
    arm=r.integers(0,9,n)
    delta=arm//3-1
    h=np.array([8,14,20])[arm%3]
    matched=(h==preferred)
    # Simulate attention, workload and learning capacity separately over seven days.
    budget=np.clip(.35+2.4*ability+.55*matched-.65*fatigue+r.normal(0,.25,n),.05,3)
    busy=r.random((n,7))<(.07+.14*(~matched))[:,None]
    capacity=r.poisson(budget[:,None],(n,7))*(~busy)
    completed=np.minimum(capacity,(2+delta)[:,None]).sum(axis=1)
    hidden=r.binomial(7,np.clip(.02+.28*fatigue+.13*(~matched)+.07*(delta==1)*(prior<.7),0,1))/7
    Y=np.column_stack([completed/(7*(2+delta)),np.minimum(completed/14,1),completed/21,hidden])
    return X,arm,Y,base
def features(X,arms):
    p,valid,streak,behind,h,hide,later=X.T
    d=arms//3-1
    r=np.array([8,14,20])[arms%3]
    same=(r==h).astype(float)
    return np.column_stack([np.ones(len(p)),p,np.minimum(valid/28,1),streak/7,behind/21,hide,later,d==-1,d==1,r==8,r==14,same,hide*same,d*(p-.5),d*same])
X,A,Y,_=generate(22125,120000)
f=features(X,A)
def train(y):
    def loss(w):
        z=f@w
        return np.sum(np.logaddexp(0,z)-y*z)+.5*w@w,f.T@(expit(z)-y)+w
    fit=minimize(loss,np.zeros(15),jac=True,method='L-BFGS-B',options={'maxiter':500,'ftol':1e-12})
    assert fit.success
    return fit.x
W=np.stack([train(y) for y in Y.T])
path=Path('runs/m3b-synthetic-weights.json')
dump(path,dict(dataset='synthetic',seed=22125,schema='m3b-offline-logistic-v1',weights=W.tolist()))
def outcomes(y):
    return np.stack([.5*y[...,0]+.5*y[...,1]-.75*y[...,3],y[...,2]*21,y[...,3]],axis=-1)
def evaluate(seed,n):
    x,a,y,base=generate(seed,n)
    pred=outcomes(np.stack([expit(features(x,np.full(n,i))@W.T) for i in range(9)],axis=1))
    obs=outcomes(y);ix=np.arange(n)
    b=pred[ix,base]
    allowed=(pred[:,:,1]>=b[:,1,None])&(pred[:,:,2]<=b[:,2,None])
    score=np.where(allowed,pred[:,:,0],-np.inf)
    policy=np.argmax(score,axis=1)
    def estimate(choice):
        prop=(a==choice)[:,None]*9
        return prop*obs,pred[ix,choice]+prop*(obs-pred[ix,a])
    result={}
    for metric,left,right in zip(['ips','dr'],estimate(base),estimate(policy)):
        diff=right-left
        err=diff.std(axis=0)*1.96/np.sqrt(n)
        result[metric]={key:dict(baseline=v,selected=u,delta=d,ci95=[d-e,d+e]) for key,v,u,d,e in zip(['reward','distinct_lessons','hide_rate'],left.mean(0),right.mean(0),diff.mean(0),err)}
    result['synthetic_only_pass']=bool(all(z['reward']['ci95'][0]>0 and z['distinct_lessons']['ci95'][0]>=0 and z['hide_rate']['ci95'][1]<=0 for z in result.values()))
    result['matched_choices']=int((a==policy).sum())
    return result
dev=evaluate(22126,30000)
audit=evaluate(22127,100000)
finish('m3b-policy',dict(dataset='synthetic',source='Independent simulated randomized learner episodes only, not OULAD, no real reminders sent',n=[120000,30000,100000],propensity=1/9,baseline='70/90 rule with 2 lessons per day initially, no change for availability prompt, 20:00',artifact=dict(path=str(path),sha256=sha(path)),dev=dev,test=audit,actual_causal_gate=False))
