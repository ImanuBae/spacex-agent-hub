import {cookies} from "next/headers";
import {z} from "zod";
import {authorLessonBlockV1Schema,lessonBaseRefSchema,lessonCourseCodeSchema,lessonIdSchema} from "@spacex/contracts/dist/lesson-blocks.js";
import {apiError,authenticatedFetch,checkOrigin} from "./server-session";

const id=z.uuid().toLowerCase(), revision=z.number().int().min(1).max(2147483647);
const reason=z.string().trim().min(1).max(500);
const scope={courseId:id,lessonKey:lessonIdSchema};
export const actionSchema=z.discriminatedUnion("action",[
 z.strictObject({action:z.literal("capabilities")}),
 z.strictObject({action:z.literal("options"),courseId:id}),
 z.strictObject({action:z.literal("read"),...scope}),
 z.strictObject({action:z.literal("save"),...scope,body:z.strictObject({expectedRevision:z.number().int().min(0).max(2147483646),expectedBaseRef:lessonBaseRefSchema,blocks:z.array(authorLessonBlockV1Schema).max(4)})}),
 z.strictObject({action:z.literal("publish"),...scope,body:z.strictObject({draftRevision:revision,expectedRevision:revision.max(2147483646)})}),
 z.strictObject({action:z.literal("release"),...scope,body:z.strictObject({revision,expectedReleaseId:id.nullable(),target:z.strictObject({scope:z.literal("manual")}),reason,revokeReason:reason.optional()})}),
 z.strictObject({action:z.literal("revoke"),...scope,releaseId:id,body:z.strictObject({reason})}),
]);
type Action=z.infer<typeof actionSchema>;
export function catalogAdminRequest(action:Exclude<Action,{action:"capabilities"}>){
 if(action.action==="options")return {path:`/api/v1/courses/${action.courseId}/lesson-edition-options`,method:"GET"};
 const base=`/api/v1/courses/${action.courseId}/lessons/${encodeURIComponent(action.lessonKey)}/editions`;
 switch(action.action){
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
const generic=(status:number,code:string)=>apiError(status,code,"Không thể xử lý yêu cầu nội dung bổ sung.");
export async function adminLessonRequest(request:Request){
 if(process.env.LESSON_ADMIN_ENABLED!=="true")return generic(404,"NOT_FOUND");
 if(!process.env.PORTAL_ORIGIN||!checkOrigin(request))return generic(403,"ORIGIN_DENIED");
 const action=await parse(request).catch(()=>null);if(!action)return generic(400,"INVALID_INPUT");
 try{
  const session=await authenticatedFetch("/api/v1/auth/me");
  if(session.status===401)return generic(401,"UNAUTHORIZED");
  if(!session.ok)return generic(503,"IDENTITY_UNAVAILABLE");
  const user=z.object({id,role:z.literal("center_director"),active:z.literal(true)}).safeParse((await session.json()).data);
  if(!user.success)return generic(403,"FORBIDDEN");
  const codes=z.array(lessonCourseCodeSchema).min(1).max(30).parse(JSON.parse(process.env.LESSON_ADMIN_PILOT_COURSES??"[]"));
  if(action.action==="capabilities")return Response.json({data:{codes}},{headers:{"cache-control":"no-store"}});
  const token=(await cookies()).get("hub_access")?.value;
  const url=process.env.CATALOG_URL;
  if(!token||!url||new URL(url).origin!==url.replace(/\/$/,""))return generic(503,"LESSON_UNAVAILABLE");
  const target=catalogAdminRequest(action);
  const response=await fetch(new URL(target.path,url),{
   method:target.method,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000),
   headers:{authorization:"Bearer "+token,"content-type":"application/json",origin:process.env.PORTAL_ORIGIN},
   ...(target.body!==undefined?{body:JSON.stringify(target.body)}:{})
  });
  if(![200,201,400,401,403,404,409,422,503].includes(response.status))return generic(503,"LESSON_UNAVAILABLE");
  return new Response(await response.text(),{status:response.status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});
 }catch{return generic(503,"LESSON_UNAVAILABLE");}
}
