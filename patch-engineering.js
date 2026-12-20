(() => {
 const button=document.getElementById("runPatchEngineering"),input=document.getElementById("patchInput"),output=document.getElementById("patchEngineeringOutput"),status=document.getElementById("patchEngineeringStatus");
 if(!button||!input||!output||!status)return;
 button.addEventListener("click",async()=>{
  button.disabled=true;status.textContent="กำลังตรวจ Patch และวิเคราะห์ Dependencies…";output.textContent="กำลังโหลด source inventory จาก GitHub main…";
  try{
   const repo="monkkhaisidsengdala-crypto/universe-ai";
   const treeResponse=await fetch("https://api.github.com/repos/"+repo+"/git/trees/main?recursive=1",{cache:"no-store"});
   if(!treeResponse.ok)throw new Error("GitHub API HTTP "+treeResponse.status);
   const tree=await treeResponse.json(),paths=(tree.tree||[]).filter(x=>x.type==="blob").map(x=>x.path);
   const candidates=paths.filter(p=>/\.(?:js|mjs|cjs)$/.test(p)).slice(0,200);
   const sources=[];
   for(let i=0;i<candidates.length;i+=8){
    const batch=await Promise.all(candidates.slice(i,i+8).map(async path=>{try{const r=await fetch("https://raw.githubusercontent.com/"+repo+"/main/"+path,{cache:"no-store"});return r.ok?{path,content:(await r.text()).slice(0,300000)}:null;}catch{return null;}}));
    sources.push(...batch.filter(Boolean));
   }
   const {runPatchEngineeringPipeline,formatPatchEngineeringPipeline}=await import("./patch-engineering-core.js");
   const report=runPatchEngineeringPipeline(input.value,sources);
   output.textContent=formatPatchEngineeringPipeline(report)+"\n\n"+(report.sandboxSummary||"Sandbox unavailable")+"\n\n"+(report.qualitySummary||"Quality unavailable");
   status.textContent=report.valid?"วิเคราะห์แล้ว · "+report.validation.fileCount+" files · "+report.regression.selectedTests.length+" tests selected":"หยุด · Patch ไม่ผ่าน validation";
  }catch(e){output.textContent="Pipeline error: "+(e.message||e);status.textContent="เกิดข้อผิดพลาด";}
  finally{button.disabled=false;}
 });
})();
