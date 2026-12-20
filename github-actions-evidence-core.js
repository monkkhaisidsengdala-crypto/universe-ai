const REQUIRED_VERSIONS = [22, 24];
const WORKFLOW_PATH = ".github/workflows/test.yml";
const SHA = /^[a-f0-9]{40}$/i;
function safeUrl(value) {
  try { const url = new URL(String(value || "")); return url.protocol === "https:" && url.hostname === "github.com" ? url.toString() : null; }
  catch { return null; }
}
export function normalizeGithubActionsEvidence({ run, jobs, expectedCommitSha, repository } = {}) {
  const errors = [];
  if (!run || typeof run !== "object") errors.push("missing-run");
  if (!Array.isArray(jobs)) errors.push("missing-jobs");
  if (!SHA.test(String(expectedCommitSha || ""))) errors.push("invalid-expected-commit-sha");
  if (errors.length) return invalid(errors);
  const headSha = String(run.head_sha || "").toLowerCase();
  if (!SHA.test(headSha)) errors.push("invalid-run-commit-sha");
  if (headSha !== String(expectedCommitSha).toLowerCase()) errors.push("commit-sha-mismatch");
  if (run.path !== WORKFLOW_PATH) errors.push("workflow-path-mismatch");
  if (repository && run.repository?.full_name !== repository) errors.push("repository-mismatch");
  if (!Number.isInteger(run.id) || run.id <= 0) errors.push("invalid-run-id");
  if (!Number.isInteger(run.run_attempt) || run.run_attempt < 1) errors.push("invalid-run-attempt");
  if (!safeUrl(run.html_url)) errors.push("invalid-run-url");
  if (run.status !== "completed") errors.push("run-not-completed");
  if (run.conclusion !== "success") errors.push("run-not-successful");
  if (!["push", "pull_request"].includes(run.event)) errors.push("unexpected-event");
  const normalizedJobs = [];
  for (const version of REQUIRED_VERSIONS) {
    const name = `Node.js ${version} quality and regression`;
    const matches = jobs.filter(job => job?.name === name);
    if (matches.length !== 1) { errors.push(matches.length ? `duplicate-job-node-${version}` : `missing-job-node-${version}`); continue; }
    const job = matches[0];
    normalizedJobs.push({ id: Number.isInteger(job.id) ? job.id : null, name, status: String(job.status || "unknown"),
      conclusion: String(job.conclusion || "unknown"), url: safeUrl(job.html_url) });
    if (!Number.isInteger(job.id) || job.id <= 0) errors.push(`invalid-job-id-node-${version}`);
    if (job.status !== "completed" || job.conclusion !== "success") errors.push(`job-not-successful-node-${version}`);
    if (!safeUrl(job.html_url)) errors.push(`invalid-job-url-node-${version}`);
  }
  return { schemaVersion: 1, status: errors.length ? "not-verified" : "verified-success",
    verified: errors.length === 0, approvalAllowed: false, evidenceSource: "github-actions-rest-api",
    repository: String(run.repository?.full_name || repository || ""), workflowPath: String(run.path || ""),
    workflowRunId: Number.isInteger(run.id) ? run.id : null, runAttempt: Number.isInteger(run.run_attempt) ? run.run_attempt : null,
    commitSha: headSha, runUrl: safeUrl(run.html_url), event: String(run.event || "unknown"),
    runStatus: String(run.status || "unknown"), runConclusion: String(run.conclusion || "unknown"),
    jobs: normalizedJobs, errors, limitations: [
      "ยืนยันความสอดคล้องของข้อมูล GitHub Actions API ที่ส่งเข้ามา ไม่ใช่การตรวจลายเซ็นเข้ารหัสของ artifact",
      "ต้องดึง run และ jobs จาก GitHub API ที่เชื่อถือได้ และจับคู่กับ commit SHA เดียวกัน",
      "ผล CI ผ่านไม่ใช่การอนุมัติโค้ดหรือใบรับรองความปลอดภัย"
    ] };
}
function invalid(errors) { return { schemaVersion: 1, status: "invalid-evidence", verified: false,
  approvalAllowed: false, evidenceSource: "github-actions-rest-api", jobs: [], errors,
  limitations: ["ข้อมูลไม่ครบหรือไม่ถูกต้อง จึงยังยืนยันผล CI ไม่ได้"] }; }
