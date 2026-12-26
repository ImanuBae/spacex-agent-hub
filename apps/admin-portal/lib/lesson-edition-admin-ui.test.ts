import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {LessonEditionFields} from '../app/dashboard/courses/LessonEditionFields';
import { describe,it,expect } from 'vitest';
import { createLessonBase } from '@spacex/contracts/dist/lesson-base.server.js';
import { studentLessons } from '@spacex/contracts/dist/lesson-source.js';
import { addBlock,compose,preview,actionGates,createDraft,preserveConflict,replaceBlock,type Block,type Persisted } from '../app/dashboard/courses/lessonEditionHelpers';
let n=0;const id=()=> '00000000-0000-4000-8000-'+(++n).toString(16).padStart(12,'0');
const base=createLessonBase('DEMO-PYTHON',studentLessons('DEMO-PYTHON')!.lessons[0]!,{source:'legacy'}).baseSnapshot;
const all={simulation:true,questions:true,flashcards:true,practice:true};
function valid():Block[]{return [
 {schemaVersion:1,id:id(),kind:'simulation',published:true,templateVersion:1,description:'Mô phỏng',config:{template:'python-sum-v1',numbers:[1,2]}},
 {schemaVersion:1,id:id(),kind:'questions',published:true,quizId:id(),questions:[{id:id(),prompt:'What?',choices:[{id:id(),text:'A'},{id:id(),text:'B'}],correctChoiceId:'00000000-0000-4000-8000-'+(n-1).toString(16).padStart(12,'0'),explanation:'SECRET-ANSWER',skill:'secret-skill'}]},
 {schemaVersion:1,id:id(),kind:'flashcards',published:true,cards:[{id:id(),front:'A',back:'B'}]},
 {schemaVersion:1,id:id(),kind:'practice',published:true,engine:'monty-python',engineVersion:'1.0',task:'Print',starter:'SECRET-STARTER',publicChecks:[['SECRET-CHECK']]},
]}
function setup(state:'draft'|'published'='draft'){
 const blocks=valid(); const latest:Persisted={revision:2,state,blocks,baseRef:base.baseRef};
 const draft=createDraft(base,2,latest);
 return {draft,base,latest,renderers:all,busy:false,manualReleaseAuthorized:true,activeReleaseId:null,reason:'Publish',revokeReason:''};
}
describe('P4 admin prepare',()=>{
 it('builds six shared kinds and retains base blocks',()=>{const blocks=valid();expect(compose(base,blocks)?.blocks).toHaveLength(base.blocks.length+4);});
 it('base text/video cannot be overridden',()=>expect(compose(base,[base.blocks[0] as Block])).toBeNull());
 it('only four extensions and stable generated unique IDs',()=>{let blocks:readonly Block[]=[];for(const kind of ['practice','simulation','questions','flashcards'] as const)blocks=addBlock(blocks,kind,id);expect(blocks.map(b=>b.kind)).toEqual(['simulation','questions','flashcards','practice']);expect(addBlock(blocks,'simulation',id)).toBe(blocks);expect(new Set(blocks.map(b=>b.id)).size).toBe(4)});
 it('invalid new empty draft is blocked',()=>expect(compose(base,addBlock([],'questions',id))).toBeNull());
 it('replace updates stable block ID only; wrong id ignored',()=>{const blocks=valid(),old=blocks[0]!;expect(replaceBlock(blocks,{...old,published:false})[0]?.id).toBe(old.id);expect(replaceBlock(blocks,{...old,id:id()})).toBe(blocks)});
 it('rejects duplicate kind and nested ID',()=>{const b=valid();expect(compose(base,[b[0]!,{...b[0]!,id:id()}])).toBeNull();const q=b[1];if(!q||q.kind!=='questions')throw Error();expect(compose(base,[{...q,questions:[q.questions[0]!,q.questions[0]!]}])).toBeNull();});
 it('shared projection hides answer, skill, practice fixtures and unpublished questions',()=>{const blocks=valid();const text=JSON.stringify(preview(base,blocks));expect(text).not.toMatch(/correctChoiceId|SECRET-ANSWER|SECRET-STARTER|SECRET-CHECK|secret-skill|publicChecks|starter|published/);const hidden=blocks.map(b=>b.kind==='questions'?{...b,published:false}:b);expect(preview(base,hidden)?.blocks.some(b=>b.kind==='questions')).toBe(false)});
 it('draft save/publish independent of manual release',()=>{const p=setup();expect(actionGates(p)).toMatchObject({save:true,publish:true,release:false})});
 it('dirty latest cannot publish',()=>{const p=setup();p.draft={...p.draft,blocks:p.draft.blocks.map(b=>({...b,published:false}))};expect(actionGates(p).publish).toBe(false)});
 it('renderer unavailable denies publication/release but permits draft',()=>{const p=setup();expect(actionGates({...p,renderers:{...all,questions:false}})).toMatchObject({save:true,publish:false,release:false,preview:false})});
 it('published server record alone and authorized reason permit manual release',()=>{const p=setup('published');expect(actionGates(p)).toMatchObject({publish:false,release:true});expect(actionGates({...p,manualReleaseAuthorized:false}).release).toBe(false);expect(actionGates({...p,reason:' '}).release).toBe(false)});
 it('replacement requires explicit revocation reason',()=>{const p=setup('published');expect(actionGates({...p,activeReleaseId:id()}).release).toBe(false);expect(actionGates({...p,activeReleaseId:id(),revokeReason:'Replace'}).release).toBe(true)});
 it('conflict preserves draft blocks and revision without write',()=>{const p=setup();const draft=preserveConflict(p.draft,{latest:null,latestRevision:3});expect(draft.blocks).toBe(p.draft.blocks);expect(draft.expectedRevision).toBe(2);expect(actionGates({...p,draft})).toMatchObject({save:false,publish:false,release:false})});
 it('base change denies save',()=>{const p=setup();const draft={...p.draft,expectedBaseRef:{...p.draft.expectedBaseRef,contentFingerprint:'a'.repeat(64)}};expect(actionGates({...p,draft}).save).toBe(false)});
 it('stale loaded edition cannot silently rebase onto a different published base',()=>{const p=setup(),latest={...p.latest,baseRef:{...p.base.baseRef,contentFingerprint:'f'.repeat(64)}};const draft=createDraft(p.base,2,latest);expect(draft.expectedBaseRef).toEqual(latest.baseRef);expect(actionGates({...p,draft,latest}).save).toBe(false)});
 it('stale expectedRevision blocks submit before server CAS',()=>{const p=setup();expect(actionGates({...p,draft:{...p.draft,expectedRevision:1}}).save).toBe(false)});
 it('busy denies all mutations',()=>{expect(actionGates({...setup('published'),busy:true})).toMatchObject({save:false,publish:false,release:false})});
});


describe('controlled markup guard',()=>{
 const no=()=>{};
 it('disabled fieldset gates underlying controls during busy state',()=>{
  const p=setup('published');
  const html=renderToStaticMarkup(createElement(LessonEditionFields,{...p,busy:true,onChange:no,onSave:no,onPublish:no,onRelease:no,onReloadConflict:no}));
  expect(html).toMatch(/<fieldset[^>]*disabled=""/);
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Phát hành thủ công/);
 });
 it('conflict retains author draft and disables mutating controls; explicit reload remains',()=>{
  const p=setup(),draft=preserveConflict(p.draft,{latest:null,latestRevision:3});
  const html=renderToStaticMarkup(createElement(LessonEditionFields,{...p,draft,onChange:no,onSave:no,onPublish:no,onRelease:no,onReloadConflict:no}));
  expect(html).toMatch(/<fieldset[^>]*disabled=""/);
  expect(html).toContain('Bản chỉnh sửa của bạn vẫn được giữ nguyên');
  expect(html).toContain('Tải lại bản máy chủ');
 });
});
it("an unresolved class cannot inherit manual permission, replacement uses its own slot",()=>{
 const p=setup("published");
 const selected={classId:id(),version:2,code:"A",name:"Alpha",status:"OPEN" as const,activeReleaseId:id(),activeRevision:1};
 expect(actionGates({...p,classSelection:null}).release).toBe(false);
 expect(actionGates({...p,classSelection:selected}).release).toBe(false);
 const resolved={...p,manualReleaseAuthorized:false,classSelection:selected,activeReleaseId:selected.activeReleaseId};
 expect(actionGates(resolved).release).toBe(false);
 expect(actionGates({...resolved,revokeReason:"replace"}).release).toBe(true);
});
