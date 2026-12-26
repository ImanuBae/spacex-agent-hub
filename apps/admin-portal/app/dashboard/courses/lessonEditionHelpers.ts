import type {ClassTarget} from "@spacex/contracts/dist/lesson-class-options.js";
import { authorLessonViewV1Schema, compareLessonBlockKind, toStudentLessonView, type AuthorLessonBlockV1, type AuthorLessonViewV1, type LessonBaseRef } from '@spacex/contracts/dist/lesson-blocks.js';
export const extensionKinds = ['simulation','questions','flashcards','practice'] as const;
export type Kind = typeof extensionKinds[number];
export type Block = Extract<AuthorLessonBlockV1,{kind:Kind}>;
export type Availability = Readonly<Record<Kind, boolean>>;
export type Persisted = {revision:number; state:'draft'|'published'|'withdrawn'; blocks:readonly Block[]; baseRef:LessonBaseRef};
export type Conflict = {latest:Persisted|null; latestRevision:number};
export type Draft = {blocks:readonly Block[]; expectedRevision:number; expectedBaseRef:LessonBaseRef; conflict?:Conflict};
export function addBlock(blocks:readonly Block[],kind:Kind,id:()=>string):readonly Block[] {
 if(blocks.some(b=>b.kind===kind)) return blocks;
 const common={schemaVersion:1 as const,id:id(),published:false};
 let block:Block;
 switch(kind){
 case 'simulation': block={...common,kind,templateVersion:1,description:'',config:{template:'python-sum-v1',numbers:[1,2]}};break;
 case 'questions': {const one=id(),two=id();block={...common,kind,quizId:id(),questions:[{id:id(),prompt:'',choices:[{id:one,text:''},{id:two,text:''}],correctChoiceId:one}]};break;}
 case 'flashcards':block={...common,kind,cards:[{id:id(),front:'',back:''}]};break;
 case 'practice':block={...common,kind,task:'',engine:'monty-python',engineVersion:'',starter:'',publicChecks:[]};break;
 }
 return [...blocks,block].sort((a,b)=>compareLessonBlockKind(a.kind,b.kind));
}
export function replaceBlock(blocks:readonly Block[], replacement:Block): readonly Block[] {
 const old=blocks.find(b=>b.id===replacement.id);
 if(!old || old.kind!==replacement.kind) return blocks;
 return blocks.map(b=>b.id===replacement.id?replacement:b);
}
export function createDraft(base:AuthorLessonViewV1,latestRevision:number,latest?:Persisted|null):Draft{
 return {blocks:latest?.blocks??[],expectedRevision:latestRevision,expectedBaseRef:latest?.baseRef??base.baseRef};
}
export function preserveConflict(draft:Draft,conflict:Conflict):Draft{return {...draft,conflict};}
export function compose(base:AuthorLessonViewV1,blocks:readonly Block[]){
 if(base.releaseId!==undefined||base.revision!==undefined||base.blocks.some(b=>!b.published||!(b.kind==='text'||b.kind==='video')) || blocks.some(b=>!extensionKinds.includes(b.kind)))return null;
 const parsed=authorLessonViewV1Schema.safeParse({...base,blocks:[...base.blocks,...blocks]});
 return parsed.success?parsed.data:null;
}
export function preview(base:AuthorLessonViewV1,blocks:readonly Block[]){
 const author=compose(base,blocks);return author?toStudentLessonView(author):null;
}
function stable(value:unknown):string{
 if(value===null||typeof value!=='object')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
 return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';
}
export function actionGates(input:{draft:Draft;base:AuthorLessonViewV1;latest:Persisted|null;renderers:Availability;busy:boolean;manualReleaseAuthorized:boolean;classSelection?:ClassTarget|null;activeReleaseId:string|null;reason:string;revokeReason:string}){
 const {draft,base,latest,renderers,busy}=input;
 const valid=compose(base,draft.blocks)!==null;
 const available=draft.blocks.filter(b=>b.published).every(b=>renderers[b.kind]===true);
 const published=draft.blocks.some(b=>b.published);
 const same=!!latest&&latest.revision===draft.expectedRevision&&stable(latest.blocks)===stable(draft.blocks)&&stable(latest.baseRef)===stable(base.baseRef);
 const fresh=stable(draft.expectedBaseRef)===stable(base.baseRef);
 const expectedCurrent=(latest?.revision??0)===draft.expectedRevision; const open=!busy&&!draft.conflict&&valid&&fresh&&expectedCurrent;
 // Undefined means manual. A pending or failed class selection must never inherit manual access.
 const target=input.classSelection;
 const allowed=target===undefined?input.manualReleaseAuthorized===true:!!target&&target.activeReleaseId===input.activeReleaseId;
 const reason=input.reason.trim(), revoke=input.revokeReason.trim();
 return {save:open,publish:open&&same&&latest?.state==='draft'&&available&&published,release:open&&same&&latest?.state==='published'&&available&&published&&draft.blocks.every(b=>b.published)&&allowed&&reason.length>0&&reason.length<=500&&(input.activeReleaseId===null|| (revoke.length>0&&revoke.length<=500)),preview:valid&&available};
}
