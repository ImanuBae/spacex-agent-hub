"""Project timestamps, playback rate and interval endpoints only. Never store raw identities."""
import requests,json,math,hashlib,os,csv
from pathlib import Path
url='https://lfs.aminer.cn/misc/moocdata/data/mooccube2/relations/user-video.json'
p=Path('data/video-days.csv')
assert not p.exists()
seen=set()
def summarize(segments):
    valid=[]
    for s in segments:
        try:
            start,stop,rate,t=map(float,(s['start_point'],s['end_point'],s['speed'],s['local_start_time']))
            if not (0<=start<stop<14400 and .5<=rate<=3 and 1546300800<=t<1609459200):continue
            valid.append((t,t+(stop-start)/rate,stop,rate))
        except (TypeError,ValueError):continue
    if not valid:return
    valid.sort()
    first=until=valid[0][0]
    total=reach=played=0
    for t,end,z,speed in valid:
        if end>first+86400:break
        seconds=max(0,end-max(t,until))
        total+=seconds;played+=seconds*speed
        reach=max(reach,z)
        until=max(end,until)
    if 1<=total<=7200:return (int(first),round(total,2),round(reach,2),round(played/total,3))
if __name__=='__main__':
    h=hashlib.sha256()
    with requests.get(url,stream=True,timeout=(20,90)) as r,p.with_suffix('.tmp').open('w',newline='') as f:
        r.raise_for_status()
        writer=csv.writer(f)
        writer.writerow(['seq','video','start','seconds','reached','speed'])
        for i,line in enumerate(r.iter_lines(chunk_size=262144)):
            if i==120000:break
            h.update(line)
            d=json.loads(line)
            assert d['user_id'] not in seen
            seen.add(d['user_id'])
            videos={}
            for v in d['seq']:videos.setdefault(v['video_id'],[]).extend(v['segment'])
            for v,s in videos.items():
                outcome=summarize(s)
                if outcome:writer.writerow([i,int(v.removeprefix('V_')),*outcome])
            if i%20000==0:print(i,flush=True)
    assert len(seen)==120000
    p.with_suffix('.tmp').rename(p)
    with p.open('rb') as f:digest=hashlib.file_digest(f,'sha256').hexdigest()
    p.with_suffix('.source.json').write_text(json.dumps(dict(url=url,cohort=len(seen),local_sha256=digest,source_digest=h.hexdigest(),hash_basis='first 120000 lines without separators'),indent=2))
    print('ready',flush=True)
