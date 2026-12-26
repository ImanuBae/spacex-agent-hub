"use client";
import type {ClassOptions,ClassTarget,ReleaseSelector} from "@spacex/contracts/dist/lesson-class-options.js";
import { useEffect, useId, useRef, useState } from 'react';
import { APPROVED_SQL_DATASETS, APPROVED_SQL_DATASET_IDS, APPROVED_PRACTICE_DATASETS_BY_ENGINE, PRACTICE_ENGINES, type AuthorLessonViewV1, type LessonBaseRef } from '@spacex/contracts/dist/lesson-blocks.js';
import { addBlock, extensionKinds, replaceBlock, actionGates, preview, type Block, type Draft, type Availability, type Persisted, type Kind } from './lessonEditionHelpers';
const labels:Record<Kind,string>={simulation:'Mô phỏng',questions:'Câu hỏi',flashcards:'Thẻ ghi nhớ',practice:'Thực hành'};
function Field({label,children}:{label:string;children:React.ReactNode}){return <label className="ops-field">{label}{children}</label>;}
function Text({label,value,set,area=false}:{label:string;value:string;set:(v:string)=>void;area?:boolean}){return <Field label={label}>{area?<textarea value={value} onChange={e=>set(e.target.value)}/>:<input value={value} onChange={e=>set(e.target.value)}/>}</Field>;}
export type AdminEditionProps={
 base:AuthorLessonViewV1; draft:Draft; latest:Persisted|null; renderers:Availability; busy:boolean;
 manualReleaseAuthorized:boolean; activeReleaseId:string|null;
 classes?:{options:(page:number)=>Promise<ClassOptions>; target:(id:string,version:number)=>Promise<ClassTarget>};
 onChange:(draft:Draft)=>void; onSave:(body:{expectedRevision:number;expectedBaseRef:LessonBaseRef;blocks:readonly Block[]})=>void;
 onPublish:(body:{draftRevision:number;expectedRevision:number})=>void;
 onRelease:(body:{revision:number;expectedReleaseId:string|null;target:ReleaseSelector;reason:string;revokeReason?:string})=>void;
 onReloadConflict:()=>void;
};
export function LessonEditionFields(props:AdminEditionProps){
 const {draft,base,latest,renderers,busy,onChange}=props;
 const gid=useId();
 const [reason,setReason]=useState(''),[revokeReason,setRevoke]=useState('');
 const [invalidRows,setInvalidRows]=useState<Record<string,boolean>>({});
 const [showPreview,setPreview]=useState(false);
 const [byClass,setByClass]=useState(false);
 const [list,setList]=useState<ClassOptions>(),[selected,setSelected]=useState("");
 const [current,setCurrent]=useState<ClassTarget>(),[notice,setNotice]=useState("");
 const fence=useRef(0);
 useEffect(()=>()=>{fence.current+=1;},[]);
 useEffect(()=>{
   if(!current)return;
   const timer=window.setTimeout(()=>{setCurrent(undefined);setNotice("Hãy xác minh lại lớp trước khi phát hành.");},60000);
   return ()=>window.clearTimeout(timer);
 },[current]);
 const activeReleaseId=byClass?current?.activeReleaseId??null:props.activeReleaseId;
 const gates=actionGates({...props,activeReleaseId,classSelection:byClass?current??null:undefined,reason,revokeReason});
 function resetTarget(id=""){
   setSelected(id);setCurrent(undefined);setReason("");setRevoke("");setNotice("");
   return ++fence.current;
 }
 async function loadPage(page:number){
   const ticket=resetTarget();setList(undefined);
   if(!props.classes)return;
   setNotice("Đang tải danh sách lớp…");
   try{
     const rows=await props.classes.options(page);
     if(ticket!==fence.current)return;
     if(rows.page!==page)throw Error();
     setList(rows);setNotice(rows.items.length?"":"Trang này không có lớp đủ điều kiện.");
   }catch{if(ticket===fence.current)setNotice("Chưa tải được danh sách lớp. Hãy thử lại.");}
 }
 async function choose(id:string){
   const ticket=resetTarget(id);
   const entry=list?.items.find(item=>item.id===id);
   if(!entry||!props.classes)return;
   setNotice("Đang xác minh lớp và đợt học…");
   try{
     const item=await props.classes.target(id,entry.version);
     if(ticket!==fence.current)return;
     if(item.classId!==entry.id||item.version!==entry.version||item.code!==entry.code||item.name!==entry.name||item.status!==entry.status)throw Error();
     setCurrent(item);setNotice("");
   }catch{if(ticket===fence.current)setNotice("Không thể xác minh lớp. Hãy tải lại danh sách.");}
 }
 function release(){
   if(!latest||!gates.release||invalid||(byClass&&(!current||!props.classes)))return;
   const target:ReleaseSelector=byClass&&current?{scope:"class",classId:current.classId,expectedClassVersion:current.version}:{scope:"manual"};
   if(byClass&&!window.confirm("Phát hành phiên bản "+latest.revision+" cho lớp "+current!.code+" · "+current!.name+"?"))return;
   props.onRelease({revision:latest.revision,expectedReleaseId:activeReleaseId,target,reason:reason.trim(),
     ...(activeReleaseId!==null?{revokeReason:revokeReason.trim()}:{})});
   if(byClass)resetTarget();
 }
 const invalid=draft.blocks.some(b=>invalidRows[b.id]);
 const projected=!invalid&&gates.preview&&showPreview?preview(base,draft.blocks):null;
 const edit=(replacement:Block)=>onChange({...draft,blocks:replaceBlock(draft.blocks,replacement)});
 const clearInvalid=(id:string)=>setInvalidRows(p=>({...p,[id]:false})); const remove=(id:string)=>{clearInvalid(id);onChange({...draft,blocks:draft.blocks.filter(b=>b.id!==id)});};
 const id=()=>crypto.randomUUID();
 return <section aria-labelledby={gid} className="curriculum-fields">
 <h3 id={gid}>Nội dung bổ sung cho bài học</h3>
 <p className="muted">Bài: {base.title}. Nội dung gốc không thể chỉnh sửa tại đây. Phiên bản: {draft.expectedRevision}.</p>
 {draft.conflict&&<div role="alert"><p>Bản nháp đã thay đổi trên máy chủ (phiên bản {draft.conflict.latestRevision}). Bản chỉnh sửa của bạn vẫn được giữ nguyên.</p><button type="button" disabled={busy} onClick={()=>{if(window.confirm('Bỏ bản chỉnh sửa hiện tại và tải lại phiên bản máy chủ?'))props.onReloadConflict();}}>Tải lại bản máy chủ</button></div>}
 <fieldset className="curriculum-fields" disabled={busy||!!draft.conflict}>
 <div className="ops-actions">{extensionKinds.map(kind=><button key={kind} type="button" disabled={draft.blocks.some(b=>b.kind===kind)} onClick={()=>onChange({...draft,blocks:addBlock(draft.blocks,kind,id)})}>Thêm {labels[kind]}</button>)}</div>
 {draft.blocks.map(block=><details className="curriculum-row" key={block.id} open>
 <summary>{labels[block.kind]}</summary>
 {!renderers[block.kind]&&<p role="status">Chưa xác minh trình hiển thị. Không thể xuất bản/phát hành phần này.</p>}
 <label className="curriculum-check"><input type="checkbox" checked={block.published} onChange={e=>edit({...block,published:e.target.checked})}/> Chọn để xuất bản</label>
 {block.kind==='simulation'&&<><Text label="Mô tả" value={block.description} set={description=>edit({...block,description})}/><Field label="Mẫu"><select value={block.config.template} onChange={e=>{clearInvalid(block.id);edit({...block,config:e.target.value==='sql-filter-v1'?{template:'sql-filter-v1',datasetId:'demo-orders-v1',columns:['id']}:{template:'python-sum-v1',numbers:[1,2]}});}}><option value="python-sum-v1">Tổng Python</option><option value="sql-filter-v1">Lọc SQL</option></select></Field>
 {block.config.template==='python-sum-v1'? <JsonValue key={block.id+'-nums'} label="Danh sách số nguyên" value={block.config.numbers} check={v=>Array.isArray(v)&&v.every(x=>typeof x==='number')?v as number[]:undefined} set={numbers=>edit({...block,config:{template:'python-sum-v1',numbers}})} invalid={v=>setInvalidRows(p=>({...p,[block.id]:v}))}/>:<><Field label="Dữ liệu"><select value={block.config.datasetId} onChange={e=>{const datasetId=APPROVED_SQL_DATASET_IDS.find(v=>v===e.target.value);if(datasetId)edit({...block,config:{template:'sql-filter-v1',datasetId,columns:['id']}});}}>{APPROVED_SQL_DATASET_IDS.map(v=><option key={v}>{v}</option>)}</select></Field><Field label="Cột"><select multiple value={block.config.columns} onChange={e=>{if(block.config.template!=='sql-filter-v1')return;const allowed=APPROVED_SQL_DATASETS[block.config.datasetId];const picked=[...e.currentTarget.selectedOptions].map(o=>o.value);const columns=[...allowed].filter(v=>picked.includes(v));edit({...block,config:{...block.config,columns}});}}>{APPROVED_SQL_DATASETS[block.config.datasetId].map(v=><option key={v}>{v}</option>)}</select></Field></>}</>}
 {block.kind==='questions'&&<>{block.questions.map(q=><div className="curriculum-row" key={q.id}><Text label="Câu hỏi" value={q.prompt} set={prompt=>edit({...block,questions:block.questions.map(x=>x.id===q.id?{...x,prompt}:x)})}/>{q.choices.map(c=><div key={c.id}><Text label="Đáp án" value={c.text} set={text=>edit({...block,questions:block.questions.map(x=>x.id===q.id?{...x,choices:x.choices.map(z=>z.id===c.id?{...z,text}:z)}:x)})}/><button type="button" disabled={q.choices.length<=2||q.correctChoiceId===c.id} onClick={()=>edit({...block,questions:block.questions.map(x=>x.id===q.id?{...x,choices:x.choices.filter(z=>z.id!==c.id)}:x)})}>Xóa lựa chọn</button></div>)}<Field label="Đáp án đúng (chỉ quản trị)"><select value={q.correctChoiceId} onChange={e=>edit({...block,questions:block.questions.map(x=>x.id===q.id?{...x,correctChoiceId:e.target.value}:x)})}>{q.choices.map(c=><option key={c.id} value={c.id}>{c.text||'Lựa chọn trống'}</option>)}</select></Field><Text area label="Giải thích (chỉ quản trị)" value={q.explanation??''} set={explanation=>edit({...block,questions:block.questions.map(x=>x.id===q.id?{...x,explanation:explanation||undefined}:x)})}/><button type="button" disabled={q.choices.length>=6} onClick={()=>edit({...block,questions:block.questions.map(x=>x.id===q.id?{...x,choices:[...x.choices,{id:id(),text:''}]}:x)})}>Thêm lựa chọn</button><button type="button" disabled={block.questions.length<=1} onClick={()=>edit({...block,questions:block.questions.filter(x=>x.id!==q.id)})}>Xóa câu hỏi</button></div>)}<button type="button" disabled={block.questions.length>=10} onClick={()=>{const a=id(),b=id();edit({...block,questions:[...block.questions,{id:id(),prompt:'',choices:[{id:a,text:''},{id:b,text:''}],correctChoiceId:a}]});}}>Thêm câu hỏi</button></>}
 {block.kind==='flashcards'&&<>{block.cards.map(card=><div key={card.id}><Text label="Mặt trước" value={card.front} set={front=>edit({...block,cards:block.cards.map(c=>c.id===card.id?{...c,front}:c)})}/><Text label="Mặt sau" value={card.back} set={back=>edit({...block,cards:block.cards.map(c=>c.id===card.id?{...c,back}:c)})}/><button type="button" disabled={block.cards.length<=1} onClick={()=>edit({...block,cards:block.cards.filter(c=>c.id!==card.id)})}>Xóa thẻ</button></div>)}<button type="button" disabled={block.cards.length>=30} onClick={()=>edit({...block,cards:[...block.cards,{id:id(),front:'',back:''}]})}>Thêm thẻ</button></>}
 {block.kind==='practice'&&<><Text area label="Yêu cầu" value={block.task} set={task=>edit({...block,task})}/><Field label="Engine"><select value={block.engine} onChange={e=>{const engine=PRACTICE_ENGINES.find(v=>v===e.target.value);if(engine)edit({...block,engine,engineVersion:'',datasetId:undefined});}}>{PRACTICE_ENGINES.map(v=><option key={v}>{v}</option>)}</select></Field><Text label="Phiên bản engine (đã xác minh)" value={block.engineVersion} set={engineVersion=>edit({...block,engineVersion})}/><Field label="Dữ liệu"><select value={block.datasetId??''} onChange={e=>{const datasetId=APPROVED_PRACTICE_DATASETS_BY_ENGINE[block.engine].find(v=>v===e.target.value);edit({...block,datasetId});}}><option value="">Không chọn</option>{APPROVED_PRACTICE_DATASETS_BY_ENGINE[block.engine].map(v=><option key={v}>{v}</option>)}</select></Field><Text area label="Mã khởi đầu (chỉ quản trị)" value={block.starter} set={starter=>edit({...block,starter})}/><JsonValue key={block.id+'-checks'} label="Kiểm tra công khai (JSON hàng dữ liệu)" value={block.publicChecks} check={v=>Array.isArray(v)&&v.every(r=>Array.isArray(r)&&r.every(x=>x===null||['string','number','boolean'].includes(typeof x)))?v as typeof block.publicChecks:undefined} set={publicChecks=>edit({...block,publicChecks})} invalid={v=>setInvalidRows(p=>({...p,[block.id]:v}))}/></>}
 <button type="button" onClick={()=>remove(block.id)}>Xóa phần</button></details>)}
 <p role="status">{!gates.save||invalid?'Kiểm tra nội dung, phiên bản và trạng thái trước khi lưu.':'Có thể lưu bản nháp.'}</p>
 <div className="ops-actions">
 <button type="button" disabled={!gates.save||invalid} onClick={()=>props.onSave({expectedRevision:draft.expectedRevision,expectedBaseRef:draft.expectedBaseRef,blocks:draft.blocks})}>Lưu bản nháp</button>
 <button type="button" className="primary" disabled={!gates.publish||invalid} onClick={()=>props.onPublish({draftRevision:latest!.revision,expectedRevision:latest!.revision})}>Xuất bản</button>
 </div>
 {props.classes&&<Field label="Phạm vi phát hành"><select value={byClass?"class":"manual"} onChange={e=>{
    const next=e.target.value==="class";setByClass(next);if(next)void loadPage(1);else resetTarget();
 }}><option value="manual">Thủ công</option><option value="class">Theo lớp</option></select></Field>}
 {byClass&&<>
   <Field label="Lớp nhận bài"><select disabled={!list} value={selected} onChange={e=>void choose(e.target.value)}>
     <option value="">Chọn lớp</option>
     {list?.items.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name} · {item.status==="OPEN"?"Đang mở":"Đang học"}</option>)}
   </select></Field>
   <div className="ops-actions">
     {list&&list.page>1&&<button type="button" onClick={()=>void loadPage(list.page-1)}>Trang trước</button>}
     {list?.hasMore&&<button type="button" onClick={()=>void loadPage(list.page+1)}>Trang sau</button>}
     <button type="button" onClick={()=>void loadPage(list?.page??1)}>Tải lại danh sách lớp</button>
   </div>
   {notice&&<p role="status">{notice}</p>}
   {current&&<p role="status">{current.code} · {current.name} · {current.activeRevision?"Bản chưa thu hồi "+current.activeRevision:"Chưa có bản phát hành cho đợt này"}</p>}
 </>}
 <Text label="Lý do phát hành" value={reason} set={setReason}/>{activeReleaseId!==null&&<Text label="Lý do thu hồi bản đang phát hành" value={revokeReason} set={setRevoke}/>}
 <button type="button" disabled={!gates.release||invalid} onClick={release}>{byClass?"Phát hành cho lớp":"Phát hành thủ công"}</button>
 <button type="button" disabled={!gates.preview||invalid} onClick={()=>setPreview(v=>!v)}>Xem trước dữ liệu học viên</button>
 {projected&&<details open><summary>Xem trước dữ liệu, chưa phải màn học thực tế</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(projected,null,2)}</pre></details>}
 </fieldset></section>;
}
function JsonValue<T>({label,value,check,set,invalid}:{label:string;value:T;check:(v:unknown)=>T|undefined;set:(v:T)=>void;invalid:(v:boolean)=>void}){
 const serialized=JSON.stringify(value); const [draft,setDraft]=useState<{base:string;raw:string}|null>(null);
 const raw=draft?.base===serialized?draft.raw:serialized;
 function change(text:string){setDraft({base:serialized,raw:text});try{const next=check(JSON.parse(text));if(next===undefined)throw Error();set(next);invalid(false);setDraft(null);}catch{invalid(true);}}
 return <Text label={label} area value={raw} set={change}/>;
}
