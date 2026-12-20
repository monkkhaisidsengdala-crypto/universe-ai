import { buildArchitectureMap, formatArchitectureMap } from "./architecture-map-core.js";
import { traceArchitectureFlows, formatArchitectureFlows } from "./architecture-flow-core.js";
import { assessArchitectureRisks, formatArchitectureRisks } from "./architecture-risk-core.js";
import { buildArchitectureFixPlan, formatArchitectureFixPlan } from "./architecture-fix-plan-core.js";
(() => {
  const button=document.getElementById("architectureMapRun"),output=document.getElementById("architectureMapOutput"),status=document.getElementById("architectureMapStatus");
  if(!button||!output||!status)return;
  const repo="monkkhaisidsengdala-crypto/universe-ai";
  button.addEventListener("click",async()=>{
    button.disabled=true;status.textContent="กำลังอ่านโครงสร้าง Repository…";output.textContent="กำลังสร้างแผนผัง…";
    try{
      const response=await fetch("https://api.github.com/repos/"+repo+"/git/trees/main?recursive=1",{cache:"no-store"});
      if(!response.ok)throw new Error("GitHub API HTTP "+response.status);
      const data=await response.json(),paths=(data.tree||[]).filter(x=>x.type==="blob").map(x=>x.path).slice(0,2000);
      const candidates=paths.filter(p=>/\.(?:html|js|mjs|cjs)$/.test(p)).filter(p=>(p==="index.html"||/(worker|core|agent|memory|learning|orchestrator|plugin|skill|api|security|dependency|review|command-center|task-manager)/i.test(p))).slice(0,80);
      const sources=[];
      for(let i=0;i<candidates.length;i+=8){
        const batch=await Promise.all(candidates.slice(i,i+8).map(async path=>{
          try{const r=await fetch("https://raw.githubusercontent.com/"+repo+"/main/"+path,{cache:"no-store"});return r.ok?{path,content:(await r.text()).slice(0,18000)}:null;}catch{return null;}
        }));
        sources.push(...batch.filter(Boolean));
      }
      const report=buildArchitectureMap({repositoryPaths:paths,sources});
      const flow=traceArchitectureFlows(sources);
      const risks=assessArchitectureRisks(flow,sources,paths);
      const fixPlan=buildArchitectureFixPlan(risks,sources);
      output.textContent=formatArchitectureMap(report)+"\n\n"+formatArchitectureFlows(flow)+"\n\n"+formatArchitectureRisks(risks)+"\n\n"+formatArchitectureFixPlan(fixPlan);
      status.textContent="สำเร็จ · "+report.totalFiles+" files · "+flow.matchedRoutes+" API matched · "+risks.counts.high+" high / "+risks.counts.medium+" medium risks";
    }catch(error){output.textContent="สร้างแผนผังไม่สำเร็จ: "+(error.message||error);status.textContent="เกิดข้อผิดพลาด";}
    finally{button.disabled=false;}
  });
})();