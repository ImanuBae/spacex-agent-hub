import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
const api = async (path,token,body,status=200)=>{
  const res=await fetch("http://127.0.0.1:45837/api/v1/chat/"+path,{
    method:body?"POST":"GET",
    headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},
    body:body?JSON.stringify(body):undefined
  });
  assert.equal(res.status,status);
  return (await res.json()).data;
};
const open=()=>api("session",null,{consent:true},201);
const send=(t,text)=>api("messages",t,{clientMessageId:crypto.randomUUID(),text},201);
const [a,b]=await Promise.all([open(),open()]);
await Promise.all([send(a.token,"Lộ trình Data Analyst"),send(b.token,"Tìm khóa Figma")]);
await api("history",a.conversationId,null,401);
async function poll(t,check){
  for(let i=0;i<30;i++){
    const result=await api("history",t);
    if(check(result)) return result;
    await delay(300);
  }
  throw Error("Missing reply");
}
const [x,y]=await Promise.all([a,b].map(s=>poll(s.token,d=>d.messages.length>=2)));
assert.equal(x.id,a.conversationId);
assert.equal(y.id,b.conversationId);
assert.match(x.messages[1].text,/SQL/);
assert.match(y.messages[1].text,/Figma/);
assert.doesNotMatch(JSON.stringify(x),/Figma/);
assert.doesNotMatch(JSON.stringify(y),/Data Analyst/);
const scoped=await api("history?conversationId="+a.conversationId,b.token);
assert.equal(scoped.id,b.conversationId);
await send(a.token,"Khóa thứ hai thì sao?");
const next=await poll(a.token,d=>d.messages.length>=4);
assert.equal(next.messages[3].sources[0].offers[0].packageId,x.messages[1].sources[0].offers[1].packageId);
await send(b.token,"Cho mình gặp nhân viên");
await poll(b.token,d=>d.mode==="HUMAN");
for(const user of [a,b]){
  await api("revoke",user.token,{});
  await api("history",user.token,null,401);
}
console.log("Concurrent sessions, cross-session history, ordinal, handoff and revocation passed");
