import test from "node:test";
import assert from "node:assert/strict";
import { summarizeWorkflowRun, workflowLabel } from "../test-center-core.js";
test("normalizes a successful main workflow and job matrix", () => {
  const result = summarizeWorkflowRun({
    id: 42, name: "Universe AI tests", status: "completed", conclusion: "success",
    head_branch: "main", head_sha: "12345678901234567890",
    html_url: "https://github.com/example/repo/actions/runs/42"
  }, [{ name: "Node.js 22", status: "completed", conclusion: "success" }]);
  assert.equal(workflowLabel(result), "ผ่าน");
  assert.equal(result.sha, "123456789012");
  assert.equal(result.jobs[0].name, "Node.js 22");
});
test("distinguishes queued and in-progress workflows from success", () => {
  assert.equal(workflowLabel(summarizeWorkflowRun({ status: "queued" })), "กำลังทำงาน");
  assert.equal(workflowLabel(summarizeWorkflowRun({ status: "in_progress" })), "กำลังทำงาน");
});
test("does not trust arbitrary links or unknown conclusions", () => {
  const result = summarizeWorkflowRun({ status: "completed", conclusion: "unknown", html_url: "javascript:alert(1)" });
  assert.equal(result.url, "");
  assert.equal(result.conclusion, null);
  assert.equal(workflowLabel(result), "จบการทำงาน: ไม่ทราบผล");
});
test("handles missing workflow data", () => {
  assert.equal(summarizeWorkflowRun(null), null);
  assert.equal(workflowLabel(null), "ยังไม่มีข้อมูล");
});
