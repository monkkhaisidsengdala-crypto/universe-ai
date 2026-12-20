import test from "node:test";
import assert from "node:assert/strict";
import { analyzeAdaptivePlan } from "../adaptive-plan-core.js";

const sample = () => [
  {id:"failed",title:"Build",status:"todo",dependsOn:[]},
  {id:"direct-a",title:"Frontend",status:"todo",dependsOn:["failed"]},
  {id:"direct-b",title:"Backend",status:"todo",dependsOn:["failed"]},
  {id:"indirect",title:"Integration",status:"todo",dependsOn:["direct-a","direct-b"]},
  {id:"independent",title:"Docs",status:"todo",dependsOn:[]},
  {id:"done",title:"Existing",status:"done",dependsOn:[]}
];

test("maps direct and transitive impact while preserving independent ready work", () => {
  const tasks = sample(); const before = JSON.stringify(tasks);
  const result = analyzeAdaptivePlan({tasks,failedTaskId:"failed",failureCategory:"configuration",reason:"missing setting"});
  assert.equal(result.valid,true);
  assert.deepEqual(result.directImpactTaskIds,["direct-a","direct-b"]);
  assert.deepEqual(result.indirectImpactTaskIds,["indirect"]);
  assert.deepEqual(result.independentReadyTaskIds,["independent"]);
  assert.equal(result.retryRecommended,false);
  assert.equal(result.approvalRequired,true);
  assert.equal(result.stateChanged,false);
  assert.equal(JSON.stringify(tasks),before);
});

test("recommends cautious retry only for transient failures", () => {
  const result = analyzeAdaptivePlan({tasks:sample(),failedTaskId:"failed",failureCategory:"transient"});
  assert.equal(result.retryRecommended,true);
  assert.equal(result.actions[0].type,"retry_failed_task");
});

test("does not recommend retry for dependency, configuration, or unknown failures", () => {
  for (const failureCategory of ["dependency","configuration","unknown"]) {
    const result = analyzeAdaptivePlan({tasks:sample(),failedTaskId:"failed",failureCategory});
    assert.equal(result.retryRecommended,false);
    assert.equal(result.actions[0].type,"diagnose_failed_task");
  }
});

test("rejects missing task and invalid dependency graph", () => {
  assert.equal(analyzeAdaptivePlan({tasks:sample(),failedTaskId:"absent"}).valid,false);
  assert.equal(analyzeAdaptivePlan({tasks:[{id:"a",status:"todo",dependsOn:["missing"]}],failedTaskId:"a"}).valid,false);
});

test("bounds task count and sanitizes failure reason", () => {
  const oversized = Array.from({length:201},(_,i)=>({id:String(i),status:"todo",dependsOn:[]}));
  assert.equal(analyzeAdaptivePlan({tasks:oversized,failedTaskId:"0"}).valid,false);
  const result = analyzeAdaptivePlan({tasks:sample(),failedTaskId:"failed",reason:"x".repeat(500)});
  assert.equal(result.failureReason.length,240);
});

test("ignores completed downstream work when computing recovery impact", () => {
  const tasks=sample(); tasks[1].status="done";
  const result=analyzeAdaptivePlan({tasks,failedTaskId:"failed"});
  assert.deepEqual(result.directImpactTaskIds,["direct-b"]);
  assert.deepEqual(result.indirectImpactTaskIds,["indirect"]);
});
