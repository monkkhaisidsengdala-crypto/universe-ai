export const MAX_DEVELOPMENT_LESSONS = 50;
const clean = (v,n) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,n);
const norm = v => clean(v,1200).toLowerCase().replace(/\s+/g," ");
export function createDevelopmentMemory(input={}) {
 const value = input && typeof input === "object" ? input : {};
 const source=Array.isArray(value.lessons)?value.lessons.slice(-MAX_DEVELOPMENT_LESSONS):[];
 return {schemaVersion:1,lessons:source.filter(x=>x&&typeof x==="object").map(x=>({id:clean(x.id,80),title:clean(x.title,120),lesson:clean(x.lesson,1200),stage:clean(x.stage,40),tags:Array.isArray(x.tags)?x.tags.map(t=>clean(t,30)).filter(Boolean).slice(0,8):[],status:["pending","approved","rejected"].includes(x.status)?x.status:"pending",createdAt:clean(x.createdAt,40),reviewedAt:clean(x.reviewedAt,40)})).filter(x=>x.id&&x.title&&x.lesson)};
}
export function proposeDevelopmentLesson(memory,{id,title,lesson,stage="general",tags=[],createdAt=new Date().toISOString()}={}) {
 const current=createDevelopmentMemory(memory),t=clean(title,120),l=clean(lesson,1200);
 if(t.length<4||l.length<12)return {valid:false,reason:"กรุณาระบุหัวข้ออย่างน้อย 4 ตัวอักษรและบทเรียนอย่างน้อย 12 ตัวอักษร"};
 const fp=norm(t)+"|"+norm(l);
 if(current.lessons.some(x=>norm(x.title)+"|"+norm(x.lesson)===fp))return {valid:false,reason:"มีบทเรียนเนื้อหาเดียวกันอยู่แล้ว"};
 if(current.lessons.length>=MAX_DEVELOPMENT_LESSONS)current.lessons.shift();
 const entry={id:clean(id||("lesson-"+clean(createdAt,40).replace(/[^A-Za-z0-9]/g,"").slice(-20)+"-"+current.lessons.length),80),title:t,lesson:l,stage:clean(stage,40)||"general",tags:Array.isArray(tags)?[...new Set(tags.map(x=>clean(x,30).toLowerCase()).filter(Boolean))].slice(0,8):[],status:"pending",createdAt:clean(createdAt,40),reviewedAt:""};
 current.lessons.push(entry);return {valid:true,memory:current,entry};
}
export function reviewDevelopmentLesson(memory,id,decision,reviewedAt=new Date().toISOString()) {
 const current=createDevelopmentMemory(memory);if(!["approve","reject"].includes(decision))return {valid:false,reason:"คำสั่งอนุมัติไม่ถูกต้อง"};
 const i=current.lessons.findIndex(x=>x.id===id&&x.status==="pending");if(i<0)return {valid:false,reason:"ไม่พบบทเรียนที่รออนุมัติ"};
 current.lessons[i]={...current.lessons[i],status:decision==="approve"?"approved":"rejected",reviewedAt:clean(reviewedAt,40)};
 return {valid:true,memory:current,entry:current.lessons[i]};
}
export function searchApprovedDevelopmentLessons(memory,query,limit=8) {
 const terms=norm(query).split(/[^a-z0-9ก-๙]+/i).filter(x=>x.length>1).slice(0,20);if(!terms.length)return [];
 return createDevelopmentMemory(memory).lessons.filter(x=>x.status==="approved").map(x=>{const hay=norm([x.title,x.lesson,x.stage,...x.tags].join(" ")),matched=terms.filter(t=>hay.includes(t));return {...x,relevance:matched.length/terms.length,matchedTerms:matched};}).filter(x=>x.matchedTerms.length).sort((a,b)=>b.relevance-a.relevance||b.createdAt.localeCompare(a.createdAt)).slice(0,Math.max(1,Math.min(20,Number(limit)||8)));
}
export function summarizeDevelopmentMemory(memory) {const a=createDevelopmentMemory(memory).lessons;return {total:a.length,pending:a.filter(x=>x.status==="pending").length,approved:a.filter(x=>x.status==="approved").length,rejected:a.filter(x=>x.status==="rejected").length};}

export function createDevelopmentLessonFromRecovery(memory, failureEntry, {
  id, createdAt = new Date().toISOString()
} = {}) {
  const assessment = failureEntry?.recoveryAssessment;
  if (!failureEntry || failureEntry.reviewStatus !== "approved"
    || !assessment || assessment.reviewStatus !== "approved") {
    return { valid: false, reason: "ต้องอนุมัติทั้งประวัติความล้มเหลวและผลประเมินหลังแก้ไขก่อน" };
  }
  if (!["recovered", "persistent", "uncertain"].includes(assessment.outcome)) {
    return { valid: false, reason: "ผลประเมินหลังแก้ไขไม่ถูกต้อง" };
  }
  const evidence = clean(assessment.evidence, 500);
  if (evidence.length < 8) return { valid: false, reason: "หลักฐานผลประเมินไม่เพียงพอ" };
  const outcomeLabel = assessment.outcome === "recovered" ? "แก้ไขแล้วตามการประเมิน" :
    assessment.outcome === "persistent" ? "ปัญหายังคงอยู่ตามการประเมิน" : "ผลการแก้ไขยังไม่แน่ชัด";
  const title = "ผลทบทวน: " + clean(failureEntry.failedTaskTitle || failureEntry.failureCategory || "งานพัฒนา", 80);
  const lesson = [
    "ผลประเมินโดยมนุษย์: " + outcomeLabel,
    "หมวดปัญหา: " + clean(failureEntry.failureCategory, 40),
    "หลักฐานที่ผู้ประเมินบันทึก: " + evidence,
    assessment.commitSha ? "Commit ที่อ้างอิง: " + clean(assessment.commitSha, 40) : ""
  ].filter(Boolean).join(" | ");
  return proposeDevelopmentLesson(memory, {
    id, title, lesson, stage: "adaptive-recovery",
    tags: ["adaptive-recovery", assessment.outcome, clean(failureEntry.failureCategory, 30)],
    createdAt
  });
}
