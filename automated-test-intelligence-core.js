const MAX_FILES=100,MAX_CASES=60;
const RULES=[
 {id:"input-validation",type:"unit",pattern:/\b(?:req(?:uest)?\.(?:body|query|params)|URLSearchParams|JSON\.parse)\b/,title:"ตรวจสอบ input validation",cases:["input ว่างหรือขาด field บังคับ","ชนิดข้อมูลผิดและ payload เกินขนาด","ค่าขอบเขตและ encoding ผิดรูปแบบ"]},
 {id:"authorization",type:"security",pattern:/\b(?:authorize|authorization|isAdmin|hasPermission|requireAuth|permissions?)\b/i,title:"ตรวจสอบ authorization",cases:["ผู้ใช้มีสิทธิ์ได้รับอนุญาต","ผู้ใช้ไม่มีสิทธิ์ถูกปฏิเสธ","token หาย หมดอายุ หรือผิดรูปแบบ"]},
 {id:"database",type:"integration",pattern:/\b(?:DB|database|prepare\(|\.bind\(|\.run\(|\.first\(|\.all\(|transaction)\b/i,title:"ตรวจสอบ persistence integration",cases:["database success และ empty result","database unavailable หรือ query failure","ตรวจสอบว่าไม่มี partial write เมื่อเกิด failure"]},
 {id:"async",type:"unit",pattern:/\b(?:async\b|await\b|Promise\.|\.then\(|\.catch\()/,title:"ตรวจสอบ asynchronous behavior",cases:["Promise resolve ตามสัญญา","Promise reject และ error propagation","timeout หรือ dependency failure"]},
 {id:"http-contract",type:"contract",pattern:/\b(?:Response\(|fetch\(|status\s*:|headers\s*:|new Request)\b/,title:"ตรวจสอบ HTTP contract",cases:["method และ status code ถูกต้อง","response headers และ content type ถูกต้อง","error response ไม่เปิดเผยรายละเอียดภายใน"]},
 {id:"security-boundary",type:"security",pattern:/\b(?:eval\(|new Function|innerHTML|child_process|exec\(|spawn\(|process\.env)\b/,title:"ตรวจสอบ security boundary",cases:["ข้อมูลที่ไม่น่าเชื่อถือไม่กลายเป็น code หรือ HTML","secret ไม่ปรากฏใน response หรือ log","การเรียก capability ที่มีสิทธิ์สูงถูกจำกัด"]},
 {id:"ui-state",type:"integration",pattern:/\b(?:addEventListener|onClick|onChange|localStorage|document\.|window\.)/,title:"ตรวจสอบ UI state และ interaction",cases:["สถานะ loading, success และ error","keyboard และ accessibility interaction","mobile viewport และ persistence behavior"]},
 {id:"module-api",type:"unit",pattern:/\b(?:export\s+(?:async\s+)?function|export\s+class|export\s+const)\b/,title:"ตรวจสอบ public module contract",cases:["export signature และ return shape","optional, null และ invalid arguments","backward compatibility ของ caller เดิม"]}
];
function occurrences(s,re){return (String(s).match(re)||[]).length;}
export function generateTestPlan({sandbox=null,regression=null,moduleImpact=null}={}){
 if(!sandbox?.valid||!Array.isArray(sandbox.files))return {valid:false,status:"blocked",cases:[],summary:"Sandbox ไม่ผ่าน จึงไม่สร้างแผนทดสอบ"};
 const cases=[],byFile=[];
 for(const file of sandbox.files.slice(0,MAX_FILES)){
  const before=String(file.beforeContent||""),after=String(file.changedContent||"");
  const delta=after.length>before.length?after.slice(Math.max(0,before.length-500)):after;
  const detected=[];
  for(const rule of RULES){
   const beforeCount=occurrences(before,rule.pattern),afterCount=occurrences(after,rule.pattern);
   if(afterCount>beforeCount){
    const item={id:rule.id,type:rule.type,file:file.path,title:rule.title,priority:rule.type==="security"?"critical":rule.type==="contract"||rule.type==="integration"?"high":"medium",reason:"พบสัญญาณโค้ดเพิ่มขึ้นจาก patch",suggestedCases:rule.cases};
    detected.push(item);cases.push(item);
   }
  }
  const ext=file.path.split(".").pop().toLowerCase();
  if(!detected.length&&/\.(?:js|mjs|cjs|ts|tsx)$/.test(file.path)){
   const fallback={id:"behavior-regression",type:"regression",file:file.path,title:"ตรวจสอบพฤติกรรมก่อนและหลังเปลี่ยนแปลง",priority:"medium",reason:"เพิ่ม regression case สำหรับ behavior ที่เปลี่ยน",suggestedCases:["ยืนยัน expected output ของกรณีปกติ","ยืนยัน edge cases และ error paths","ยืนยันว่า behavior เดิมที่ไม่เกี่ยวข้องไม่เปลี่ยน"]};
   detected.push(fallback);cases.push(fallback);
  }
  byFile.push({file:file.path,detectedRules:detected.map(x=>x.id),suggestedCaseCount:detected.reduce((n,x)=>n+x.suggestedCases.length,0)});
 }
 const selected=(regression?.selectedTests||[]).slice(0,500);
 const gaps=(regression?.uncoveredChangedFiles||[]).slice(0,100);
 const summary={filesAnalyzed:byFile.length,filesWithSuggestions:byFile.filter(x=>x.detectedRules.length).length,caseGroups:cases.length,suggestedCases:cases.reduce((n,x)=>n+x.suggestedCases.length,0),securityGroups:cases.filter(x=>x.type==="security").length,integrationGroups:cases.filter(x=>x.type==="integration").length,selectedExistingTests:selected.length,uncoveredChangedFiles:gaps.length,impactedDependents:moduleImpact?.impactedCount??null};
 const status=gaps.length||!selected.length?"needs-tests":"plan-ready";
 const recommendations=[];
 if(!selected.length)recommendations.push("ยังไม่มี existing test ที่เลือกได้; สร้าง test files หลังผู้พัฒนาตรวจแผน");
 if(gaps.length)recommendations.push("เพิ่มหรือยืนยัน tests สำหรับ changed files ที่ไม่มี direct import coverage");
 if(cases.some(x=>x.type==="security"))recommendations.push("ให้ security reviewer ตรวจ test cases ด้าน trust boundary");
 if(cases.some(x=>x.type==="integration"))recommendations.push("เตรียม integration fixtures หรือ mocked dependencies ตามความเหมาะสม");
 return {valid:true,status,byFile,cases:cases.slice(0,MAX_CASES),selectedExistingTests:selected,uncoveredChangedFiles:gaps,summary,recommendations,policy:"test suggestions only; no test source generated, no tests executed",limitations:["ตรวจจับจาก static pattern delta ไม่เข้าใจ semantics ทั้งหมด","suggested cases ไม่ใช่หลักฐานว่า test มีอยู่หรือผ่านแล้ว","selected existing tests มาจาก static import graph","ต้องให้ผู้พัฒนาตรวจและเขียน/อนุมัติ tests เอง"]};
}
export function formatTestPlan(r){
 if(!r)return "ยังไม่มี Test Intelligence Report";
 if(!r.valid)return "AUTOMATED TEST INTELLIGENCE · BLOCKED\n"+r.summary;
 const out=["AUTOMATED TEST INTELLIGENCE","Status: "+r.status.toUpperCase(),"Files: "+r.summary.filesAnalyzed+" · Suggested case groups: "+r.summary.caseGroups+" · Suggested cases: "+r.summary.suggestedCases,"Security groups: "+r.summary.securityGroups+" · Integration groups: "+r.summary.integrationGroups,"Existing tests selected: "+r.summary.selectedExistingTests+" · Uncovered files: "+r.summary.uncoveredChangedFiles];
 for(const item of r.cases){out.push("","["+item.priority.toUpperCase()+"] "+item.type.toUpperCase()+" · "+item.file+" · "+item.title);for(const c of item.suggestedCases)out.push("- "+c);}
 out.push("","SELECTED EXISTING TESTS",...(r.selectedExistingTests.length?r.selectedExistingTests.map(x=>"- "+x):["- none"]),"","RECOMMENDATIONS",...r.recommendations.map(x=>"- "+x),"Policy: "+r.policy,"Limitations: "+r.limitations.join(" | "));
 return out.join("\n");
}
