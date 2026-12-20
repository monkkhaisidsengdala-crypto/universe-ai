const MAX_JOBS = 20;
const MAX_STEPS = 20;
const MAX_LABEL = 160;

function label(value) {
  return String(value || "").replace(/[\\u0000-\\u001f\\u007f]/g, " ").replace(/\\s+/g, " ").trim().slice(0, MAX_LABEL) || "ไม่ระบุ";
}

function classifyStep(name) {
  const value = String(name || "").toLowerCase();
  if (/test|regression|quality|lint|type.?check/.test(value)) return { category: "test-or-quality-check", guidance: "ตรวจผลคำสั่งทดสอบ, assertion และไฟล์ทดสอบที่เกี่ยวข้อง" };
  if (/dependenc|npm|audit|install|lockfile/.test(value)) return { category: "dependency-or-audit", guidance: "ตรวจ dependency resolution, audit output และ lockfile โดยไม่ติดตั้งหรือเปลี่ยน dependency เอง" };
  if (/checkout|setup|node|runtime/.test(value)) return { category: "runner-or-environment", guidance: "ตรวจการ checkout, เวอร์ชัน runtime และ environment ของ runner" };
  if (/upload|artifact|publish|deploy/.test(value)) return { category: "artifact-or-publishing", guidance: "ตรวจสิทธิ์และผลลัพธ์ขั้นตอนสร้างหรือเผยแพร่ artifact" };
  return { category: "unclassified-step", guidance: "เปิด Job Logs และตรวจข้อความ error จริงก่อนจัดประเภท" };
}

export function analyzeFailedWorkflowJobs(jobs) {
  if (!Array.isArray(jobs)) return { status: "unavailable", failedJobs: [], limitations: ["ไม่มีข้อมูล jobs จาก GitHub Actions API"] };
  const failedJobs = jobs.filter(job => job && job.conclusion === "failure").slice(0, MAX_JOBS).map(job => {
    const steps = (Array.isArray(job.steps) ? job.steps : []).filter(step => step && step.conclusion === "failure").slice(0, MAX_STEPS).map(step => {
      const name = label(step.name);
      const classification = classifyStep(name);
      return { name, number: Number.isInteger(step.number) ? step.number : null, ...classification };
    });
    const categories = [...new Set(steps.map(step => step.category))];
    return {
      name: label(job.name),
      jobId: Number.isInteger(job.id) && job.id > 0 ? job.id : null,
      url: typeof job.html_url === "string" && /^https:\\/\\/github\\.com\\//.test(job.html_url) ? job.html_url : "",
      failedSteps: steps,
      categories,
      status: steps.length ? "step-failure-reported" : "job-failed-step-details-unavailable"
    };
  });
  return {
    status: failedJobs.length ? "failure-clues-available" : "no-failed-jobs-reported",
    failedJobs,
    limitations: [
      "จัดประเภทจากชื่อ Step และสถานะที่ GitHub Actions API รายงานเท่านั้น ไม่ได้อ่าน raw job logs",
      "หมวดหมู่เป็นแนวทางตรวจสอบ ไม่ใช่ Root Cause ที่ยืนยันแล้ว",
      "ต้องเปิด Job Logs และให้มนุษย์ตรวจสอบก่อนแก้ไขหรืออนุมัติโค้ด"
    ]
  };
}
