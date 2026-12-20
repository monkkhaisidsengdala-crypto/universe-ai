import test from "node:test";
import assert from "node:assert/strict";
import { analyzeTestFailure } from "../test-failure-core.js";

test("reports no failure when execution passed", () => {
  const result = analyzeTestFailure({ execution: { status: "passed", selectedStatus: "passed", fullSuiteStatus: "passed" }, changedFiles: ["src/core.js"] });
  assert.equal(result.status, "no-failure-detected");
  assert.deepEqual(result.failedStages, []);
});

test("triages security and API failures with targeted advice", () => {
  const result = analyzeTestFailure({
    execution: { status: "failed", selectedStatus: "failed", fullSuiteStatus: "failed", selectedTests: ["tests/api.test.mjs"] },
    changedFiles: ["src/auth-security.js", "worker.js"],
    impactedDependents: ["src/routes.js"]
  });
  assert.equal(result.status, "failure-needs-triage");
  assert.deepEqual(result.failedStages, ["selected-regression", "full-suite"]);
  assert.ok(result.likelyAreas.includes("security"));
  assert.ok(result.likelyAreas.includes("api"));
  assert.ok(result.recommendations.some(item => item.includes("authorization")));
});

test("does not infer failure when execution evidence is incomplete", () => {
  const result = analyzeTestFailure({ execution: { status: "incomplete", selectedStatus: "not-applicable", fullSuiteStatus: "not-run" } });
  assert.equal(result.status, "insufficient-evidence");
});

test("bounds and deduplicates affected paths", () => {
  const result = analyzeTestFailure({ execution: { status: "failed", fullSuiteStatus: "failed" }, changedFiles: ["src/core.js", "src/core.js", "../secrets.txt"] });
  assert.equal(result.affectedFiles.length, 2);
});
