const SECRET_RULES=[{id:"private-key",pattern:/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/},{id:"google-api-key",pattern:/AIza[0-9A-Za-z_-]{35}/},{id:"github-token",pattern:/gh[pousr]_[A-Za-z0-9_]{30,}/},{id:"credential-assignment",pattern:/\b(?:api[_-]?key|secret|password|access[_-]?token)\b\s*[:=]\s*["'][^"']{12,}["']/i}];
const RISK_RULES=[
 {id:"dynamic-code",pattern:/\b(?:eval|new Function)\s*\(/,severity:"high",message:"พบการประเมินโค้ดแบบ dynamic"},
 {id:"unsafe-html",pattern:/\.innerHTML\s*=/,severity:"medium",message:"พบการกำหนด innerHTML; ตรวจการ escape ข้อมูล"},
 {id:"shell-execution",pattern:/\b(?:exec|execSync|spawn|spawnSync)\s*\(/,severity:"high",message:"พบการเรียก process execution API"},
 {id:"weak-random",pattern:/\bMath\.random\s*\(/,severity:"low",message:"Math.random ไม่เหมาะกับ token หรือ secret"},
 {id:"disabled-tls",pattern:/\brejectUnauthorized\s*:\s*false/,severity:"high",message:"พบการปิด TLS certificate verification"},
 {id:"sql-interpolation",pattern:/\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^;\n]*\$\{/,severity:"medium",message:"อาจมี SQL interpolation; ตรวจใช้ parameter binding"}
];
export function analyzePatchQuality(sandbox){
 if(!sandbox?.valid||!Array.isArray(sandbox.files))return {valid:false,score:null,grade:"blocked",findings:[],checks:[],limitations:["ไม่มีผลจำลอง Patch ที่ผ่าน validation"]};
 const findings=[],checks=[];
 for(const file of sandbox.files){
  const before=String(file.beforeContent??""),after=String(file.changedContent??"");
  for(const rule of SECRET_RULES)if(rule.pattern.test(after))findings.push({id:rule.id,severity:"critical",path:file.path,message:"พบรูปแบบที่อาจเป็น secret ในเนื้อหาหลังแก้ไข"});
  for(const rule of RISK_RULES){const prior=rule.pattern.test(before),next=rule.pattern.test(after);if(next&&!prior)findings.push({id:rule.id,severity:rule.severity,path:file.path,message:rule.message});}
  if(!after.trim())findings.push({id:"empty-source",severity:"medium",path:file.path,message:"เนื้อหาไฟล์หลังจำลองว่างเปล่า"});
  checks.push({path:file.path,nonEmpty:!!after.trim(),changed:file.changedLines>0,bytesWithinLimit:after.length<=300000});
 }
 const weights={critical:35,high:20,medium:10,low:4};let penalty=0;
 for(const f of findings)penalty+=weights[f.severity]||0;
 const score=Math.max(0,100-penalty);
 const grade=score>=90?"good":score>=70?"review":"high-risk";
 return {valid:true,score,grade,findings,checks,summary:{files:checks.length,findings:findings.length,critical:findings.filter(x=>x.severity==="critical").length,high:findings.filter(x=>x.severity==="high").length,medium:findings.filter(x=>x.severity==="medium").length,low:findings.filter(x=>x.severity==="low").length},limitations:["เป็น static heuristic ไม่ใช่ SAST หรือ security certification","ไม่ได้ parse AST หรือ execute code","ไม่มี runtime, integration หรือ browser tests","การไม่พบ finding ไม่ได้ยืนยันว่าโค้ดปลอดภัย"]};
}
export function formatPatchQuality(r){if(!r)return "ยังไม่มี Quality Report";if(!r.valid)return "PATCH QUALITY: BLOCKED";const out=["PATCH QUALITY INTELLIGENCE","Score: "+r.score+"/100 · "+r.grade.toUpperCase(),"Files checked: "+r.summary.files+" · findings: "+r.summary.findings];for(const f of r.findings)out.push("- ["+f.severity.toUpperCase()+"] "+f.path+" · "+f.id+": "+f.message);if(!r.findings.length)out.push("ไม่พบ pattern เสี่ยงตามกฎที่เปิดใช้");out.push("Limitations: "+r.limitations.join(" | "));return out.join("\n");}
