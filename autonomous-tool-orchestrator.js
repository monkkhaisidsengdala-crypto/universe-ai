export const TOOL_ORCHESTRATOR_VERSION = "1.0.0";
export const MAX_TOOL_GOAL_LENGTH = 4000;
const TOOLS = Object.freeze([
 {id:"reasoning.plan",name:"Reasoning plan",category:"cognition",mode:"read",status:"available",triggers:[/วางแผน|แผนงาน|reason|plan|ขั้นตอน/i],description:"สร้างแผนงานและ dependency โดยไม่เปลี่ยนระบบ"},
 {id:"skills.match",name:"Skill matching",category:"skills",mode:"read",status:"available",triggers:[/skill|ทักษะ|ความสามารถ|ค้นคว้า|research|เขียนโค้ด|code/i],description:"เลือกชุดคำแนะนำที่ตรงกับงาน"},
 {id:"ci.evidence",name:"GitHub CI evidence",category:"github",mode:"read",status:"approval_required",triggers:[/\bci\b|workflow|commit|github|ทดสอบ|ผลทดสอบ/i],description:"อ่านผล CI ของ commit ที่ระบุ"},
 {id:"task.progress",name:"Task progress",category:"workflow",mode:"write",status:"approval_required",triggers:[/ความคืบหน้า|progress|สถานะงาน|task/i],description:"อ่านหรือปรับสถานะงาน โดยการเขียนต้องได้รับอนุมัติ"},
 {id:"repository.proposal",name:"Repository change proposal",category:"engineering",mode:"write",status:"approval_required",triggers:[/แก้ไขโค้ด|พัฒนา|ปรับปรุงระบบ|repository|pull request|\bcode\b/i],description:"เตรียมข้อเสนอการเปลี่ยนแปลงโค้ด ต้องทดสอบและอนุมัติก่อน merge"}
]);
const clean=(value,max)=>String(value??"").trim().slice(0,max);
export function listOrchestratorTools(){return TOOLS.map(({id,name,category,mode,status,description})=>({id,name,category,mode,status,description}));}
export function buildToolPlan(goal,requestedTools=null){
 const task=clean(goal,MAX_TOOL_GOAL_LENGTH);
 if(!task)return{success:false,error:"EMPTY_GOAL"};
 if(String(goal).length>MAX_TOOL_GOAL_LENGTH)return{success:false,error:"GOAL_TOO_LONG"};
 if(requestedTools!==null&&(!Array.isArray(requestedTools)||requestedTools.length>10||requestedTools.some(id=>typeof id!=="string")))return{success:false,error:"INVALID_TOOL_SELECTION"};
 const requested=requestedTools===null?null:new Set(requestedTools);
 const candidates=requested?TOOLS.filter(tool=>requested.has(tool.id)):TOOLS.filter(tool=>tool.triggers.some(pattern=>pattern.test(task)));
 if(requested&&candidates.length!==requested.size)return{success:false,error:"UNKNOWN_TOOL"};
 const steps=candidates.map((tool,index)=>({id:"step-"+(index+1),toolId:tool.id,title:tool.name,mode:tool.mode,status:tool.status,order:index+1,requiresApproval:tool.mode==="write"||tool.status==="approval_required",execution:"not_executed"}));
 const approvalRequired=steps.some(step=>step.requiresApproval);
 return{success:true,version:TOOL_ORCHESTRATOR_VERSION,goal:task,steps,selectedToolIds:steps.map(step=>step.toolId),summary:{selected:steps.length,readOnly:steps.filter(s=>s.mode==="read").length,write:steps.filter(s=>s.mode==="write").length,approvalRequired},execution:{performed:false,mode:"plan_only",reason:"ต้องเชื่อมต่อ adapter และสิทธิ์แบบจำกัดก่อนเปิดการทำงานจริง"},safety:{arbitraryCodeExecution:false,secretAccess:false,automaticDeployment:false,humanApprovalRequired:approvalRequired}};
}