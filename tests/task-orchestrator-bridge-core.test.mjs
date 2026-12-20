import test from "node:test";
import assert from "node:assert/strict";
import { summarizeTaskProgress, formatTaskProgressSummary, auditTaskDependencies } from "../task-orchestrator-bridge-core.js";

test("summarizes task states and evidence-backed completion for current and legacy records", () => {
  const summary = summarizeTaskProgress([
    { status: "done", evidence: [{summary:"CI run passed",recordedAt:"2026-12-20T00:00:00Z"}] },
    { status: "done", evidence: [] },
    { status: "done", evidence: ["Legacy evidence"] },
    { status: "done", evidence: [{summary:"No timestamp"}] },
    { status: "in_progress" },
    { status: "blocked" },
    { status: "todo" }
  ]);
  assert.deepEqual({
    total: summary.total, todo: summary.todo, inProgress: summary.inProgress,
    blocked: summary.blocked, done: summary.done,
    evidenceBackedDone: summary.evidenceBackedDone, progressPercent: summary.progressPercent
  }, {
    total: 7, todo: 1, inProgress: 1, blocked: 1, done: 4,
    evidenceBackedDone: 2, progressPercent: 57
  });
  assert.equal(summary.dependencyAudit.valid, true);
  assert.deepEqual(summary.readyTaskIds, []);
  assert.deepEqual(summary.waitingTaskIds, []);
});

test("bounds input and safely formats an empty summary", () => {
  assert.equal(summarizeTaskProgress("invalid").total, 0);
  assert.match(formatTaskProgressSummary(summarizeTaskProgress([])), /0\/0 เสร็จ/);
  assert.equal(summarizeTaskProgress(Array.from({ length: 205 }, () => ({ status: "done" }))).total, 200);
});

test("audits missing references, duplicate IDs and dependency cycles",()=>{
 const valid=auditTaskDependencies([{id:"a",dependsOn:[]},{id:"b",dependsOn:["a"]}]);
 assert.equal(valid.valid,true);
 const invalid=auditTaskDependencies([{id:"a",dependsOn:["missing"]},{id:"b",dependsOn:["a"]},{id:"b",dependsOn:["c"]},{id:"c",dependsOn:["b"]}]);
 assert.equal(invalid.valid,false);
 assert.deepEqual(invalid.missing,[{taskId:"a",dependencyId:"missing"}]);
 assert.deepEqual(invalid.duplicateIds,["b"]);
 assert.deepEqual(invalid.cycles,["b","c"]);
});

test("dependency audit is read-only and bounded",()=>{
 const input=[{id:"a",dependsOn:[]}];
 const before=JSON.stringify(input);
 auditTaskDependencies(input);
 assert.equal(JSON.stringify(input),before);
 assert.equal(auditTaskDependencies(Array.from({length:201},(_,i)=>({id:String(i)}))).valid,false);
});

test("summarizes dependency readiness and waiting tasks for the orchestrator", () => {
  const summary = summarizeTaskProgress([
    {id:"setup",status:"done",dependsOn:[]},
    {id:"build",status:"todo",dependsOn:["setup"]},
    {id:"release",status:"todo",dependsOn:["build"]},
    {id:"independent",status:"todo",dependsOn:[]},
    {id:"active",status:"in_progress",dependsOn:[]}
  ]);
  assert.equal(summary.dependencyAudit.valid,true);
  assert.deepEqual(summary.readyTaskIds,["build","independent"]);
  assert.deepEqual(summary.waitingTaskIds,["release"]);
  assert.match(formatTaskProgressSummary(summary),/พร้อมเริ่ม 2 · รอ dependency 1 · dependency ปกติ/);
});

test("does not report ready tasks when dependency integrity is invalid", () => {
  const summary = summarizeTaskProgress([
    {id:"broken",status:"todo",dependsOn:["missing"]},
    {id:"cycle-a",status:"todo",dependsOn:["cycle-b"]},
    {id:"cycle-b",status:"todo",dependsOn:["cycle-a"]}
  ]);
  assert.equal(summary.dependencyAudit.valid,false);
  assert.deepEqual(summary.readyTaskIds,[]);
  assert.deepEqual(summary.waitingTaskIds,[]);
  assert.match(formatTaskProgressSummary(summary),/ตรวจ dependency พบข้อผิดพลาด/);
});
