import test from "node:test";
import assert from "node:assert/strict";
import { createProgressTasks, transitionProgressTask, summarizeProgress } from "../task-progress-core.js";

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
