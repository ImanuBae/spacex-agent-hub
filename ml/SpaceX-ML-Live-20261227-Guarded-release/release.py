import json,subprocess as sp,os,time,hashlib,pathlib,sys
from pathlib import Path
root=Path('/opt/space-agent-hub/releases/ml-live-20261227-guarded')
prefix='spacex-hub-'
def run(*args):return sp.check_output(args,text=True)
def inspect(svc):return json.loads(run('docker','inspect',prefix+svc+'-1'))[0]
def command(labels):
    args=['docker','compose','-p','spacex-hub','--project-directory',labels['com.docker.compose.project.working_dir']]
    for name,opt in [('environment_file','--env-file'),('config_files','-f')]:
        for f in labels['com.docker.compose.project.'+name].split(','):args.extend([opt,f])
    return args
def compose(args,svc):
    return json.loads(run(*args,'config','--format','json'))['services'][svc]
def envs(lst):return dict(e.split('=',1) for e in lst)
def verify_config(c,svc,conf,delta={},new={}):
    image=json.loads(run('docker','image','inspect',conf['image']))[0]
    assert c['Image']==image['Id']
    known=envs(image['Config']['Env'])
    known.update(conf['environment'])
    actual=envs(c['Config']['Env'])
    actual.update(delta)
    mismatch=[k for k in set(actual)|set(known) if actual.get(k)!=known.get(k)]
    volumes={m['Destination']:(m['Source'],not m['RW']) for m in c['Mounts']}
    volumes.update(new)
    dest={v['target']:(v['source'],v.get('read_only',False)) for v in conf['volumes']}
    changed=[k for k in set(volumes)|set(dest) if volumes.get(k)!=dest.get(k)]
    print(svc,'env changes outside ML:',mismatch,'mount drift:',changed[:4],'mount count:',len(dest),flush=True)
    assert not mismatch and not changed
    assert c['Config']['Cmd']==conf['command']
ids={'catalog':'f0f28e3fafdff2ec','conversation':'4efa50252c26a02c'}

def out(key,value):
    p=root/key
    p.write_text(json.dumps(value,indent=2))
def load(k):return json.loads((root/k).read_text())
def digest(f):return hashlib.sha256(Path(f).read_bytes()).hexdigest()
def models(svc):return dict(m1="NLU") if svc=="conversation" else dict(m2="KNOWLEDGE_TRACING",m3a="DURATION_ESTIMATOR",m3b="PACE_REMINDER_BANDIT",m4="OFFER_RANKER")
def config(svc):
    c=inspect(svc)
    assert c['Id'].startswith(ids[svc]) and c['State']['Health']['Status']=='healthy'
    args=command(c['Config']['Labels'])
    verify_config(c,svc,compose(args,svc))
    binds={}
    for key in models(svc):
        last=next(s for s in status(svc) if s['modelName']==load('models/'+key+'/manifest.json')['modelName'])
        assert last['configuredMode']=='shadow' and last['artifactLoaded'] and last['artifactSha256']==load('models/'+key+'/manifest.json')['sha256']
    for f,sha in load('previous.json').items():
        if f.startswith('services/'+svc+'/') or f.endswith('/status.js') or (svc=='conversation' and f.endswith('/nlu-scorer.js')) or (svc=='catalog' and f.split('/')[-1] in ['scalar-trees.js','knowledge-tracing.js']):
            target='/app/'+f
            assert run('docker','exec',prefix+svc+'-1','sha256sum',target).split()[0]==sha,f
            binds[target]=(str(root/'code'/f),True)
            if f.startswith('packages/ml-runtime/'):
                actual=target.replace('/packages/ml-runtime/','/node_modules/@spacex/ml-runtime/')
                assert run('docker','exec',prefix+svc+'-1','sha256sum',actual).split()[0]==sha,actual
                binds[actual]=binds[target]
    for key in models(svc):
        assert load('models/'+key+'/manifest.json')['sha256']==digest(root/'models'/key/'weights.json')
        binds['/run/spacex-models/'+key]=(str(root/'models'/key),True)
    delta={ 'ML_MODE_'+v:'on' for v in models(svc).values()}
    if svc=='conversation':delta['WEB_CHAT_PUBLIC_NLU_BETA']='false'
    override='override-'+svc+'.json'
    out(override,{'services':{svc:{'volumes':[src+':'+dst+':ro' for dst,(src,_) in binds.items()],'environment':delta}}})
    new=args+['-f',str(root/override)]
    verify_config(c,svc,compose(new,svc),delta,binds)
    return dict(old=args,new=new,image=c['Image'],mounts=list(binds),id=c['Id'])
def up(args,svc):
    sp.run(args+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','--wait','--wait-timeout','100',svc],check=True,timeout=140)
def status(svc):
    code="""const response=await fetch("http://127.0.0.1:"+process.env.PORT+"/internal/ml/status",{headers:{"x-ml-consent-secret":process.env.ML_CONSENT_SECRET}});if(!response.ok)throw Error(response.status);console.log(JSON.stringify((await response.json()).data.models));"""
    return json.loads(run("docker","exec",prefix+svc+"-1","node","--input-type=module","-e",code))
def verify(svc,plan):
    c=inspect(svc)
    assert c['State']['Health']['Status']=='healthy' and c['Image']==plan['image']
    verify_config(c,svc,compose(plan['new'],svc))
    live=status(svc)
    assert len(live)==len(models(svc))
    for key in models(svc):
        expected=load('models/'+key+'/manifest.json')
        s=next(s for s in live if s['modelName']==expected['modelName'])
        assert s['artifactLoaded'] and s['artifactSha256']==expected['sha256'] and s['artifactVersion']==expected['version'] and s['configuredMode']=='on' and s['effectiveStatus']=='on',s
        if op=='deploy':assert s['errors']==0,s
    for dest in plan['mounts']:
        if dest.startswith('/app/'):
            assert run('docker','exec',prefix+svc+'-1','sha256sum',dest).split()[0]==digest(root/'code'/dest[5:].replace('node_modules/@spacex/ml-runtime/','packages/ml-runtime/'))
    print(svc,c['Id'][:12],[(s['modelName'],s['configuredMode'],s['artifactLoaded'],s['effectiveStatus'],s['modelApplied'],s['errors']) for s in live],flush=True)
    return live
def peers():
    return {n:i for n,i in (line.split() for line in run('docker','ps','--filter','label=com.docker.compose.project=spacex-hub','--format','{{.Names}} {{.ID}}').splitlines()) if n not in (prefix+s+'-1' for s in ids)}
def rollback(targets,plans):
    for svc in reversed(targets):
        try:current=inspect(svc)
        except sp.CalledProcessError:current=None
        if not current or str(root/'override-{}.json'.format(svc)) in current['Config']['Labels']['com.docker.compose.project.config_files'].split(',')[-1]:
            up(plans[svc]['old'],svc)
            assert all(s['artifactLoaded'] and s['configuredMode']=='shadow' for s in status(svc))
            print('Restored',svc)
op=sys.argv[1]
if op=='prepare':
    assert not (root/'deployed.json').exists()
    plans={s:config(s) for s in ids}
    out('plans.json',plans)
    out('bundle-hashes.json',{str(p.relative_to(root)):digest(p) for folder in ['code','models'] for p in (root/folder).rglob('*') if p.is_file()})
    out('peers.json',peers())
    out('before.json',{s:status(s) for s in ids})
elif op=='canary':
    for svc,plan in load('plans.json').items():
        res=sp.run(plan['new']+['run','--rm','--no-deps','--pull','never','-T','--entrypoint','node',svc,'--input-type=module','-',svc],
            input=(root/'canary.mjs').read_text(),text=True,stdout=sp.PIPE,check=True,timeout=90)
        print(res.stdout,flush=True)
        out(svc+'-canary.json',json.loads(res.stdout.strip().splitlines()[-1]))
elif op=='deploy':
    plans=load('plans.json')
    touched=[]
    assert not (root/'deployed.json').exists()
    try:
        for svc,plan in plans.items():
            assert load(svc+'-canary.json')['svc']==svc and load(svc+'-canary.json')['passed']
            assert all(digest(root/name)==sha for name,sha in load('bundle-hashes.json').items())
            assert config(svc)==plan
            touched.append(svc)
            up(plan['new'],svc)
            verify(svc,plan)
        out('deployed.json',{'timeUtc':run('date','-u','-Is').strip(),'containers':{s:inspect(s)['Id'] for s in ids}})
    except BaseException:
        rollback(touched,plans)
        raise
elif op=='verify':
    out('after.json',{s:verify(s,plan) for s,plan in load('plans.json').items()})
    print('Peers unchanged',peers()==load('peers.json'),len(peers()))
elif op=='rollback':rollback(list(ids),load('plans.json'))
else:raise ValueError(op)
