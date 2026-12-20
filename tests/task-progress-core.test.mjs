import test from "node:test";
import assert from "node:assert/strict";
import { createProgressTasks, transitionProgressTask, rollbackProgressTask, summarizeProgress } from "../task-progress-core.js";

test("creates bounded tasks and validates dependency references",()=>{
 const result=createProgressTasks([{id:"a",title:"Design"},{id:"b",title:"Implement",dependsOn:["a"]}]);
 assert.equal(result.valid,true); assert.equal(result.tasks[1].status,"todo");
 assert.equal(createProgressTasks([{id:"a",title:"A",dependsOn:["missing"]}]).valid,false);
 assert.equal(createProgressTasks([{id:"a",title:"A",dependsOn:["b"]},{id:"b",title:"B",dependsOn:["a"]}]).valid,false);
});
test("requires dependencies and evidence before completion",()=>{
 let tasks=createProgressTasks([{id:"a",title:"Plan"},{id:"b",title:"Build",dependsOn:["a"]}]).tasks;
 assert.equal(transitionProgressTask(tasks,"b","done",{evidence:"Built"}).valid,false);
 assert.equal(transitionProgressTask(tasks,"a","done",{evidence:"ok"}).valid,false);
 tasks=transitionProgressTask(tasks,"a","done",{evidence:"Plan reviewed"}).tasks;
 tasks=transitionProgressTask(tasks,"b","in_progress").tasks;
 tasks=transitionProgressTask(tasks,"b","done",{evidence:"Tests passed"}).tasks;
 assert.equal(summarizeProgress(tasks).progressPercent,100);
});
test("requires a blocker reason and prevents silent reopening of completed tasks",()=>{
 let tasks=createProgressTasks([{id:"a",title:"Task"}]).tasks;
 assert.equal(transitionProgressTask(tasks,"a","blocked").valid,false);
 tasks=transitionProgressTask(tasks,"a","blocked",{reason:"Waiting for API"}).tasks;
 assert.equal(tasks[0].status,"blocked");
 tasks=transitionProgressTask(tasks,"a","todo").tasks;
 tasks=transitionProgressTask(tasks,"a","done",{evidence:"Verified"}).tasks;
 assert.equal(transitionProgressTask(tasks,"a","todo").valid,false);
});
test("tracks evidence and progress events without mutating input",()=>{
 const original=createProgressTasks([{id:"a",title:"Task"}]).tasks;
 const changed=transitionProgressTask(original,"a","done",{evidence:"CI run #402 passed"});
 assert.equal(original[0].status,"todo");
 assert.equal(changed.tasks[0].evidence.length,1);
 assert.equal(changed.tasks[0].history.length,1);
 assert.equal(changed.tasks[0].history[0].to,"done");
});

test("rolls back only the latest transition with explicit human confirmation and reason",()=>{
 let tasks=createProgressTasks([{id:"a",title:"Task"}]).tasks;
 tasks=transitionProgressTask(tasks,"a","in_progress").tasks;
 const denied=rollbackProgressTask(tasks,"a",{confirm:false,reason:"Review"});
 assert.equal(denied.valid,false);
 const missingReason=rollbackProgressTask(tasks,"a",{confirm:true,reason:"no"});
 assert.equal(missingReason.valid,false);
 const rolled=rollbackProgressTask(tasks,"a",{confirm:true,reason:"Wrong assignment",at:"2026-12-20T00:00:00Z"});
 assert.equal(rolled.valid,true);
 assert.equal(rolled.restoredStatus,"todo");
 assert.equal(rolled.tasks[0].status,"todo");
 assert.equal(rolled.tasks[0].history.at(-1).reason,"rollback: Wrong assignment");
});
test("does not roll back a dependency while a completed dependent exists",()=>{
 let tasks=createProgressTasks([{id:"a",title:"Base"},{id:"b",title:"Dependent",dependsOn:["a"]}]).tasks;
 tasks=transitionProgressTask(tasks,"a","done",{evidence:"Base verified"}).tasks;
 tasks=transitionProgressTask(tasks,"b","done",{evidence:"Dependent verified"}).tasks;
 const result=rollbackProgressTask(tasks,"a",{confirm:true,reason:"Need to reopen"});
 assert.equal(result.valid,false);
});
test("rolling back completion removes only the evidence tied to that transition",()=>{
 let tasks=createProgressTasks([{id:"a",title:"Task"}]).tasks;
 tasks=transitionProgressTask(tasks,"a","done",{evidence:"CI verified",at:"2026-12-20T00:00:00Z"}).tasks;
 const result=rollbackProgressTask(tasks,"a",{confirm:true,reason:"CI evidence invalid",at:"2026-12-20T01:00:00Z"});
 assert.equal(result.valid,true);
 assert.equal(result.tasks[0].status,"todo");
 assert.equal(result.tasks[0].evidence.length,0);
});

test("blocks rollback when any transitive descendant is done, even with inconsistent imported statuses",()=>{
 const tasks=[
  {id:"root",title:"Root",status:"done",dependsOn:[],history:[{from:"todo",to:"done",at:"2026-12-20T00:00:00Z",evidence:"Root verified"}],evidence:[{summary:"Root verified",recordedAt:"2026-12-20T00:00:00Z"}]},
  {id:"middle",title:"Middle",status:"todo",dependsOn:["root"],history:[],evidence:[]},
  {id:"leaf",title:"Leaf",status:"done",dependsOn:["middle"],history:[],evidence:[]}
 ];
 const result=rollbackProgressTask(tasks,"root",{confirm:true,reason:"Recheck dependency chain"});
 assert.equal(result.valid,false);
 assert.match(result.reason,/งานปลายทาง/);
});
