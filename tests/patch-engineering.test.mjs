import test from "node:test";import assert from "node:assert/strict";import {runPatchEngineeringPipeline} from "../patch-engineering-core.js";
const patch=(p="src/core.js")=>`diff --git a/${p} b/${p}
--- a/${p}
+++ b/${p}
@@ -1,1 +1,1 @@
-const x = 1;
+const x = 2;
`;
test("selects dependent regression tests and keeps execution unrun without evidence",()=>{const src=[{path:"src/core.js",content:"const x = 1;"},{path:"src/app.js",content:'import "../src/core.js";'},{path:"tests/core.test.mjs",content:'import "../src/core.js";'}];const r=runPatchEngineeringPipeline(patch(),src);assert.equal(r.valid,true);assert.deepEqual(r.regression.selectedTests,["tests/core.test.mjs"]);assert.equal(r.execution.status,"not-run");assert.equal(r.approval.allowed,false);assert.equal(r.gates.find(x=>x.id==="test-execution-evidence").status,"not-run");});
test("reports gaps when changed module has no direct test",()=>{const r=runPatchEngineeringPipeline(patch(),[{path:"src/core.js",content:"const x = 1;"}]);assert.deepEqual(r.regression.uncoveredChangedFiles,["src/core.js"]);assert.ok(r.recommendations.some(x=>x.includes("integration tests")));});
test("bounds source inventory and reports review-only policy",()=>{const src=[{path:"src/core.js",content:"const x = 1;"},...Array.from({length:249},(_,i)=>({path:"src/"+i+".js",content:""}))];const r=runPatchEngineeringPipeline(patch(),src);assert.equal(r.sourceInventory.loaded,200);assert.equal(r.execution.status,"not-run");});
test("does not let passing execution evidence auto-approve a patch",()=>{const r=runPatchEngineeringPipeline(patch(),[{path:"src/core.js",content:"const x = 1;"}],{executionReport:{status:"passed",selectedStatus:"not-applicable",fullSuiteStatus:"passed",commitSha:"abc"}});assert.equal(r.execution.status,"reported-passed");assert.equal(r.execution.verified,false);assert.equal(r.approval.allowed,false);});