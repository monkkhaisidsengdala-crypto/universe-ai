const ALLOWED = new Set(["success","failure","cancelled","timed_out","action_required","neutral","skipped"]);
export function summarizeSecurityRun(run) {
  if (!run || typeof run !== "object") return { state: "unknown", label: "ยังไม่มีข้อมูล", conclusion: null, url: "" };
  const status = String(run.status || "unknown");
  const raw = run.conclusion == null ? null : String(run.conclusion);
  const conclusion = ALLOWED.has(raw) ? raw : null;
  if (status !== "completed") return { state: "pending", label: "กำลังทำงาน", conclusion, url: safeUrl(run.html_url) };
  if (conclusion === "success") return { state: "success", label: "ผ่าน", conclusion, url: safeUrl(run.html_url) };
  if (conclusion === "failure" || conclusion === "timed_out" || conclusion === "action_required") return { state: "failure", label: "ต้องตรวจสอบ", conclusion, url: safeUrl(run.html_url) };
  if (conclusion === "cancelled" || conclusion === "skipped" || conclusion === "neutral") return { state: "incomplete", label: "ยังสรุปผลความปลอดภัยไม่ได้", conclusion, url: safeUrl(run.html_url) };
  return { state: "unknown", label: "ไม่ทราบผล", conclusion, url: safeUrl(run.html_url) };
}
function safeUrl(value) { return typeof value === "string" && value.startsWith("https://github.com/") ? value : ""; }
export function buildSecurityPosture({ auditRun = null, lockfilePresent = false, checkedAt = "" } = {}) {
  const audit = summarizeSecurityRun(auditRun);
  const items = [
    { id: "npm-audit", label: "Dependency advisory audit", state: audit.state, detail: auditRun ? audit.label || audit.label : "ยังไม่มีผล Workflow", url: audit.url },
    { id: "lockfile", label: "Reproducible dependency lock", state: lockfilePresent ? "success" : "attention", detail: lockfilePresent ? "พบ package-lock.json บน main" : "ยังไม่พบ package-lock.json ที่ commit ใน main" },
    { id: "license", label: "License review", state: lockfilePresent ? "manual" : "blocked", detail: lockfilePresent ? "ต้องอ่าน metadata และให้มนุษย์ทบทวน License" : "รอ lockfile ก่อนเริ่มตรวจ" },
    { id: "code-review", label: "Static patch review", state: "manual", detail: "ตรวจได้เมื่อมี Patch และต้องทบทวนผล heuristic ด้วยคน" }
  ];
  const hasFailure = items.some(item => item.state === "failure");
  const hasAttention = items.some(item => ["attention","blocked","unknown","incomplete"].includes(item.state));
  return { verdict: hasFailure ? "review-required" : hasAttention ? "incomplete" : "human-review", items, checkedAt: String(checkedAt || "") };
}
