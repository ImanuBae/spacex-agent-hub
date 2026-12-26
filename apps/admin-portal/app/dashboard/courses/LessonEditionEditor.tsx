"use client";
import {useEffect,useRef,useState} from "react";
import {z} from "zod";
import {authorLessonViewV1Schema,authorLessonBlockV1Schema,lessonBaseRefSchema} from "@spacex/contracts/dist/lesson-blocks.js";
import {classOptions,classTarget} from "@spacex/contracts/dist/lesson-class-options.js";
import {OperationDialog} from "../components/OperationUI";
import {LessonEditionFields} from "./LessonEditionFields";
import {createDraft,preserveConflict,type Draft,type Persisted,type Block,extensionKinds} from "./lessonEditionHelpers";

const id=z.uuid(),state=z.enum(["draft","published","withdrawn"]);
const availability=z.strictObject({simulation:z.boolean(),questions:z.boolean(),flashcards:z.boolean(),practice:z.boolean()});
const optionSchema=z.strictObject({courseId:id,courseCode:z.string(),lessons:z.array(z.strictObject({id:z.string(),title:z.string()})).max(2000),renderers:availability,manualReleaseAuthorized:z.boolean(),classReleaseAuthorized:z.boolean().optional()});
const edition=z.object({courseId:id,lessonKey:z.string(),revision:z.number().int().positive(),state,baseRef:lessonBaseRefSchema,blocks:z.array(authorLessonBlockV1Schema).max(4)});
const release=z.object({id,courseId:id,lessonKey:z.string(),revision:z.number().int().positive(),scope:z.enum(["manual","class"]),classId:id.nullable(),startsAt:z.iso.datetime(),revokedAt:z.iso.datetime().nullable(),endsAt:z.iso.datetime().nullable()});
const readSchema=z.object({courseId:id,lessonKey:z.string(),base:z.object({baseRef:lessonBaseRefSchema,baseSnapshot:authorLessonViewV1Schema}).nullable(),latestRevision:z.number().int().nonnegative(),latestState:state.nullable(),editions:z.array(edition).max(20),releases:z.array(release).max(20)});
type Options=z.infer<typeof optionSchema>;type Read=z.infer<typeof readSchema>;
class AdminError extends Error{constructor(public readonly status:number,message:string){super(message);}}
async function send(action:unknown):Promise<unknown>{
 let response:Response;
 try{response=await fetch("/api/lesson-editions",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(action),cache:"no-store"});}
 catch{throw new AdminError(503,"Không xác minh được kết quả. Hãy tải lại trước khi thực hiện tiếp.");}
 const result=await response.json().catch(()=>null);
 if(response.status===401)window.dispatchEvent(new Event("hub:unauthorized"));
 if(!response.ok)throw new AdminError(response.status,response.status===409?"Phiên bản đã thay đổi.":response.status===403?"Bạn không có quyền.":"Không thể xử lý yêu cầu.");
 return result?.data;
}
export async function lessonAdminCapabilities(){return z.object({codes:z.array(z.string()).max(30)}).parse(await send({action:"capabilities"})).codes;}
function latest(r:Read):Persisted|null{
 if(r.latestRevision===0){if(r.latestState!==null||r.editions.length)throw Error("Trạng thái không hợp lệ.");return null;}
 const row=r.editions.find(e=>e.revision===r.latestRevision);
 if(!row||row.state!==r.latestState||row.blocks.some(b=>!extensionKinds.some(k=>k===b.kind)))throw Error("Phiên bản không hợp lệ.");
 return {revision:row.revision,state:row.state,baseRef:row.baseRef,blocks:row.blocks as Block[]};
}
function validateRead(raw:unknown,courseId:string,courseCode:string,lessonKey:string):Read{
 const r=readSchema.parse(raw);
 if(r.courseId!==courseId||r.lessonKey!==lessonKey||
  r.editions.some(e=>e.courseId!==courseId||e.lessonKey!==lessonKey)||
  r.releases.some(e=>e.courseId!==courseId||e.lessonKey!==lessonKey)||
  r.releases.filter(e=>e.scope==="manual"&&e.revokedAt===null).length>1||
  (r.base&&(r.base.baseSnapshot.courseCode!==courseCode||r.base.baseSnapshot.lessonId!==lessonKey||
   JSON.stringify(r.base.baseRef)!==JSON.stringify(r.base.baseSnapshot.baseRef))))throw Error("Phạm vi bài học không hợp lệ.");
 latest(r);return r;
}
export default function LessonEditionEditor({courseId,courseCode,onClose}:{courseId:string;courseCode:string;onClose:()=>void}){
 const [options,setOptions]=useState<Options>(),[lesson,setLesson]=useState(""),[error,setError]=useState("");
 useEffect(()=>{let active=true;void send({action:"options",courseId}).then(raw=>{const value=optionSchema.parse(raw);if(value.courseId!==courseId||value.courseCode!==courseCode)throw Error("Khóa học không phù hợp.");if(active)setOptions(value);}).catch(()=>{if(active)setError("Không thể tải danh sách bài học.");});return()=>{active=false;};},[courseId,courseCode]);
 return <OperationDialog title="Nội dung bổ sung bài học" drawer onClose={onClose}>
 {!options&&!error&&<p role="status">Đang tải bài học…</p>}
 {error&&<p role="alert" className="ops-error">{error}</p>}
 {options&&<><p className="muted">Khóa học: {courseCode}. Đây là phần bổ sung, không thay thế giáo trình gốc.</p>
 <label className="ops-field">Chọn bài học<select value={lesson} onChange={e=>{if(!lesson||window.confirm("Chuyển bài học? Thay đổi chưa lưu sẽ bị bỏ."))setLesson(e.target.value);}}>
 <option value="">Chọn bài học</option>{options.lessons.map(l=><option key={l.id} value={l.id}>{l.title}</option>)}</select></label>
 {!options.lessons.length&&<p>Chưa có bài học đã xuất bản.</p>}
 {lesson&&<LessonScope key={lesson} options={options} lessonKey={lesson}/>}</>}
 </OperationDialog>;
}
function LessonScope({options,lessonKey}:{options:Options;lessonKey:string}){
 const {courseId,courseCode}=options;const scope={courseId,lessonKey};
 const [snapshot,setSnapshot]=useState<Read>(),[draft,setDraft]=useState<Draft>(),[generation,setGeneration]=useState(0);
 const [error,setError]=useState(""),[message,setMessage]=useState(""),[reason,setReason]=useState(""),[busy,setBusy]=useState(false);
 const pending=useRef(false), mounted=useRef(true);
 useEffect(()=>{mounted.current=true;let active=true;void send({action:"read",courseId,lessonKey}).then(raw=>{const r=validateRead(raw,courseId,courseCode,lessonKey);if(active){setSnapshot(r);setDraft(r.base?createDraft(r.base.baseSnapshot,r.latestRevision,latest(r)):undefined);}}).catch(()=>{if(active)setError("Không thể tải phiên bản bài học.");});return()=>{active=false;mounted.current=false;};},[courseId,courseCode,lessonKey]);
 const read=async()=>validateRead(await send({action:"read",...scope}),courseId,courseCode,lessonKey);
 const hydrate=(r:Read)=>{setSnapshot(r);setDraft(r.base?createDraft(r.base.baseSnapshot,r.latestRevision,latest(r)):undefined);setGeneration(x=>x+1);setReason("");};
 async function reload(){if(pending.current)return;pending.current=true;setBusy(true);setError("");try{const r=await read();if(mounted.current){hydrate(r);setMessage("Đã tải lại phiên bản máy chủ.");}}catch{if(mounted.current)setError("Không thể tải lại phiên bản máy chủ.");}finally{pending.current=false;if(mounted.current)setBusy(false);}}
 async function mutate(action:Record<string,unknown>,success:string,preserve=false){
  if(pending.current)return;pending.current=true;setBusy(true);setError("");setMessage("");
  try{await send({...action,...scope});const r=await read();if(!mounted.current)return;
   if(preserve&&draft){setSnapshot(r);if(r.latestRevision!==draft.expectedRevision||!r.base||JSON.stringify(r.base.baseRef)!==JSON.stringify(draft.expectedBaseRef))setDraft(preserveConflict(draft,{latest:latest(r),latestRevision:r.latestRevision}));setReason("");}
   else hydrate(r);setMessage(success);
  }catch(e){if(!mounted.current)return;setError(e instanceof Error?e.message:"Không thể xử lý yêu cầu.");
   if(draft&&(e instanceof AdminError&&(e.status===409||e.status===503)||!(e instanceof AdminError))){
    // Never replace the editing draft merely because the current server revision changed.
    try{const r=await read();if(mounted.current)setDraft(preserveConflict(draft,{latest:latest(r),latestRevision:r.latestRevision}));}
    catch{if(mounted.current)setDraft(preserveConflict(draft,{latest:null,latestRevision:draft.expectedRevision}));}
   }
  }finally{pending.current=false;if(mounted.current)setBusy(false);}
 }
 const releases=snapshot?.releases??[],manual=releases.find(r=>r.scope==="manual"&&r.revokedAt===null);
 const completeReleaseList=releases.length<20;
 return <div aria-busy={busy}>
 {error&&<p role="alert" className="ops-error">{error}</p>}{message&&<p role="status">{message}</p>}
 {!snapshot&&<button type="button" disabled={busy} onClick={()=>void reload()}>Tải lại</button>}
 {snapshot&&!snapshot.base&&<p role="status">Bài học gốc đã gỡ xuất bản. Không thể lưu hoặc phát hành mới; vẫn có thể thu hồi bản đang phát hành.</p>}
 {snapshot?.base&&draft&&<>
 {JSON.stringify(draft.expectedBaseRef)!==JSON.stringify(snapshot.base.baseRef)&&<><p role="alert">Bài học gốc đã thay đổi. Phải xác nhận tra cứu lại trước khi tạo bản nháp mới.</p><button type="button" disabled={busy||!!draft.conflict} onClick={()=>{if(window.confirm("Dùng bài học gốc hiện hành để tạo bản nháp mới, giữ phần bổ sung?"))setDraft({...draft,expectedBaseRef:snapshot.base!.baseRef});}}>Sử dụng bài học gốc hiện hành</button></>}
 <LessonEditionFields key={generation} base={snapshot.base.baseSnapshot} draft={draft} latest={latest(snapshot)} renderers={options.renderers} busy={busy} manualReleaseAuthorized={options.manualReleaseAuthorized&&completeReleaseList} activeReleaseId={manual?.id??null}
 classes={options.classReleaseAuthorized?{
   options:async page=>classOptions.parse(await send({action:"classOptions",...scope,page})),
   target:async (classId,expectedClassVersion)=>classTarget.parse(await send({action:"classTarget",...scope,classId,expectedClassVersion}))
 }:undefined}
 onChange={setDraft}
 onSave={body=>void mutate({action:"save",body},"Đã lưu bản nháp.")}
 onPublish={body=>void mutate({action:"publish",body},"Đã xuất bản phiên bản; chưa phát hành.")}
 onRelease={body=>{if(body.target.scope==="class")void mutate({action:"release",body},"Đã phát hành cho lớp đã chọn.");else if(window.confirm("Phát hành phiên bản đã xuất bản cho phạm vi thủ công?"))void mutate({action:"release",body},"Đã phát hành thủ công.");}}
 onReloadConflict={()=>void reload()}/>
 </>}
 {snapshot&&<div className="curriculum-row"><h4>Phiên bản và phát hành</h4>
 <p className="muted">Phiên bản mới nhất: {snapshot.latestRevision||"Chưa có"}.</p>
 <ul>{snapshot.editions.map(e=><li key={e.revision}>Phiên bản {e.revision}: {e.state==="draft"?"Bản nháp":e.state==="published"?"Đã xuất bản":"Đã rút lại"}</li>)}</ul>
 {!completeReleaseList&&<p role="status">Đang hiển thị tối đa 20 bản chưa thu hồi. Tạm khóa thay thế thủ công.</p>}
 {manual&&<><p>Phát hành thủ công hiện tại: phiên bản {manual.revision}.</p><label className="ops-field">Lý do thu hồi<input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
 <button type="button" disabled={busy||!reason.trim()||reason.trim().length>500} onClick={()=>{if(window.confirm("Thu hồi phát hành thủ công này?"))void mutate({action:"revoke",releaseId:manual.id,body:{reason:reason.trim()}},"Đã thu hồi phát hành.",true);}}>Thu hồi phát hành thủ công</button></>}
 {releases.filter(r=>r.scope==="class"&&!r.revokedAt).map(item=>
   <ClassRevoke key={item.id} item={item} busy={busy} onRevoke={reason=>void mutate({action:"revoke",releaseId:item.id,body:{reason}},"Đã thu hồi bản phát hành cho lớp.",true)}/>)}
 </div>}
 </div>;
}

function ClassRevoke({item,busy,onRevoke}:{item:z.infer<typeof release>;busy:boolean;onRevoke:(reason:string)=>void}){
 const [why,setWhy]=useState("");
 const label="Lớp …"+item.classId?.slice(-8)+" · bản "+item.revision+" · "+new Date(item.startsAt).toLocaleString("vi-VN");
 return <fieldset disabled={busy}><legend>{label}</legend>
  <label className="ops-field">Lý do thu hồi cho lớp<input value={why} maxLength={500} onChange={e=>setWhy(e.target.value)}/></label>
  <button type="button" disabled={!why.trim()} onClick={()=>{if(window.confirm("Thu hồi đúng bản phát hành này? "+label))onRevoke(why.trim());}}>Thu hồi bản phát hành cho lớp</button>
 </fieldset>;
}
