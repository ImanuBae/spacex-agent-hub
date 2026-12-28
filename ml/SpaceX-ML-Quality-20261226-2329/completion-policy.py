# Replay the ACTUAL constrained service policy with no telemetry for active hour/hide/snooze.
import ast
from train import *
tree=ast.parse((previous/'policy.py').read_text('utf8'))
funcs=[x for x in tree.body if isinstance(x,ast.FunctionDef) and x.name in ('generate','features','outcomes')]
exec(compile(ast.Module(funcs,type_ignores=[]),'policy.py','exec'))
n=100000
x,a,y,base=generate(22038,n)
x[:,1]=7
# Seven noisy completion days, allow an inferred time only after two distinct days and a unique majority.
r=np.random.default_rng(10354)
slots=np.array([8,14,20])
daily=np.where(r.random((n,7))<.5,x[:,4,None],r.choice(slots,(n,7)))
daily=np.where(r.random((n,7))<x[:,0,None],daily,0)
counts=np.stack([(daily==k).sum(axis=1) for k in slots],axis=1)
select=(counts.max(axis=1)>=2)&((counts==counts.max(axis=1)[:,None]).sum(axis=1)==1)
x[:,4:]=0
x[:,4]=np.where(select,slots[counts.argmax(axis=1)],0)
obs=outcomes(y)
ix=np.arange(n)
result={}
for folder in ('old','models'):
    W=np.array(read(folder+'/m3b/weights.json')['weights'])
    pred=outcomes(np.stack([expit(features(x,np.full(n,i))@W.T) for i in range(9)],axis=1))
    rule=pred[ix,base]
    policy=base.copy()
    best=rule[:,0].copy()
    for i in range(3):
        act=base-2+i
        candidate=pred[ix,act]
        take=select&(candidate[:,0]>best)&(candidate[:,1]>=rule[:,1])&(candidate[:,2]<=rule[:,2])
        policy[take]=act[take]
        best[take]=candidate[take,0]
    def est(choice):
        w=9*(a==choice)[:,None]
        return w*obs,pred[ix,choice]+w*(obs-pred[ix,a])
    stats=dict(changes=int((base!=policy).sum()),n=n)
    for metric,b,p in zip(['ips','dr'],est(base),est(policy)):
        d=p-b
        mu=d.mean(axis=0)
        err=1.96*d.std(axis=0)/np.sqrt(n)
        stats[metric]={key:[v,v-e,v+e] for key,v,e in zip(['reward','lessons','hide'],mu,err)}
    result[folder]=stats
print(result)
write('completion-policy.json',result)
