import test from "node:test";
import assert from "node:assert/strict";
import { summarizeTaskProgress, formatTaskProgressSummary } from "../task-orchestrator-bridge-core.js";

test("summarizes task states and evidence-backed completion", () => {
  const summary = summarizeTaskProgress([
    { status: "done", evidence: ["CI run passed"] },
    { status: "done", evidence: [] },
    { status: "in_progress" },
    { status: "blocked" },
    { status: "todo" }
  ]);
  assert.deepEqual(summary, {
    total: 5, todo: 1, inProgress: 1, blocked: 1, done: 2,
    evidenceBackedDone: 1, progressPercent: 40
  });
});

test("bounds input and safely formats an empty summary", () => {
  assert.equal(summarizeTaskProgress("invalid").total, 0);
  assert.match(formatTaskProgressSummary(summarizeTaskProgress([])), /0\/0 เสร็จ/);
  assert.equal(summarizeTaskProgress(Array.from({ length: 205 }, () => ({ status: "done" }))).total, 200);
});
