const safe=v=>String(v??"").replace(/[\u0000-\u001f\u007f]/g," ").slice(0,220);
export function assessArchitectureRisks(flow,sources=[],repositoryPaths=[]){
 const records=Array.isArray(sources)?sources.slice(0,100):[],paths=Array.isArray(repositoryPaths)?repositoryPaths.slice(0,2000):[],risks=[];
 const add=(id,severity,title,detail,evidence=[])=>risks.push({id,severity,title,detail,evidence:evidence.slice(0,4).map(safe)});
 for(const c of flow?.unmatchedClients||[])add("unmatched-api","high","Client API ยังจับคู่ Worker Route ไม่ได้",c.path+" ถูกเรียกจาก "+c.file+" แต่ไม่พบ route ที่ตรงกัน",[c.file+":"+c.line]);
 const db=records.filter(x=>/env\.DB|\.prepare\s*\(/.test(x.content||""));
 for(const item of db){const src=item.content||"";if(!/(?:if\s*\(\s*!\s*env\.DB|if\s*\(\s*env\.DB\s*\))/.test(src))add("database-guard-unverified","medium","ไม่พบการตรวจ D1 binding ในไฟล์ที่สแกน","พบการใช้ฐานข้อมูลใน "+item.path+" แต่ไม่พบ guard ตรวจ env.DB ในไฟล์เดียวกัน",[item.path]);}
 if(db.length&&!paths.some(p=>/(^|\/)migrations?\/.*\.sql$/i.test(p)))add("database-migrations-unverified","medium","ยังไม่พบไฟล์ SQL migration ใน inventory","มีหลักฐานการใช้ D1/SQL แต่ไม่พบ migration .sql ในรายการไฟล์ที่ได้รับ");
 for(const item of records){const src=item.content||"";if(/fetch\s*\(\s*["']https?:\/\//.test(src)&&!/AbortSignal\.timeout|AbortController|signal\s*:/.test(src))add("upstream-timeout-unverified","low","Timeout ของ upstream ยังไม่ชัดเจน","พบ external fetch ใน "+item.path+" แต่ไม่พบ timeout/signal ใน source ที่สแกน",[item.path]);}
 if(!risks.length)add("no-static-findings","info","ไม่พบความเสี่ยงตามกฎที่เปิดใช้","ผลนี้ไม่ใช่การรับรองความปลอดภัย และอาจมีประเด็นที่ static scan ตรวจไม่พบ");
 const order={high:0,medium:1,low:2,info:3};risks.sort((a,b)=>order[a.severity]-order[b.severity]);
 const score=risks.reduce((n,r)=>n+({high:25,medium:10,low:3,info:0}[r.severity]||0),0);
 return {schemaVersion:1,score:Math.min(100,score),counts:{high:risks.filter(x=>x.severity==="high").length,medium:risks.filter(x=>x.severity==="medium").length,low:risks.filter(x=>x.severity==="low").length,info:risks.filter(x=>x.severity==="info").length},risks:risks.slice(0,40),limitations:["เป็น static heuristic จาก source ที่โหลดได้เท่านั้น","ไม่รันโค้ด ไม่ตรวจ runtime configuration หรือ Cloudflare secrets","ผลไม่ใช่ penetration test หรือ security certification"]};
}
export function formatArchitectureRisks(r){if(!r)return "ยังไม่มี Risk Report";const lines=["ARCHITECTURE RISK INTELLIGENCE · STATIC REVIEW","Risk points: "+r.score+" · High "+r.counts.high+" · Medium "+r.counts.medium+" · Low "+r.counts.low];for(const x of r.risks)lines.push("- ["+x.severity.toUpperCase()+"] "+x.title+": "+x.detail+(x.evidence.length?" · "+x.evidence.join(", "):""));lines.push("Limitations: "+r.limitations.join(" | "));return lines.join("\n");}
