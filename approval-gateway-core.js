export const APPROVAL_SCOPES = Object.freeze([
  "github.repository.write",
  "github.pull_request.create",
  "github.pull_request.merge",
  "cloudflare.deploy"
]);

export function validateApprovalRequest(input = {}) {
  const scope=String(input.scope??"").trim();
  const resource=String(input.resource??"").trim();
  const reason=String(input.reason??"").trim();
  const expiresInHours=input.expiresInHours===undefined?24:Number(input.expiresInHours);
  if(!APPROVAL_SCOPES.includes(scope))return {success:false,error:"APPROVAL_SCOPE_NOT_ALLOWED",message:"ขอบเขตสิทธิ์นี้ไม่ได้อยู่ในรายการที่อนุญาต"};
  if(!resource||resource.length>300||/[\u0000-\u001f]/.test(resource))return {success:false,error:"INVALID_APPROVAL_RESOURCE",message:"ต้องระบุทรัพยากรที่ต้องการและมีความยาวไม่เกิน 300 ตัวอักษร"};
  if(reason.length<10||reason.length>1000)return {success:false,error:"INVALID_APPROVAL_REASON",message:"เหตุผลต้องมีความยาว 10–1000 ตัวอักษร"};
  if(!Number.isInteger(expiresInHours)||expiresInHours<1||expiresInHours>24)return {success:false,error:"INVALID_APPROVAL_EXPIRY",message:"ระยะเวลาอนุมัติต้องอยู่ระหว่าง 1 ถึง 24 ชั่วโมง"};
  return {success:true,request:{scope,resource,reason,expiresInHours}};
}
