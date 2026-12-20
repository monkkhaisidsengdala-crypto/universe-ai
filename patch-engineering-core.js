import {analyzePatchQuality,formatPatchQuality} from "./patch-quality-core.js";
import {analyzeCodeReview,formatCodeReview} from "./code-review-intelligence-core.js";
import {generateTestPlan,formatTestPlan} from "./automated-test-intelligence-core.js";
import {simulatePatchInMemory,formatPatchSandboxReport} from "./patch-sandbox-core.js";
import {validateUnifiedPatch} from "./developer-patch-core.js";
import {analyzePatchImpact} from "./patch-impact-core.js";
import {buildModuleGraph,analyzeModuleImpact} from "./module-dependency-core.js";
import {analyzeRegressionCoverage} from "./regression-intelligence-core.js";
export function runPatchEngineeringPipeline(patch,sources=[]){
 const sandbox=simulatePatchInMemory(patch,sources),quality=analyzePatchQuality(sandbox),validation=validateUnifiedPatch(patch);
 if(!validation.valid)return {valid:false,stage:"patch-validation",validation,sandbox,quality,blocked:true,reason:"Patch ไม่ผ่าน structural/security validation; pipeline หยุดก่อนวิเคราะห์ผลกระทบ"};
 const impact=analyzePatchImpact(patch);
 if(!impact.validInput)return {valid:false,stage:"impact-analysis",validation,impact,blocked:true,reason:"Patch impact parser พบข้อผิดพลาด"};
 const inventory=Array.isArray(sources)?sources.slice(0,200):[],graph=buildModuleGraph(inventory);
 const moduleImpact=analyzeModuleImpact(graph,validation.files),regression=analyzeRegressionCoverage(graph,validation.files);
 const codeReview=analyzeCodeReview({patch,sandbox,impact,moduleImpact,regression});
 const testPlan=generateTestPlan({sandbox,regression,moduleImpact});
 const highImpact=["critical","high"].includes(impact.level),testGap=regression.uncoveredChangedFiles.length>0;
 const approval={required:true,allowed:false,reason:"ระบบนี้จัดทำรายงานและเลือก tests เท่านั้น; ผู้พัฒนาต้องตรวจ diff, review และ CI ก่อนอนุมัติ"};
 const gates=[
  {id:"patch-structure",status:"passed",detail:"Patch ผ่าน structural validator"},
  {id:"impact-analysis",status:"passed",detail:"วิเคราะห์ path category และ change signals แล้ว"},
  {id:"module-impact",status:moduleImpact.risk==="unknown"?"needs-review":"completed",detail:"พบ "+moduleImpact.impactedCount+" dependent modules"},
  {id:"regression-selection",status:regression.selectedTests.length?"selected":"needs-review",detail:"เลือก "+regression.selectedTests.length+" tests; coverage heuristic "+(regression.coverage===null?"unknown":regression.coverage+"%")},
  {id:"automated-test-plan",status:testPlan.status,detail:"เสนอ "+testPlan.summary.suggestedCases+" test cases จาก "+testPlan.summary.caseGroups+" groups; ยังไม่ execute"},
  {id:"code-review",status:codeReview.status,detail:"คะแนน "+codeReview.score+"/100 · "+codeReview.findings.length+" findings"},
  {id:"human-review",status:"required",detail:"ต้องตรวจสอบและอนุมัติโดยมนุษย์"},
  {id:"ci",status:"not-run",detail:"pipeline นี้ไม่ execute tests และไม่เรียก CI"}
 ];
 return {valid:true,stage:"review-ready",blocked:false,validation,sandbox,sandboxSummary:formatPatchSandboxReport(sandbox),quality,qualitySummary:formatPatchQuality(quality),impact,moduleImpact,regression,testPlan,testPlanSummary:formatTestPlan(testPlan),codeReview,codeReviewSummary:formatCodeReview(codeReview),gates,approval,sourceInventory:{loaded:graph.files.length,unresolvedImports:graph.unresolved.length},recommendations:[...impact.recommendations,...moduleImpact.recommendations,...regression.recommendations,...testPlan.recommendations,...codeReview.findings.slice(0,10).map(x=>"Code review ["+x.severity+"]: "+x.path+" — "+x.message),...(highImpact?["Patch impact สูง: ขอ review จากผู้ดูแลอีกหนึ่งคน"]:[]),...(testGap?["มี changed files ที่ไม่มี test import โดยตรง; เพิ่ม/ยืนยัน integration tests ก่อน merge"]:[])].slice(0,40),policy:["ไม่ apply patch","ไม่เขียนหรือ commit repository","ไม่รัน shell หรือ tests","Test Intelligence สร้างเฉพาะข้อเสนอ ไม่สร้างไฟล์ทดสอบอัตโนมัติ","การเลือก test อาศัย static imports ไม่ใช่ coverage จริง","Code Review เป็น heuristic; ต้องมี human approval"]};
}
export function formatPatchEngineeringPipeline(r){if(!r)return "ยังไม่มี Pipeline Report";const out=["AUTOMATED PATCH ENGINEERING · REVIEW ONLY"];if(!r.valid){out.push("BLOCKED AT: "+r.stage,r.reason,"Errors: "+(r.validation?.errors||[]).join(" | "));return out.join("\n");}out.push("Stage: "+r.stage,"Patch files: "+r.validation.files.join(", "),"Impact: "+r.impact.level+" ("+r.impact.score+"/100)","Module impact: "+r.moduleImpact.risk+" · "+r.moduleImpact.impactedCount+" dependents","Regression tests selected: "+r.regression.selectedTests.length,"Coverage heuristic: "+(r.regression.coverage===null?"unknown":r.regression.coverage+"%"),"Source inventory: "+r.sourceInventory.loaded+" files · unresolved imports "+r.sourceInventory.unresolvedImports,"","GATES");for(const g of r.gates)out.push("- ["+g.status.toUpperCase()+"] "+g.id+": "+g.detail);out.push("","SELECTED TESTS",...(r.regression.selectedTests.length?r.regression.selectedTests.map(x=>"- "+x):["- ไม่พบ test ที่เลือกได้"]),"","AUTOMATED TEST PLAN",r.testPlanSummary,"","CODE REVIEW",r.codeReviewSummary,"","RECOMMENDATIONS",...(r.recommendations.length?r.recommendations.map(x=>"- "+x):["- ไม่มีข้อเสนอเพิ่มเติม"]),"","Approval: required · Auto apply: no · CI: not run","Policy: "+r.policy.join(" | "));return out.join("\n");}
