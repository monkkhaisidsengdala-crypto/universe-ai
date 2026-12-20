const MAX_ITEMS = 50;

function safeList(value) {
  return Array.isArray(value) ? [...new Set(value.map(item => String(item)).filter(item => item.length <= 240))].slice(0, MAX_ITEMS) : [];
}

function categoryFor(path) {
  const value = String(path || "").toLowerCase();
  if (/security|auth|permission|token/.test(value)) return "security";
  if (/worker|api|route|handler/.test(value)) return "api";
  if (/migration|database|storage|memory|\.sql$/.test(value)) return "data";
  if (/prompt|agent|skill|plugin|model|learning/.test(value)) return "ai";
  if (/\.html$|\.css$|frontend|ui|component/.test(value)) return "ui";
  if (/\.github\/workflows|package\.json|lock/.test(value)) return "delivery";
  return "general";
}

const ADVICE = {
  security: ["ตรวจ authorization ทั้งกรณีอนุญาตและปฏิเสธ", "ตรวจ input ที่ไม่ถูกต้องและการปกปิด secrets", "ให้ผู้ตรวจทานมนุษย์ตรวจผลกระทบด้านสิทธิ์"],
  api: ["ตรวจ request/response schema และ HTTP status", "ทดสอบ timeout, upstream failure และ malformed input"],
  data: ["ตรวจ migration บนฐานข้อมูลทดสอบและความเข้ากันได้ย้อนหลัง", "ทดสอบ transaction, duplicate request และ persistence failure"],
  ai: ["ทดสอบ prompt injection, context boundary และ output ที่ไม่เป็นไปตาม schema", "ตรวจ source attribution และกรณีไม่มีหลักฐาน"],
  ui: ["ทดสอบ mobile viewport, keyboard interaction และ accessibility", "ตรวจ empty, loading และ error states"],
  delivery: ["ตรวจ workflow permissions และ dependency provenance", "ยืนยัน build artifact และขั้นตอน release แยกจาก test"],
  general: ["แยกสาเหตุด้วย test ที่เล็กที่สุดก่อนแก้", "เพิ่ม regression test ที่ทำซ้ำ failure ได้"]
};

export function analyzeTestFailure({ execution = {}, changedFiles = [], impactedDependents = [] } = {}) {
  const changed = safeList(changedFiles);
  const dependents = safeList(impactedDependents);
  const selected = safeList(execution.selectedTests);
  const failedStages = [];
  if (execution.selectedStatus === "failed") failedStages.push("selected-regression");
  if (execution.fullSuiteStatus === "failed") failedStages.push("full-suite");
  const failed = execution.status === "failed" || failedStages.length > 0;
  const candidateFiles = [...new Set([...changed, ...dependents])];
  const categories = [...new Set(candidateFiles.map(categoryFor))];
  const recommendations = [...new Set(categories.flatMap(category => ADVICE[category] || ADVICE.general))].slice(0, 12);
  if (!failed) {
    return {
      schemaVersion: 1,
      status: execution.status === "passed" ? "no-failure-detected" : "insufficient-evidence",
      failedStages,
      selectedTests: selected,
      affectedFiles: candidateFiles.slice(0, MAX_ITEMS),
      likelyAreas: categories,
      recommendations: execution.status === "passed" ? ["ไม่พบ test failure ใน execution report นี้; ยังต้องตรวจผลเชิงพฤติกรรมและ review ด้วยมนุษย์"] : ["รอผลการรันทดสอบที่สมบูรณ์ก่อนสรุปสาเหตุ"]
    };
  }
  return {
    schemaVersion: 1,
    status: "failure-needs-triage",
    failedStages,
    selectedTests: selected,
    affectedFiles: candidateFiles.slice(0, MAX_ITEMS),
    likelyAreas: categories,
    recommendations
  };
}
