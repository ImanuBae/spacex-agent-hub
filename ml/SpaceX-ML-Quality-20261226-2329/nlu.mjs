import fs from 'node:fs';
import assert from 'node:assert/strict';
const {compileNluV03Scorer,compileNluV04Scorer} = await import(new URL('file:///'+process.argv[2].replaceAll('\\','/')+'/packages/ml-runtime/dist/nlu-scorer.js'));
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
for (const file of process.argv.slice(3)) {
  const rows=read(file+'.json');
  for (const dir of ['old','models']) {
    const base=dir+'/m1/', score=(dir==='old'?compileNluV03Scorer:compileNluV04Scorer)(read(base+'manifest.json'),read(base+'weights.json'));
    let all=[],labels={},tp=0,p=0,g=0,goals=0,hit=0,handoff=0,times=[],parity=0;
    let crf=file==='dev'&&dir==='models'?read('parity.json'):null;
    for (const [i,row] of rows.entries()) {
      const t=performance.now();
      const result=score(row.text);
      times.push(performance.now()-t);
      assert(result,row.text);
      const same=result.intent===row.intent;
      if(!same&&result.intent==='handoff')handoff++;
      const stat=k=>labels[k]??={n:0,h:0}
      stat(row.intent).n++; stat(result.intent).n++;
      if (same) stat(row.intent).h++;
      const key=s=>s.type+'/'+s.startToken+'/'+s.endToken;
      const correct=result.slots.filter(s=>row.slots.some(x=>key(s)===key(x)));
      tp+=correct.length; g+=row.slots.length;p+=result.slots.length;
      goals+=row.slots.filter(s=>s.type==='GOAL').length;
      hit+=correct.filter(s=>s.type==='GOAL').length;
      if(crf){
        const seq=crf[i].map(()=>'O');
        for (const s of result.slots) for(let j=s.startToken;j<s.endToken;j++) seq[j]=(j===s.startToken?'B':'I')+'-'+s.type;
        parity+=Number(seq.join(' ')===crf[i].join(' '));
      }
      all.push({text:row.text,expected:row.intent,predicted:result.intent,goal:row.slots.map(key),slots:result.slots.map(key),handoffGuard:result.handoffGuard,confidence:result.rawIntentConfidence});
    }
    let metrics={count:rows.length,macroF1:Object.values(labels).reduce((a,x)=>a+2*x.h/x.n,0)/Object.keys(labels).length,slotF1:2*tp/(p+g),tp,g,p,hit,goals,handoff,p95:times.sort((a,b)=>a-b)[Math.floor(.95*times.length)],parity};
    console.log(file,dir,JSON.stringify(metrics));
    fs.writeFileSync(file+'-'+dir+'-result.json',JSON.stringify({metrics,labels,all},null,2));
  }
}
