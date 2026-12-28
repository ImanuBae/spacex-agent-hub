"""Offline research only. Read public files as data, never execute upstream code."""
from concurrent.futures import ThreadPoolExecutor
import csv, hashlib, json, requests, time, zipfile, re, sys, datetime
from pathlib import Path
URL = {
 'transfer.parquet': 'https://huggingface.co/datasets/mgor/EDNet/resolve/2e0fb7f2f0dbcb8cd62a29bb30d9e89ec943a145/kt1/train-00001-of-00011.parquet',
 'ednet.parquet': 'https://huggingface.co/datasets/mgor/EDNet/resolve/2e0fb7f2f0dbcb8cd62a29bb30d9e89ec943a145/kt1/train-00000-of-00011.parquet',
 'contents.zip': 'https://drive.usercontent.google.com/download?id=117aYJAWG3GU48suS66NPaB82HwFj6xWS&export=download',
 'oulad.zip': 'https://archive.ics.uci.edu/static/public/349/open+university+learning+analytics+dataset.zip',
 'vi.parquet': 'https://huggingface.co/datasets/AmazonScience/massive/resolve/ed58ac423a2f4121720918bf5301577edce4ffd3/vi-VN/train/0000.parquet',
 'course-days.csv': 'https://lfs.aminer.cn/misc/moocdata/data/mooccube2/entities/user.json'
}
def fetch(name):
    url=URL[name]
    path=Path('data', name)
    receipt=path.with_suffix('.source.json')
    tmp=path.with_suffix('.part')
    if receipt.exists() and path.exists(): return
    for attempt in range(3):
        h=hashlib.sha256()
        total=0
        def read(stream):
            nonlocal total
            for block in stream:
                total+=len(block)
                h.update(block)
                yield block
        try:
            print('start',name,flush=True)
            with requests.get(url, stream=True, timeout=(20,75)) as r:
                r.raise_for_status()
                if name=='course-days.csv':
                    # Anonymous sequences only. Do not persist the raw profile fields or original identifiers.
                    with tmp.open('w',newline='',encoding='ascii') as f:
                        w=csv.writer(f)
                        w.writerow(['seq','date','course'])
                        for i,line in enumerate(read(r.iter_lines(chunk_size=262144))):
                            d=json.loads(line)
                            co,ts=d['course_order'],d['enroll_time']
                            if len(co)!=len(ts) or len(co)<2: continue
                            seen=set()
                            for date,course in sorted((str(t)[:10],str(c)) for t,c in zip(ts,co)):
                                if not re.fullmatch(r'20\d\d-\d\d-\d\d',date) or not re.fullmatch(r'(C_)?\d+',course):continue
                                if course in seen:continue
                                seen.add(course)
                                w.writerow([i,date,course])
                else:
                    with tmp.open('wb') as f:
                        for chunk in read(r.iter_content(524288)):f.write(chunk)
                    if name.endswith('.zip'):
                        assert zipfile.is_zipfile(tmp)
                    if name.endswith('.parquet'):
                        with tmp.open('rb') as f:assert f.read(4)==b'PAR1'
            with tmp.open('rb') as f: digest=hashlib.file_digest(f,'sha256').hexdigest()
            assert tmp.stat().st_size>10000
            tmp.rename(path)
            info=dict(url=url,utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),local_sha256=digest,bytes=path.stat().st_size,source_digest=h.hexdigest(),hash_basis='lines without separators' if name=='course-days.csv' else 'bytes')
            receipt.write_text(json.dumps(info,indent=2))
            print('done',name,info['bytes'],flush=True)
            return
        except Exception as e:
            print(name,type(e).__name__,str(e).split('?')[0][:90],flush=True)
            time.sleep(3)
    raise ValueError(name)
if __name__=='__main__':
    with ThreadPoolExecutor(4) as pool: list(pool.map(fetch,sys.argv[1:] or URL))
