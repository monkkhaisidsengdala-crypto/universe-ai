export const APPROVAL_SCOPES=Object.freeze(["github.repository.write","github.pull_request.create","github.pull_request.merge","cloudflare.deploy"]);
const PATCH_SCOPES=new Set(["github.repository.write","github.pull_request.create"]);
const isSafeApprovalBranch = value => {
 const branch=String(value??"");
 if(!branch||branch.length>200||branch.startsWith("-")||branch.startsWith("/")||branch.endsWith("/")||branch.endsWith(".")||branch==="@"||branch.includes("..")||branch.includes("//")||branch.includes("@{")||/[\u0000-\u0020\u007f~^:?*\\\[]/.test(branch))return false;
 return branch.split("/").every(part=>part&&!part.startsWith(".")&&!part.endsWith(".lock"));
};
const isSafeApprovalPath = value => {
 if(typeof value!=="string"||!value||value.length>240||value.startsWith("/")||value.includes("\\")||/[\u0000-\u001f\u007f]/.test(value))return false;
 return value.split("/").every(part=>part&&part!=="."&&part!==".."&&part.toLowerCase()!==".git");
};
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
  const rawFiles=Array.isArray(input.files)?input.files:[];
  if(rawFiles.some(file=>typeof file!=="string"))return {success:false,error:"INVALID_PATCH_FILES",message:"รายการไฟล์ต้องเป็นข้อความ"};
  const files=rawFiles.map(file=>file.trim()).sort();
  if(new Set(files).size!==files.length)return {success:false,error:"INVALID_PATCH_FILES",message:"รายการไฟล์ต้องไม่มีรายการซ้ำ"};
  if(!/^[a-f0-9]{64}$/.test(patchSha256))return {success:false,error:"INVALID_PATCH_DIGEST",message:"ต้องระบุ SHA-256 digest ของ Patch"};
  if(!/^[a-f0-9]{40}$/.test(baseCommitSha))return {success:false,error:"INVALID_BASE_COMMIT",message:"ต้องระบุ Base Commit SHA เต็ม 40 ตัวอักษร"};
   if(!isSafeApprovalBranch(branch))return {success:false,error:"INVALID_TARGET_BRANCH",message:"Branch ไม่ถูกต้อง"};
   if(!files.length||files.length>100||files.some(x=>!isSafeApprovalPath(x)))return {success:false,error:"INVALID_PATCH_FILES",message:"ต้องระบุรายการไฟล์ Patch ที่ถูกต้อง 1–100 ไฟล์"};
  Object.assign(request,{patchSha256,baseCommitSha,branch,files});
 }
 return {success:true,request};
}

export function validateStoredApprovalMetadata(row={}) {
 const scope=String(row.scope??"");
 let files=[];
 if(row.files_json!==null&&row.files_json!==undefined&&row.files_json!=="") {
  if(typeof row.files_json!=="string")return {success:false,error:"APPROVAL_STORED_METADATA_INVALID"};
  try { files=JSON.parse(row.files_json); } catch { return {success:false,error:"APPROVAL_STORED_METADATA_INVALID"}; }
  if(!Array.isArray(files))return {success:false,error:"APPROVAL_STORED_METADATA_INVALID"};
 }
 if(files.length>100||files.some(file=>!isSafeApprovalPath(file))||new Set(files).size!==files.length)
  return {success:false,error:"APPROVAL_STORED_METADATA_INVALID"};
 const sortedFiles=[...files].sort();
 if(JSON.stringify(files)!==JSON.stringify(sortedFiles))return {success:false,error:"APPROVAL_STORED_METADATA_INVALID"};
 if(PATCH_SCOPES.has(scope)) {
  if(!/^[a-f0-9]{64}$/.test(String(row.patch_sha256??""))||
     !/^[a-f0-9]{40}$/.test(String(row.base_commit_sha??""))||
     !isSafeApprovalBranch(row.target_branch)||

     !files.length)
   return {success:false,error:"APPROVAL_STORED_METADATA_INVALID"};
 }
 return {success:true,files};
}
