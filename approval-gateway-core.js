export const APPROVAL_SCOPES=Object.freeze(["github.repository.write","github.pull_request.create","github.pull_request.merge","cloudflare.deploy"]);
const PATCH_SCOPES=new Set(["github.repository.write","github.pull_request.create"]);
export function validateApprovalRequest(input={}) {
 const scope=String(input.scope??"").trim(),resource=String(input.resource??"").trim(),reason=String(input.reason??"").trim();
 const expiresInHours=input.expiresInHours===undefined?24:Number(input.expiresInHours);
 if(!APPROVAL_SCOPES.includes(scope))return {success:false,error:"APPROVAL_SCOPE_NOT_ALLOWED",message:"ขอบเขตสิทธิ์นี้ไม่ได้อยู่ในรายการที่อนุญาต"};
 if(!resource||resource.length>300||/[\u0000-\u001f]/.test(resource))return {success:false,error:"INVALID_APPROVAL_RESOURCE",message:"ต้องระบุทรัพยากรที่ต้องการและมีความยาวไม่เกิน 300 ตัวอักษร"};
 if(reason.length<10||reason.length>1000)return {success:false,error:"INVALID_APPROVAL_REASON",message:"เหตุผลต้องมีความยาว 10–1000 ตัวอักษร"};
 if(!Number.isInteger(expiresInHours)||expiresInHours<1||expiresInHours>24)return {success:false,error:"INVALID_APPROVAL_EXPIRY",message:"ระยะเวลาอนุมัติต้องอยู่ระหว่าง 1 ถึง 24 ชั่วโมง"};
 const request={scope,resource,reason,expiresInHours};
 if(PATCH_SCOPES.has(scope)){
  const patchSha256=String(input.patchSha256??"").toLowerCase(),baseCommitSha=String(input.baseCommitSha??"").toLowerCase(),branch=String(input.branch??"").trim();
  const files=Array.isArray(input.files)?[...new Set(input.files.map(x=>String(x).trim()))].sort():[];
  if(!/^[a-f0-9]{64}$/.test(patchSha256))return {success:false,error:"INVALID_PATCH_DIGEST",message:"ต้องระบุ SHA-256 digest ของ Patch"};
  if(!/^[a-f0-9]{40}$/.test(baseCommitSha))return {success:false,error:"INVALID_BASE_COMMIT",message:"ต้องระบุ Base Commit SHA เต็ม 40 ตัวอักษร"};
  if(!/^[A-Za-z0-9._/-]{1,200}$/.test(branch)||branch.startsWith("/")||branch.endsWith("/")||branch.includes(".."))return {success:false,error:"INVALID_TARGET_BRANCH",message:"Branch ไม่ถูกต้อง"};
  if(!files.length||files.length>100||files.some(x=>!x||x.length>240||x.startsWith("/")||x.includes("\\")||/[\u0000-\u001f]/.test(x)||x.split("/").some(part=>!part||part==="."||part==="..")))return {success:false,error:"INVALID_PATCH_FILES",message:"ต้องระบุรายการไฟล์ Patch ที่ถูกต้อง 1–100 ไฟล์"};
  Object.assign(request,{patchSha256,baseCommitSha,branch,files});
 }
 return {success:true,request};
}
