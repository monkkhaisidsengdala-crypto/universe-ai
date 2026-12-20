const MAX_FINDINGS=40;
const RULES=[
 {id:"input-trust-boundary",severity:"high",pattern:/\b(?:request|req)\.(?:body|query|params)\b|\bURLSearchParams\b/,message:"มีการแตะข้อมูลจาก request หรือ URL; ตรวจ validation, normalization และ trust boundary"},
 {id:"authorization-branch",severity:"high",pattern:/\b(?:authorize|authorization|isAdmin|hasPermission|requireAuth)\b/i,message:"มีการเปลี่ยน logic ด้าน authorization; ตรวจทั้ง allow และ deny paths"},
 {id:"error-swallowing",severity:"medium",pattern:/catch\s*(?:\([^)]*\))?\s*\{\s*\}/,message:"พบ catch ว่าง; ตรวจว่าข้อผิดพลาดถูกกลืนโดยไม่มีการจัดการ"},
 {id:"async-without-await",severity:"medium",pattern:/async\s+(?:function\s*)?[\w$]*\s*\([^)]*\)\s*\{[^}]{0,500}\}/,message:"พบ async block ที่ควรตรวจว่ามี await หรือจัดการ Promise ครบหรือไม่"},
 {id:"mutable-global",severity:"medium",pattern:/^(?:export\s+)?let\s+[\w$]+\s*=/m,message:"พบ mutable module-level state; ตรวจ race condition และ state leakage"},
 {id:"unbounded-loop",severity:"medium",pattern:/\bwhile\s*\(\s*true\s*\)|for\s*\(\s*;\s*;\s*\)/,message:"พบ loop ที่ไม่มีขอบเขตชัดเจน; ตรวจ termination และ resource limits"},
 {id:"weak-null-guard",severity:"low",pattern:/\w+\.\w+\.\w+/,message:"พบ chained property access; ตรวจ null/undefined path ใน input ที่ไม่แน่นอน"}
];
function countMatches(text,pattern){return (text.match(pattern)||[]).length;}
export function analyzeCodeReview({patch="",sandbox=null,impact=null,moduleImpact=null,regression=null}={}){
 if(!sandbox?.valid||!Array.isArray(sandbox.files))return {valid:false,status:"blocked",findings:[],score:null,summary:"ไม่สามารถ review ได้ เพราะ Patch Sandbox ไม่ผ่าน"};
 const findings=[];
 const add=(severity,id,path,message,evidence="")=>{if(findings.length<MAX_FINDINGS)findings.push({severity,id,path,message,evidence:String(evidence).slice(0,180)});};
 for(const file of sandbox.files){
  const before=String(file.beforeContent||""),after=String(file.changedContent||"");
  for(const rule of RULES){
   const oldCount=countMatches(before,rule.pattern),newCount=countMatches(after,rule.pattern);
   if(newCount>oldCount)add(rule.severity,rule.id,file.path,rule.message,"พบ pattern เพิ่มขึ้น "+(newCount-oldCount)+" จุด");
  }
  const removed=Number(file.removedLines)||0,added=Number(file.addedLines)||0;
  if(removed>=Math.max(8,added*2))add("medium","large-removal",file.path,"ลบโค้ดมากกว่าที่เพิ่มอย่างมีนัยสำคัญ; ตรวจว่าพฤติกรรมเดิมและ error handling ไม่หายไป","removed="+removed+", added="+added);
  if(/\.(?:mjs|cjs|js)$/.test(file.path)&&!/\.(?:test|spec)\.[cm]?js$/.test(file.path)&&!regression?.coveredChangedFiles?.some(x=>x.file===file.path))
   add("medium","missing-direct-test",file.path,"ไม่พบ test ที่ import ไฟล์นี้โดยตรง; พิจารณา unit หรือ integration test","static import map");
 }
 if(moduleImpact?.risk==="unknown")add("high","unknown-module-impact","(repository)","ไม่สามารถประเมิน dependency impact ได้ครบ; ต้องตรวจผู้เรียกใช้ด้วยตนเอง");
 if((regression?.uncoveredChangedFiles||[]).length)add("medium","regression-gap","(repository)","มีไฟล์ที่เปลี่ยนแต่ไม่พบ test import โดยตรง",(regression.uncoveredChangedFiles||[]).slice(0,8).join(", "));
 if((impact?.level==="critical"||impact?.level==="high"))add("high","high-impact-change","(repository)","Patch มีผลกระทบระดับ "+impact.level+"; ต้องให้ผู้ดูแลตรวจเพิ่ม");
 const weights={critical:30,high:18,medium:9,low:3};
 const penalty=findings.reduce((n,x)=>n+(weights[x.severity]||0),0);
 const score=Math.max(0,100-penalty);
 const critical=findings.some(x=>x.severity==="critical"),high=findings.some(x=>x.severity==="high");
 const status=critical?"blocked":high||score<75?"needs-review":"review-ready";
 const priority={critical:0,high:1,medium:2,low:3};
 findings.sort((a,b)=>priority[a.severity]-priority[b.severity]||a.path.localeCompare(b.path));
 return {valid:true,status,score,findings,summary:{filesReviewed:sandbox.files.length,totalFindings:findings.length,critical:findings.filter(x=>x.severity==="critical").length,high:findings.filter(x=>x.severity==="high").length,medium:findings.filter(x=>x.severity==="medium").length,low:findings.filter(x=>x.severity==="low").length},reviewPolicy:"heuristic review only; human approval required",limitations:["เป็น rule-based static review ไม่ใช่ AI semantic proof หรือ AST analysis","ไม่ execute code และไม่ยืนยัน runtime behavior","การไม่พบ finding ไม่ได้ยืนยันว่าไม่มี bug","review-ready หมายถึงพร้อมส่งให้คนตรวจ ไม่ใช่อนุมัติหรือ merge อัตโนมัติ"]};
}
export function formatCodeReview(r){
 if(!r)return "ยังไม่มี Code Review Report";
 if(!r.valid)return "CODE REVIEW: BLOCKED · "+r.summary;
 const out=["AI CODE REVIEW INTELLIGENCE","Status: "+r.status.toUpperCase()+" · Score: "+r.score+"/100","Files reviewed: "+r.summary.filesReviewed+" · Findings: "+r.summary.totalFindings];
 for(const f of r.findings)out.push("- ["+f.severity.toUpperCase()+"] "+f.path+" · "+f.id+": "+f.message+(f.evidence?" ("+f.evidence+")":""));
 if(!r.findings.length)out.push("ไม่พบประเด็นตามกฎ review ที่เปิดใช้");
 out.push("Policy: "+r.reviewPolicy,"Limitations: "+r.limitations.join(" | "));
 return out.join("\n");
}
