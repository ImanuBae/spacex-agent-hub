import {cookies} from "next/headers";
import {z} from "zod";
import {authorLessonBlockV1Schema,lessonBaseRefSchema,lessonCourseCodeSchema,lessonIdSchema} from "@spacex/contracts/dist/lesson-blocks.js";
import {classOptions,classPage,classPilotCodes,classTarget,releaseSelector} from "@spacex/contracts/dist/lesson-class-options.js";
import {apiError,authenticatedFetch,checkOrigin} from "./server-session";

const id=z.uuid().toLowerCase(), revision=z.number().int().min(1).max(2147483647);
const reason=z.string().trim().min(1).max(500);
const scope={courseId:id,lessonKey:lessonIdSchema};
export const actionSchema=z.discriminatedUnion("action",[
 z.strictObject({action:z.literal("capabilities")}),
 z.strictObject({action:z.literal("options"),courseId:id}),
 z.strictObject({action:z.literal("classOptions"),...scope,page:classPage}),
 z.strictObject({action:z.literal("classTarget"),...scope,classId:id,expectedClassVersion:revision}),
 z.strictObject({action:z.literal("read"),...scope}),
 z.strictObject({action:z.literal("save"),...scope,body:z.strictObject({expectedRevision:z.number().int().min(0).max(2147483646),expectedBaseRef:lessonBaseRefSchema,blocks:z.array(authorLessonBlockV1Schema).max(4)})}),
 z.strictObject({action:z.literal("publish"),...scope,body:z.strictObject({draftRevision:revision,expectedRevision:revision.max(2147483646)})}),
 z.strictObject({action:z.literal("release"),...scope,body:z.strictObject({revision,expectedReleaseId:id.nullable(),target:releaseSelector,reason,revokeReason:reason.optional()})}),
 z.strictObject({action:z.literal("revoke"),...scope,releaseId:id,body:z.strictObject({reason})}),
]);
type Action=z.infer<typeof actionSchema>;
export function catalogAdminRequest(action:Exclude<Action,{action:"capabilities"}>){
 if(action.action==="options")return {path:`/api/v1/courses/${action.courseId}/lesson-edition-options`,method:"GET"};
 const base=`/api/v1/courses/${action.courseId}/lessons/${encodeURIComponent(action.lessonKey)}/editions`;
 switch(action.action){
 case "classOptions":return {path:base+"/class-options?page="+action.page,method:"GET"};
 case "classTarget":return {path:base+"/class-target?classId="+action.classId+"&expectedClassVersion="+action.expectedClassVersion,method:"GET"};
 case "read":return {path:base+"?limit=20&includeWithdrawn=true",method:"GET"};
 case "save":return {path:base+"/draft",method:"PUT",body:action.body};
 case "publish":return {path:base+"/publish",method:"POST",body:action.body};
 case "release":return {path:base+"/releases",method:"POST",body:action.body};
 case "revoke":return {path:base+"/releases/"+action.releaseId+"/revoke",method:"POST",body:action.body};
 }
}
async function parse(request:Request){
 if(!request.body||new URL(request.url).search||
   request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return null;
 const reader=request.body.getReader(),buffer=new Uint8Array(64*1024);let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;if(size+value.length>buffer.length){await reader.cancel();return null;}buffer.set(value,size);size+=value.length;}
 const result=actionSchema.safeParse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buffer.subarray(0,size))));
 return result.success?result.data:null;
}
const optionsSchema=z.object({courseId:id,courseCode:lessonCourseCodeSchema,
 lessons:z.array(z.object({id:lessonIdSchema,title:z.string()})).max(2000),
 renderers:z.object({simulation:z.boolean(),questions:z.boolean(),flashcards:z.boolean(),practice:z.boolean()}),
 manualReleaseAuthorized:z.boolean(),classReleaseAuthorized:z.boolean().optional()});
const releaseSummary=z.object({id,courseId:id,lessonKey:lessonIdSchema,revision,scope:z.enum(["manual","class"]),
 classId:id.nullable(),startsAt:z.iso.datetime(),endsAt:z.iso.datetime().nullable(),revokedAt:z.iso.datetime().nullable()});
const generic=(status:number,code:string)=>apiError(status,code,"Không thể xử lý yêu cầu nội dung bổ sung.");
export async function adminLessonRequest(request:Request){
 if(process.env.LESSON_ADMIN_ENABLED!=="true")return generic(404,"NOT_FOUND");
 if(!process.env.PORTAL_ORIGIN||!checkOrigin(request))return generic(403,"ORIGIN_DENIED");
 const action=await parse(request).catch(()=>null);if(!action)return generic(400,"INVALID_INPUT");
 try{
  const session=await authenticatedFetch("/api/v1/auth/me");
  if(session.status===401)return generic(401,"UNAUTHORIZED");
  if(!session.ok)return generic(503,"IDENTITY_UNAVAILABLE");
  const user=z.object({id,role:z.literal("center_director"),active:z.literal(true),delegation:z.undefined().optional()}).safeParse((await session.json()).data);
  if(!user.success)return generic(403,"FORBIDDEN");
  const codes=z.array(lessonCourseCodeSchema).min(1).max(30).parse(JSON.parse(process.env.LESSON_ADMIN_PILOT_COURSES??"[]"));
  if(action.action==="capabilities")return Response.json({data:{codes}},{headers:{"cache-control":"no-store"}});
  const token=(await cookies()).get("hub_access")?.value;
  const url=process.env.CATALOG_URL;
  if(!token||!url||new URL(url).origin!==url.replace(/\/$/,""))return generic(503,"LESSON_UNAVAILABLE");
  const allowed=classPilotCodes(process.env.LESSON_ADMIN_CLASS_RELEASE_ENABLED,process.env.LESSON_ADMIN_CLASS_RELEASE_COURSES,codes);
  const headers={authorization:"Bearer "+token,"content-type":"application/json",origin:process.env.PORTAL_ORIGIN};
  const call=(target:ReturnType<typeof catalogAdminRequest>)=>fetch(new URL(target.path,url),{
   method:target.method,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000),headers,
   ...(target.body!==undefined?{body:JSON.stringify(target.body)}:{})
  });
  const failure=(status:number)=>generic([400,401,403,404,409,422,503].includes(status)?status:503,"LESSON_UNAVAILABLE");
  const ok=(data:unknown,status=200)=>Response.json({data},{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});
  const classAction=action.action==="classOptions"||action.action==="classTarget"||
    (action.action==="release"&&action.body.target.scope==="class");
  if(classAction&&!allowed.length)return generic(403,"CLASS_DISABLED");
  if(action.action==="options"||classAction){
    const response=await call(catalogAdminRequest({action:"options",courseId:action.courseId}));
    if(response.status!==200)return failure(response.status);
    const options=optionsSchema.parse((await response.json()).data);
    if(options.courseId!==action.courseId||!codes.includes(options.courseCode))return failure(403);
    options.classReleaseAuthorized=options.classReleaseAuthorized===true&&allowed.includes(options.courseCode);
    if(action.action==="options")return ok(options);
    if(!options.classReleaseAuthorized||!options.lessons.some(lesson=>lesson.id===action.lessonKey))return failure(403);
  }
  const response=await call(catalogAdminRequest(action));
  if(response.status!==(action.action==="release"?201:200))return failure(response.status);
  const {data}=await response.json();
  if(action.action==="classOptions"){
    const list=classOptions.parse(data);
    return list.page===action.page?ok(list):failure(503);
  }
  if(action.action==="classTarget"){
    const current=classTarget.parse(data);
    return current.classId===action.classId&&current.version===action.expectedClassVersion?ok(current):failure(409);
  }
  if(action.action==="release"||action.action==="revoke"){
    const item=releaseSummary.parse(data);
    if(item.courseId!==action.courseId||item.lessonKey!==action.lessonKey)return failure(503);
    if(action.action==="revoke" ? item.id!==action.releaseId || !item.revokedAt :
       item.revision!==action.body.revision || item.scope!==action.body.target.scope || item.revokedAt!==null ||
       item.classId!==(action.body.target.scope==="class"?action.body.target.classId:null))return failure(503);
    return ok(item,response.status);
  }
  if(action.action==="read"&&data?.releases!==undefined)data.releases=z.array(releaseSummary).max(20).parse(data.releases);
  return ok(data);
 }catch{return generic(503,"LESSON_UNAVAILABLE");}
}
