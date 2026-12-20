import {validateUnifiedPatch} from "./developer-patch-core.js";
const MAX_SOURCE_FILES=200,MAX_SOURCE_SIZE=300000,MAX_PATCH_LINES=1200;
export function simulatePatchInMemory(patch,sources=[]){
 const validation=validateUnifiedPatch(patch);
 if(!validation.valid)return {valid:false,stage:"validation",errors:validation.errors,files:[],policy:"no execution; no filesystem writes"};
 const inventory=new Map((Array.isArray(sources)?sources.slice(0,MAX_SOURCE_FILES):[]).filter(x=>x&&typeof x.path==="string"&&typeof x.content==="string"&&x.content.length<=MAX_SOURCE_SIZE).map(x=>[x.path,x.content]));
 const sections=String(patch).split(/^diff --git /m).slice(1),files=[];
 for(const section of sections){
  const header=section.split("\n",1)[0],match=header.match(/^a\/(.+) b\/(.+)$/),path=match?.[1];
  if(!path||!inventory.has(path))return {valid:false,stage:"source-match",errors:["ไม่พบ source ต้นฉบับใน inventory: "+(path||"unknown")],files,policy:"no execution; no filesystem writes"};
  const original=inventory.get(path),lines=original.split("\n"),out=[];let cursor=0,changed=0,added=0,removed=0,hunks=0;
  const rows=section.split("\n");let i=0;
  while(i<rows.length&&!rows[i].startsWith("@@ "))i++;
  while(i<rows.length){
   const hm=rows[i].match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
   if(!hm){i++;continue;}
   hunks++;const start=Math.max(0,Number(hm[1])-1);
   if(start<cursor||start>lines.length)return {valid:false,stage:"hunk-position",errors:["ตำแหน่ง hunk อยู่นอก source: "+path],files,policy:"no execution; no filesystem writes"};
   out.push(...lines.slice(cursor,start));cursor=start;i++;
   while(i<rows.length&&!rows[i].startsWith("@@ ")&&!rows[i].startsWith("diff --git ")){
    const row=rows[i++];
    if(row.startsWith("\\ No newline"))continue;
    if(row.startsWith(" ")){if(lines[cursor]!==row.slice(1))return {valid:false,stage:"context-mismatch",errors:["Context ไม่ตรงกับ source ที่โหลด: "+path],files,policy:"no execution; no filesystem writes"};out.push(lines[cursor++]);}
    else if(row.startsWith("-")){if(lines[cursor]!==row.slice(1))return {valid:false,stage:"delete-mismatch",errors:["บรรทัดที่จะลบไม่ตรงกับ source: "+path],files,policy:"no execution; no filesystem writes"};cursor++;removed++;changed++;}
    else if(row.startsWith("+")){out.push(row.slice(1));added++;changed++;}
    else if(row==="")continue;
    else return {valid:false,stage:"invalid-hunk",errors:["พบ hunk row ที่ไม่รองรับ: "+path],files,policy:"no execution; no filesystem writes"};
    if(added+removed>MAX_PATCH_LINES)return {valid:false,stage:"size-limit",errors:["Patch เกินขีดจำกัดบรรทัด"],files,policy:"no execution; no filesystem writes"};
   }
  }
  out.push(...lines.slice(cursor));const after=out.join("\n");
  files.push({path,valid:true,beforeContent:original,beforeBytes:original.length,afterBytes:after.length,addedLines:added,removedLines:removed,changedLines:changed,hunks,changedContent:after});
 }
 return {valid:true,stage:"simulated",files,summary:{fileCount:files.length,addedLines:files.reduce((n,x)=>n+x.addedLines,0),removedLines:files.reduce((n,x)=>n+x.removedLines,0),changedFiles:files.filter(x=>x.changedLines).length},policy:"in-memory simulation only; no code execution, filesystem writes, commits, or deployment"};
}
export function formatPatchSandboxReport(r){if(!r)return "ยังไม่มี Sandbox Report";const out=["PATCH SANDBOX · IN-MEMORY SIMULATION","Status: "+r.stage];if(!r.valid)out.push(...(r.errors||[]).map(x=>"- "+x));else{out.push("Files: "+r.summary.fileCount+" · changed "+r.summary.changedFiles,"Added: "+r.summary.addedLines+" · removed: "+r.summary.removedLines);for(const f of r.files)out.push("- "+f.path+" · +"+f.addedLines+" / -"+f.removedLines+" · "+f.beforeBytes+" → "+f.afterBytes+" bytes");}out.push("Policy: "+r.policy);return out.join("\n");}
