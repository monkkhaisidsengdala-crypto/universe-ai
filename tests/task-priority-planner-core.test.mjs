import test from "node:test";
import assert from "node:assert/strict";
import { planNextTasks } from "../task-priority-planner-core.js";

test("ranks ready tasks by priority, capped age bonus, and stable order", () => {
 const now=Date.parse("2026-12-20T00:00:00Z");
 const result=planNextTasks([
  {id:"old",title:"Older medium",status:"todo",priority:"medium",createdAt:"2026-12-01T00:00:00Z",dependsOn:[]},
  {id:"high",title:"High",status:"todo",priority:"high",createdAt:"2026-12-20T00:00:00Z",dependsOn:[]},
  {id:"new",title:"New medium",status:"todo",priority:"medium",createdAt:"2026-12-19T00:00:00Z",dependsOn:[]},
  {id:"low",status:"todo",priority:"low",dependsOn:[]}
 ],{now,limit:3});
 assert.deepEqual(result.recommendations.map(x=>x.id),["high","old","new"]);
 assert.match(result.recommendations[1].reason,/รอมา 19 วัน/);
});
test("recommends only todo tasks with completed dependencies",()=>{
 const result=planNextTasks([
  {id:"done",status:"done",dependsOn:[]},{id:"ready",title:"Ready",status:"todo",dependsOn:["done"]},
  {id:"waiting",status:"todo",dependsOn:["ready"]},{id:"blocked",status:"blocked",dependsOn:[]},
  {id:"active",status:"in_progress",dependsOn:[]}
 ],{now:0});
 assert.deepEqual(result.recommendations.map(x=>x.id),["ready"]);
 assert.deepEqual(result.readyTaskIds,["ready"]); assert.deepEqual(result.waitingTaskIds,["waiting"]);
 assert.deepEqual(result.blockedTaskIds,["blocked"]);
});
test("refuses to rank an invalid dependency graph",()=>{
 const result=planNextTasks([{id:"a",status:"todo",dependsOn:["missing"]}]);
 assert.equal(result.valid,false); assert.deepEqual(result.recommendations,[]);
});
test("is read-only, bounded, and caps recommendations at ten",()=>{
 const tasks=Array.from({length:12},(_,i)=>({id:String(i),title:"Task "+i,status:"todo",dependsOn:[]}));
 const before=JSON.stringify(tasks); const result=planNextTasks(tasks,{now:0,limit:99});
 assert.equal(result.recommendations.length,10); assert.equal(JSON.stringify(tasks),before);
 assert.equal(planNextTasks(Array.from({length:201},(_,i)=>({id:String(i),status:"todo"}))).valid,false);
});
test("defaults legacy tasks to medium and preserves order on ties",()=>{
 const result=planNextTasks([{id:"a",status:"todo",dependsOn:[]},{id:"b",status:"todo",dependsOn:[]}],{now:0});
 assert.deepEqual(result.recommendations.map(x=>x.id),["a","b"]); assert.equal(result.recommendations[0].priority,"medium");
});

test("builds parallel execution waves from a dependency graph", () => {
 const result=planNextTasks([
  {id:"foundation",title:"Foundation",status:"todo",priority:"high",dependsOn:[]},
  {id:"front",title:"Frontend",status:"todo",dependsOn:["foundation"]},
  {id:"back",title:"Backend",status:"todo",dependsOn:["foundation"]},
  {id:"integration",title:"Integration",status:"todo",dependsOn:["front","back"]},
  {id:"release",title:"Release",status:"todo",dependsOn:["integration"]}
 ],{now:0});
 assert.deepEqual(result.executionWaves.map(wave=>wave.taskIds),[
  ["foundation"],["front","back"],["integration"],["release"]
 ]);
 assert.deepEqual(result.unschedulableTaskIds,[]);
});

test("keeps in-progress and blocked dependencies outside runnable waves", () => {
 const result=planNextTasks([
  {id:"active",title:"Active",status:"in_progress",dependsOn:[]},
  {id:"blocked",title:"Blocked",status:"blocked",dependsOn:[]},
  {id:"wait-active",title:"Wait active",status:"todo",dependsOn:["active"]},
  {id:"wait-blocked",title:"Wait blocked",status:"todo",dependsOn:["blocked"]},
  {id:"independent",title:"Independent",status:"todo",dependsOn:[]}
 ],{now:0});
 assert.deepEqual(result.executionWaves.map(wave=>wave.taskIds),[["independent"]]);
 assert.deepEqual(result.unschedulableTaskIds,["wait-active","wait-blocked"]);
});
