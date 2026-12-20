const clean=(v,n=240)=>String(v??"").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,n);
const uniq=xs=>[...new Set(xs)];
const lineOf=(s,i)=>s.slice(0,i).split("\n").length;
export function traceArchitectureFlows(sources=[]){
 const records=sources.filter(x=>x&&typeof x.path==="string"&&typeof x.content==="string").slice(0,100);
 const clients=[],routes=[],upstreams=[],stores=[],events=[];
 for(const item of records){
  const path=item.path,source=item.content.slice(0,300000);let m;
  const cr=/(?:fetch\s*\(\s*["'`](https?:\/\/[^"'`]+|\/api\/[^"'`]+)["'`]|(?:API_URL|API)\s*=\s*["'`](https?:\/\/[^"'`]+)["'`])/g;
  while((m=cr.exec(source))&&clients.length<100){const raw=m[1]||m[2];let u;try{u=new URL(raw,"https://local.invalid");}catch{continue;}clients.push({file:path,line:lineOf(source,m.index),path:u.pathname,host:u.host==="local.invalid"?"relative":u.host,method:/method\s*:\s*["']POST/i.test(source.slice(m.index,m.index+600))?"POST":"GET/unknown"});}
  const rr=/url\.pathname\s*===?\s*["'`]([^"'`]+)["'`]\s*&&\s*request\.method\s*===?\s*["'`](GET|POST|PUT|DELETE)["'`]/g;
  while((m=rr.exec(source))&&routes.length<100)routes.push({file:path,line:lineOf(source,m.index),path:m[1],method:m[2]});
  const ur=/fetch\s*\(\s*["'`](https?:\/\/[^"'`]+)["'`]/g;
  while((m=ur.exec(source))&&upstreams.length<40){try{const u=new URL(m[1]);upstreams.push({file:path,line:lineOf(source,m.index),host:u.host,path:u.pathname});}catch{}}
  if(/env\.DB|DB\.prepare|\.prepare\s*\(\s*["'`](?:SELECT|INSERT|UPDATE|DELETE)/i.test(source))stores.push({file:path,kind:"D1/SQL"});
  if(/GEMINI_API_KEY|generateContent/i.test(source))upstreams.push({file:path,host:"generativelanguage.googleapis.com",path:"/v1beta/models/*:generateContent",kind:"AI model"});
  const er=/(?:dispatchEvent\s*\(\s*new CustomEvent|addEventListener)\s*\(\s*["'`](universe:[^"'`]+)["'`]/g;
  while((m=er.exec(source))&&events.length<80)events.push({file:path,line:lineOf(source,m.index),name:m[1]});
 }
 const matched=[],unmatched=[];
 for(const c of clients){const hit=routes.filter(r=>r.path===c.path&&(!c.method.startsWith("POST")||r.method==="POST"));if(hit.length)for(const r of hit)matched.push({client:c,worker:r});else unmatched.push(c);}
 const flows=matched.map(x=>({label:x.client.path+" · "+x.client.method,from:x.client.file,to:x.worker.file,downstream:uniq([...(upstreams.some(y=>y.host==="generativelanguage.googleapis.com")?["Gemini API evidence"]:[]),...(stores.length?["D1/SQL evidence"]:[])]),evidence:[x.client.file+":"+x.client.line,x.worker.file+":"+x.worker.line]}));
 const warnings=[];if(!clients.length)warnings.push("ไม่พบ client HTTP calls");if(!routes.length)warnings.push("ไม่พบ Worker route declarations");if(unmatched.length)warnings.push("มี "+unmatched.length+" client API calls ที่จับคู่ route ไม่ได้");if(records.length<5)warnings.push("source subset มีขนาดเล็ก; แผนผังเป็น partial evidence");
 return {valid:records.length>0,clientCalls:clients.length,workerRoutes:routes.length,matchedRoutes:matched.length,unmatchedClients:unmatched.slice(0,20),flows:flows.slice(0,30),upstreams:uniq(upstreams.map(x=>x.host)).slice(0,20),stores,events:events.slice(0,30),warnings};
}
export function formatArchitectureFlows(r){if(!r?.valid)return "ยังไม่มี source สำหรับ trace data flow";const lines=["DATA-FLOW TRACE · EVIDENCE BASED","Client calls: "+r.clientCalls+" · Worker routes: "+r.workerRoutes+" · matched: "+r.matchedRoutes];for(const f of r.flows)lines.push("- "+f.label+" : "+f.from+" → "+f.to+" → "+(f.downstream.join(" → ")||"ไม่พบ downstream evidence"));if(!r.flows.length)lines.push("- ยังจับคู่เส้นทาง Client → Worker ไม่ได้");lines.push("External services: "+(r.upstreams.join(", ")||"ไม่พบ"),"Data stores: "+(r.stores.map(x=>x.kind+" @ "+x.file).join(", ")||"ไม่พบ"),"Application events: "+(r.events.map(x=>x.name).slice(0,12).join(", ")||"ไม่พบ"),"Warnings: "+(r.warnings.join(" | ")||"none"),"หมายเหตุ: เป็น static analysis ไม่ยืนยัน runtime execution หรือทุก data path");return lines.join("\n");}
