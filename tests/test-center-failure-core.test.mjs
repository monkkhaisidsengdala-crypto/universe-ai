import test from "node:test";
import assert from "node:assert/strict";
import { analyzeFailedWorkflowJobs } from "../test-center-failure-core.js";

test("classifies failed test and dependency steps as investigation clues", () => {
  const result = analyzeFailedWorkflowJobs([{ id: 1, name: "Node.js 22", conclusion: "failure",
    html_url: "https://github.com/owner/repo/actions/runs/1/job/1",
    steps: [
      { number: 4, name: "Run automated regression tests", conclusion: "failure" },
      { number: 5, name: "Resolve dependency tree and audit", conclusion: "failure" }
    ] }]);
  assert.equal(result.status, "failure-clues-available");
  assert.deepEqual(result.failedJobs[0].categories, ["test-or-quality-check", "dependency-or-audit"]);
  assert.equal(result.failedJobs[0].failedSteps[0].number, 4);
  assert.ok(result.limitations.some(item => item.includes("ไม่ได้อ่าน raw job logs")));
});

test("does not invent failed steps when only the job failed", () => {
  const result = analyzeFailedWorkflowJobs([{ name: "Build", conclusion: "failure", steps: [] }]);
  assert.equal(result.failedJobs[0].status, "job-failed-step-details-unavailable");
  assert.deepEqual(result.failedJobs[0].failedSteps, []);
});

test("ignores successful jobs and rejects unsafe log links", () => {
  const result = analyzeFailedWorkflowJobs([
    { name: "passed", conclusion: "success" },
    { name: "failed", conclusion: "failure", html_url: "javascript:alert(1)", steps: [
      { name: "mystery", conclusion: "failure" }
    ] }
  ]);
  assert.equal(result.failedJobs.length, 1);
  assert.equal(result.failedJobs[0].url, "");
  assert.equal(result.failedJobs[0].failedSteps[0].category, "unclassified-step");
});

test("bounds and sanitizes untrusted step names", () => {
  const result = analyzeFailedWorkflowJobs([{ name: "bad\\njob", conclusion: "failure", steps: [
    { name: "x".repeat(500), conclusion: "failure" }
  ] }]);
  assert.ok(result.failedJobs[0].name.length <= 160);
  assert.ok(!result.failedJobs[0].name.includes("\\n"));
  assert.equal(result.failedJobs[0].failedSteps[0].name.length, 160);
});


test("removes real control characters and normalizes whitespace", () => {
  const result = analyzeFailedWorkflowJobs([{
    name: "bad\njob\tname",
    conclusion: "failure",
    steps: [{ name: "step\r\nwith\tcontrols", conclusion: "failure" }]
  }]);
  assert.equal(result.failedJobs[0].name, "bad job name");
  assert.equal(result.failedJobs[0].failedSteps[0].name, "step with controls");
});

test("handles unavailable job data", () => {
  assert.equal(analyzeFailedWorkflowJobs(null).status, "unavailable");
});
