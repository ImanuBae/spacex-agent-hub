import numpy as np
from lightgbm import Booster
from pathlib import Path
import json,subprocess
from common import *
def result(name):
    return json.loads(Path('runs',name+'.json').read_text(encoding='utf8'))
def test():
    sources=['contents.zip','ednet.parquet','transfer.parquet','oulad.zip','course-days.csv','vi.parquet','video-days.csv']
    for p in sources:verify(p)
    artifacts=[]
    for name,source in [('m1','runs/m1-first.py'),('m1-v2','runs/m1-round2.py'),('m2','ednet.py'),('m3a','ednet.py'),('m3a-video','video.py'),('m3b-policy','policy.py'),('m3b-activity','m3b.py'),('m4','runs/m4-first.py'),('m4-v2','m4.py'),('m2-adaptive','adaptive.py'),('m2-adaptive-v2','adaptive2.py')]:
        r=result(name)
        assert r['release']==False and r['project_target_pass']==False
        assert r['common_sha256']==sha('common.py') and r['protocol_sha256']==sha('protocol.md')
        assert r['code_sha256']==sha(source),source
        if 'artifact' in r:
            m=r['artifact']
            assert sha(m['path'])==m['sha256']
            if 'features' in m:
                obj=Booster(model_file=m['path'])
                assert obj.num_feature()==len(m['features'])
                assert np.isfinite(obj.predict(np.zeros((1,obj.num_feature())),num_threads=1)).all()
            artifacts.append(m['path'])
        for p,k in r.get('artifacts',{}).items():
            assert sha(p)==k['sha256']
            artifacts.append(p)
    print('sources',len(sources),'models',len(artifacts))
    import nlu
    r=result('m1-v2')
    d=nlu.read_set('m1-second.tsv')
    label,pred,slots=nlu.replay('m1-v2',d)
    negative=[5,16,20,32,40,47,54,70,78,88]
    fp=[i for i in negative if pred[i-1]=='handoff']
    errors=[i+1 for i,(_,g,_) in enumerate(d) if pred[i]=='handoff' and g!='handoff']
    assert label['macro_f1']==r['test']['macro_f1'] and slots==r['test']['slot']
    print('handoff',errors,fp)
    import scipy.special
    w=np.asarray(json.loads(Path('runs/m3b-synthetic-weights.json').read_text())['weights'])
    probes=[]
    for delta in [-1,0,1]:
        for h in [8,14,20]:
            x=np.array([1,.8,.75,2/7,4/21,.15,.2,delta==-1,delta==1,h==8,h==14,h==14,.15*(h==14),delta*.3,delta*(h==14)])
            a,b,c,d0=scipy.special.expit(w@x)
            probes.append([delta,h,[.5*(a+b)-.75*d0,a,c*21,d0]])
    proc=subprocess.run(['node','probe.mjs'],input=json.dumps(probes),text=True,capture_output=True,check=True)
    out=dict(verified_sources=sources,artifacts=artifacts,full_negated_cases=len(negative),negated_false_positives=fp,all_handoff_fp_rows=errors,synthetic_node_parity=json.loads(proc.stdout),release=False)
    dump('runs/verification.json',out)
    print(out)
if __name__=='__main__':test()
