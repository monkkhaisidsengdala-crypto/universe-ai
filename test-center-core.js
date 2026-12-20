export function summarizeWorkflowRun(run, jobs = []) {
  if (!run || typeof run !== "object") return null;
  const status = String(run.status || "unknown");
  const conclusion = run.conclusion == null ? null : String(run.conclusion);
  const allowed = new Set(["success", "failure", "cancelled", "skipped", "timed_out", "action_required", "neutral"]);
  const normalizedConclusion = allowed.has(conclusion) ? conclusion : null;
  return {
    id: Number.isFinite(Number(run.id)) ? Number(run.id) : null,
    name: String(run.name || run.display_title || "GitHub Actions"),
    status,
    conclusion: normalizedConclusion,
    branch: String(run.head_branch || ""),
    sha: String(run.head_sha || "").slice(0, 12),
    url: typeof run.html_url === "string" && run.html_url.startsWith("https://github.com/") ? run.html_url : "",
    createdAt: String(run.created_at || ""),
    updatedAt: String(run.updated_at || ""),
    jobs: Array.isArray(jobs) ? jobs.slice(0, 30).map(job => ({
      name: String(job.name || "Job"),
      status: String(job.status || "unknown"),
      conclusion: allowed.has(String(job.conclusion)) ? String(job.conclusion) : null
    })) : []
  };
}
export function workflowLabel(summary) {
  if (!summary) return "ยังไม่มีข้อมูล";
  if (summary.status !== "completed") return "กำลังทำงาน";
  if (summary.conclusion === "success") return "ผ่าน";
  if (summary.conclusion === "failure") return "ไม่ผ่าน";
  if (summary.conclusion === "cancelled") return "ยกเลิก";
  return "จบการทำงาน: " + (summary.conclusion || "ไม่ทราบผล");
}
