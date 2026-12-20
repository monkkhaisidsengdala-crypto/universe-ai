import {runPatchEngineeringPipeline,formatPatchEngineeringPipeline} from "./patch-engineering-core.js";

export async function reviewSafeCodeProposal({patch,sources=[]}={}) {
  if(typeof patch!=="string"||!patch.trim())return {valid:false,status:"blocked",error:"PATCH_REQUIRED",message:"ต้องส่ง unified diff ที่ต้องการตรวจสอบ"};
  if(patch.length>24000)return {valid:false,status:"blocked",error:"PATCH_TOO_LARGE",message:"Patch เกิน 24,000 ตัวอักษร"};
  if(!Array.isArray(sources))return {valid:false,status:"blocked",error:"SOURCE_INVENTORY_INVALID",message:"Source inventory ต้องเป็น array"};
  const bounded=sources.slice(0,100).map(item=>({path:item.path,content:item.content}));
  const report=runPatchEngineeringPipeline(patch,bounded,{executionReport:null});
  if(!report.valid)return {valid:false,status:"blocked",stage:report.stage,reason:report.reason,validation:report.validation,sandbox:report.sandbox,summary:formatPatchEngineeringPipeline(report),executionEnabled:false,repositoryMutationPerformed:false};
  const impact=report.impact?.level||"unknown";
  const patchBytes=new TextEncoder().encode(patch);
  const digestBytes=await crypto.subtle.digest("SHA-256",patchBytes);
  const patchSha256=Array.from(new Uint8Array(digestBytes),byte=>byte.toString(16).padStart(2,"0")).join("");
  const scope=report.validation.files.some(path=>path.startsWith(".github/")||path.startsWith("migrations/")||path==="wrangler.toml"||path==="package.json")
    ?"github.repository.write":"github.pull_request.create";
  return {
    valid:true,status:"review_required",stage:report.stage,
    proposal:{files:report.validation.files,impactLevel:impact,patchLength:patch.length,patchSha256,sourceFilesLoaded:report.sourceInventory.loaded},
    engineering:report,
    approval:{required:true,allowed:false,scope,resource:"monkkhaisidsengdala-crypto/universe-ai",reason:"ตรวจสอบ Patch, ผล CI จริง และอนุมัติโดยมนุษย์ก่อนสร้าง PR หรือแก้ Repository"},
    execution:{testsExecuted:false,patchApplied:false,branchCreated:false,pullRequestCreated:false,merged:false,deployed:false},
    policy:["Patch เป็นข้อมูลที่ไม่เชื่อถือและผ่านการตรวจโครงสร้างก่อนวิเคราะห์","Sandbox เป็นการจำลองในหน่วยความจำ ไม่เขียน filesystem","Test plan เป็นข้อเสนอ; ไม่มีการรัน tests ใน endpoint นี้","CI evidence ต้องมาจาก GitHub Actions จริง ไม่รับผลทดสอบที่ผู้เรียกส่งมา","ต้องผ่าน human approval gateway แยกต่างหาก","ไม่มีการสร้าง branch, PR, merge หรือ deploy อัตโนมัติ"]
  };
}
export function formatSafeCodeProposal(result) {
  if(!result)return "ยังไม่มี Safe Code Agent Report";
  if(!result.valid)return ["SAFE CODE AGENT · BLOCKED",result.stage||"",result.reason||result.message||"",result.summary||""].filter(Boolean).join("\n");
  return ["SAFE CODE AGENT · REVIEW REQUIRED","Files: "+result.proposal.files.join(", "),"Impact: "+result.proposal.impactLevel,"Approval: required · "+result.approval.scope,"Execution: disabled","Tests executed: no · Patch applied: no · Deploy: no"].join("\n");
}