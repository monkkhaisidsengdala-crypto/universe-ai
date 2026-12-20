import test from "node:test";
import assert from "node:assert/strict";
import { buildTestExecutionPlan, summarizeTestExecution } from "../test-execution-core.js";

test("builds a bounded allowlisted selected-test plan", () => {
  const files = ["tests/a.test.mjs", "tests/b.spec.js", "src/not-a-test.js", "../tests/evil.test.js"];
  const plan = buildTestExecutionPlan({ selectedTests: files }, files);
  assert.deepEqual(plan.selectedTests, ["tests/a.test.mjs", "tests/b.spec.js"]);
  assert.equal(plan.commands[0].args[0], "--test");
  assert.equal(plan.commands[0].shell, false);
  assert.equal(plan.commands[1].args[0], "test");
});

test("ignores traversal, absolute, and unavailable test paths", () => {
  const plan = buildTestExecutionPlan({ selectedTests: ["../tests/x.test.js", "/tmp/x.test.js", "tests/missing.test.js"] }, []);
  assert.deepEqual(plan.selectedTests, []);
  assert.equal(plan.mode, "full-suite-only");
});

test("caps selected tests and marks truncation", () => {
  const files = Array.from({ length: 40 }, (_, i) => `tests/t${i}.test.js`);
  const plan = buildTestExecutionPlan({ selectedTests: files }, files);
  assert.equal(plan.selectedTests.length, 30);
  assert.equal(plan.truncated, true);
});

test("summarizes actual selected and full-suite outcomes", () => {
  const plan = buildTestExecutionPlan({ selectedTests: ["tests/a.test.js"] }, ["tests/a.test.js"]);
  const report = summarizeTestExecution(plan, { status: 0 }, { status: 1 }, 1234);
  assert.equal(report.status, "failed");
  assert.equal(report.selectedStatus, "passed");
  assert.equal(report.fullSuiteStatus, "failed");
  assert.equal(report.durationMs, 1234);
});

test("does not claim success when tests were not executed", () => {
  const plan = buildTestExecutionPlan({}, []);
  const report = summarizeTestExecution(plan, null, { status: null }, 0);
  assert.equal(report.status, "incomplete");
  assert.equal(report.selectedStatus, "not-applicable");
});
