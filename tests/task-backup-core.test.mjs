import test from "node:test";
import assert from "node:assert/strict";
import { exportTaskBackup, importTaskBackup } from "../task-backup-core.js";

const sample = [
  { id: "a", title: "Plan", status: "done", source: "manual", blocker: null, dependsOn: [], evidence: [{ summary: "CI passed", recordedAt: "2026-12-20" }], history: [{ from: "todo", to: "done", at: "2026-12-20" }], createdAt: "2026-12-20", updatedAt: "2026-12-20" },
  { id: "b", title: "Build", status: "in_progress", source: "manual", blocker: null, dependsOn: ["a"], evidence: [], history: [], createdAt: "2026-12-20", updatedAt: "2026-12-20" }
];

test("round-trips task status, dependencies, evidence and history", () => {
  const backup = exportTaskBackup(sample, { exportedAt: "2026-12-20T00:00:00Z" });
  const restored = importTaskBackup(backup);
  assert.equal(restored.valid, true);
  assert.deepEqual(restored.tasks, sample);
});

test("rejects unsupported versions, duplicate ids and invalid dependencies", () => {
  assert.equal(importTaskBackup({ format: "universe-ai-task-backup", version: 2, tasks: [] }).valid, false);
  const duplicate = exportTaskBackup(sample);
  duplicate.tasks[1].id = "a";
  assert.equal(importTaskBackup(duplicate).valid, false);
  const missing = exportTaskBackup(sample);
  missing.tasks[1].dependsOn = ["missing"];
  assert.equal(importTaskBackup(missing).valid, false);
});

test("rejects dependency cycles and oversized task collections", () => {
  const cycle = exportTaskBackup(sample);
  cycle.tasks[0].dependsOn = ["b"];
  assert.equal(importTaskBackup(cycle).valid, false);
  assert.equal(importTaskBackup({ format: "universe-ai-task-backup", version: 1, tasks: Array(201).fill({ id: "x", title: "X", status: "todo" }) }).valid, false);
});

test("bounds exported collections and rejects malformed roots", () => {
  assert.equal(exportTaskBackup(Array(205).fill({ id: "x", title: "X", status: "todo" })).tasks.length, 200);
  assert.equal(importTaskBackup(null).valid, false);
});
