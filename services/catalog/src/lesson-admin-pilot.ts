import {z} from "zod";
import type {PoolClient} from "pg";
import {CurriculumInput,hasManagedLearning,isOpenCourse} from "@spacex/contracts";
import {isLegacyCourseCode,isAllowedLegacyLessonSlug,lessonCourseCodeSchema,isValidUuid,type AuthorLessonBlockV1} from "@spacex/contracts/dist/lesson-blocks.js";
import {studentLessons,publishedLessons} from "@spacex/contracts/dist/lesson-source.js";
import {listedOffer,sellableOffer} from "./public-offers.js";

const extension=["simulation","questions","flashcards","practice"] as const;
export type AdminPilot={codes:readonly string[];manualCodes:readonly string[];renderers:Readonly<Record<typeof extension[number],boolean>>};
export function parseAdminPilot(env:Record<string,string|undefined>):AdminPilot|null{
 if(env.LESSON_ADMIN_ENABLED!=="true")return null;
 try{
  const codes=z.array(lessonCourseCodeSchema).min(1).max(30).parse(JSON.parse(env.LESSON_ADMIN_PILOT_COURSES??"[]"));
  const manualCodes=z.array(lessonCourseCodeSchema).max(30).parse(JSON.parse(env.LESSON_ADMIN_MANUAL_RELEASE_COURSES??"[]"));
  const kinds=z.array(z.enum(extension)).max(4).parse(JSON.parse(env.LESSON_ADMIN_AVAILABLE_RENDERERS??"[]"));
  if(new Set(codes).size!==codes.length||new Set(manualCodes).size!==manualCodes.length||new Set(kinds).size!==kinds.length||
   codes.some(code=>!isLegacyCourseCode(code)&&!hasManagedLearning(code))||manualCodes.some(code=>!codes.includes(code)))return null;
  return {codes,manualCodes,renderers:{simulation:kinds.includes("simulation"),questions:kinds.includes("questions"),flashcards:kinds.includes("flashcards"),practice:kinds.includes("practice")}};
 }catch{return null;}
}
export function canPublishBlocks(pilot:AdminPilot,blocks:readonly AuthorLessonBlockV1[]){
 return blocks.length>0&&blocks.every(b=>b.published&&extension.some(k=>k===b.kind&&pilot.renderers[k]===true));
}
export async function manualReleaseAllowed(client:Pick<PoolClient,"query">,pilot:AdminPilot,courseId:string,courseCode:string){
 if(!pilot.manualCodes.includes(courseCode))return false;
 const result=await client.query(`SELECT p.id FROM courses c JOIN course_packages p ON p.course_id=c.id WHERE c.id=$1 AND c.code=$2 AND ${listedOffer} AND (${sellableOffer} OR $3::boolean) ORDER BY p.id LIMIT 1 FOR SHARE OF p`,[courseId,courseCode,isOpenCourse(courseCode)]);
 return result.rows.length===1;
}
export async function pilotLessonOptions(client:Pick<PoolClient,"query">,pilot:AdminPilot,courseId:string){
 const result=await client.query<{code:string}>( "SELECT code FROM courses WHERE id=$1",[courseId]);
 const code=result.rows.length===1?result.rows[0].code:"";
 if(!pilot.codes.includes(code))return null;
 const legacy=studentLessons(code)?.lessons??[];
 let managed:ReturnType<typeof publishedLessons>=[];
 if(hasManagedLearning(code)){
  const rows=await client.query<{published_version:number|null;published_modules:unknown}>("SELECT published_version,published_modules FROM course_curricula WHERE course_id=$1",[courseId]);
  if(rows.rows.length>1)throw new Error("Duplicate curriculum");
  const published=rows.rows[0];
  if(published&&published.published_version!==null){
   const curriculum=CurriculumInput.parse({version:published.published_version-1,publish:true,modules:published.published_modules});
   managed=publishedLessons(curriculum.modules);
   if(managed.some(lesson=>!isValidUuid(lesson.id)))throw new Error("Invalid lesson key");
  }
 }
 const lessons=[...legacy,...managed].map(l=>({id:isValidUuid(l.id)?l.id.toLowerCase():l.id,title:l.title}));
 if(new Set(lessons.map(l=>l.id)).size!==lessons.length)throw new Error("Duplicate lesson");
 const history=await client.query<{lesson_key:string}>("SELECT DISTINCT lesson_key FROM lesson_editions WHERE course_id=$1 ORDER BY lesson_key LIMIT 1000",[courseId]);
 for(const row of history.rows)if(!lessons.some(l=>l.id===row.lesson_key)){if(!(isValidUuid(row.lesson_key)||isAllowedLegacyLessonSlug(code,row.lesson_key)))throw new Error("Invalid historical lesson");lessons.push({id:row.lesson_key,title:"Bài "+row.lesson_key+" (đã gỡ bản gốc)"});}
 return {courseId,courseCode:code,lessons,renderers:pilot.renderers,manualReleaseAuthorized:await manualReleaseAllowed(client,pilot,courseId,code)};
}
