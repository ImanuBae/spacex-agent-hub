import {createHash} from "node:crypto";
import {constants as fsConstants} from "node:fs";
import {open,lstat,realpath} from "node:fs/promises";
import path from "node:path";

import { SQL_VIDEO_ASSET, SQL_VIDEO_PATH, contentFingerprintSchema } from "@spacex/contracts/dist/lesson-blocks.js";
import { lessonSelectionSchema } from "@spacex/contracts/dist/lesson-actions.js";
import { proofLifetimeMs } from "@spacex/contracts/dist/lesson-reader.js";
import { sqlVideoOwner } from "./lesson-learner-authority.server";

const asset={...SQL_VIDEO_ASSET, filename:"SQL-select-vi.mp4", mime:"video/mp4"} as const;
const headers={"cache-control":"private, no-store, max-age=0",pragma:"no-cache","cross-origin-resource-policy":"same-origin","x-content-type-options":"nosniff",vary:"Cookie, Origin, Referer, Sec-Fetch-Site"};
const fail=(status:number)=>new Response(null,{status,headers});
// This helper serves only immutable bytes already verified. Caller must verify active owner first.
export async function loadAsset(root:string|undefined){
 if(typeof root!=="string"||root!==root.trim()||root.includes("\0")||!path.isAbsolute(root)||/^[\\/]{2}/.test(root))return null;
 let file;
 try{
  const base=await realpath(root);
  if(!path.isAbsolute(base)||/^[\\/]{2}/.test(base))return null;
  const candidate=path.join(/*turbopackIgnore: true*/ base,asset.filename);
  const info=await lstat(candidate,{bigint:true});
  if(!info.isFile()||info.isSymbolicLink()||info.size!==BigInt(asset.size)||await realpath(/*turbopackIgnore: true*/ candidate)!==candidate)return null;
  const flags=fsConstants.O_RDONLY|(fsConstants.O_NOFOLLOW??0)|(fsConstants.O_NONBLOCK??0);
  file=await open(/*turbopackIgnore: true*/ candidate,flags);
  const stat=await file.stat({bigint:true});
  if(!stat.isFile()||stat.size!==BigInt(asset.size))return null;
  if(info.ino!==stat.ino||info.dev!==stat.dev)return null;
  // Read at most the allowlist size + one to detect extra bytes; no mutable pathname reopen.
  const buffer=Buffer.alloc(asset.size+1);let offset=0;
  while(offset<buffer.length){
   const {bytesRead}=await file.read(buffer,offset,buffer.length-offset,offset);
   if(bytesRead===0)break;offset+=bytesRead;
  }
  if(offset!==asset.size||createHash("sha256").update(buffer.subarray(0,offset)).digest("hex")!==asset.sha256)return null;
  return Uint8Array.from(buffer.subarray(0,offset));
 }catch{return null;}finally{await file?.close().catch(()=>{});}
}
// HTTP GET single byte-range policy only; HEAD ignores Range per HTTP Semantics.
export function parseRange(raw:string|null,total:number,method="GET"): {status:416}|{status:200|206;start:number;end:number}{
 if(!Number.isSafeInteger(total)||total<=0)throw new Error("bad size");
 if(method!=="GET"||raw===null||raw===undefined)return {status:200,start:0,end:total-1};
 if(typeof raw!=="string"||raw.length>256)return {status:416};
 const match=/^[ \t]*bytes=(\d*)-(\d*)[ \t]*$/.exec(raw);
 if(!match||match[0]!==raw||(!match[1]&&!match[2]))return {status:416};
 const size=BigInt(total);
 let first,last;
 if(!match[1]){
  const suffix=BigInt(match[2]!);if(suffix===BigInt(0))return {status:416};
  first=suffix>=size?BigInt(0):size-suffix;last=size-BigInt(1);
 }else{
  first=BigInt(match[1]);if(first>=size)return {status:416};
  const requested=match[2]?BigInt(match[2]):size-BigInt(1);
  if(requested<first)return {status:416};last=requested>=size?size-BigInt(1):requested;
 }
 return {status:206,start:Number(first),end:Number(last)};
}

function freshDeadline(until: number, now: number) {
 return Number.isSafeInteger(now)&&Number.isSafeInteger(until)&&until>now&&until-now<=proofLifetimeMs;
}
export function authorizedVideoResponse(bytes: Uint8Array<ArrayBuffer>|null,range:string|null,method:string,validUntil:number,now=Date.now()){
 if(method!=="GET"&&method!=="HEAD")return new Response(null,{status:405,headers:{...headers,allow:"GET, HEAD"}});
 if(!freshDeadline(validUntil,now))return fail(403);
 if(!bytes||bytes.length!==asset.size)return fail(404);
 const parsed=parseRange(range,bytes.length,method);
 if(parsed.status===416)return new Response(null,{status:416,headers:{...headers,"content-range":"bytes */"+bytes.length}});
 const h:Record<string,string>={...headers,"content-type":asset.mime,"accept-ranges":"bytes","content-length":String(parsed.end-parsed.start+1),"content-disposition":'inline; filename="'+asset.filename+'"'};
 if(parsed.status===206)h["content-range"]="bytes "+parsed.start+"-"+parsed.end+"/"+bytes.length;
 return new Response(method==="HEAD"?null:bytes.slice(parsed.start,parsed.end+1),{status:parsed.status,headers:h});
}


function configuredOrigin(origin: string | undefined): origin is string {
 if(!origin)return false;
 try{
  const u=new URL(origin);
  return u.origin===origin && (u.protocol==="https:" ||
    (u.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(u.hostname)));
 }catch{return false;}
}
function referrerMatches(value: string | null, origin: string) {
 if(value===null)return true;
 try{return new URL(value).origin===origin;}catch{return false;}
}
export async function sqlVideoRequest(request: Request) {
 if(process.env.LESSON_SQL_VIDEO_ENABLED!=="true" || process.env.LESSON_READ_ENABLED!=="true")return fail(404);
 const origin=process.env.PORTAL_ORIGIN, source=request.headers.get("origin"), site=request.headers.get("sec-fetch-site");
 const url=new URL(request.url);
 // Next may expose an internal request URL after host canonicalization/proxying.
 // Use the configured public origin for browser headers; never trust forwarded
 // host headers. Native same-origin video GET/HEAD can omit Origin.
 if(!configuredOrigin(origin)||(source!==null&&source!==origin)||(site!==null&&site!=="same-origin")||!referrerMatches(request.headers.get("referer"),origin))return fail(403);
 if(!["GET","HEAD"].includes(request.method)||url.pathname!==SQL_VIDEO_PATH||request.body||url.search.length>220)return fail(400);
 const params=url.searchParams;
 if(new Set(params.keys()).size!==params.size||Array.from(params.keys()).some(key=>!["scope","enrollmentId","binding"].includes(key)))return fail(400);
 const {binding,...selector}=Object.fromEntries(params);
 const choice=lessonSelectionSchema.safeParse(selector);
 const proof=contentFingerprintSchema.safeParse(binding);
 if(!choice.success||!proof.success)return fail(400);
 try{
   const owner=await sqlVideoOwner(choice.data,proof.data);
   if(owner.status!==200)return fail(owner.status);
   if(owner.until===undefined)return fail(503);
   if(!freshDeadline(owner.until,Date.now())||request.signal.aborted)return fail(403);
   const bytes=await loadAsset(process.env.LESSON_SQL_VIDEO_DIRECTORY);
   if(request.signal.aborted)return fail(403);
   return authorizedVideoResponse(bytes,request.headers.get("if-range")===null?request.headers.get("range"):null,request.method,owner.until);
 }catch{return fail(503)}
}
