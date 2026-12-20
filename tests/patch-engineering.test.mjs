import test from "node:test";
import assert from "node:assert/strict";
import {runPatchEngineeringPipeline,formatPatchEngineeringPipeline} from "../patch-engineering-core.js";
const patch=(p="src/core.js")=>\`diff --git a/\${p} b/\${p}
--- a/\${p}
+++ b/\${p}
@@ -1,1 +1,1 @@
-const x = 1;
+const x = 2;
\`;
test("blocks invalid patch before dependency analysis",()=>{const r=runPatchEngineeringPipeline("bad",[]);assert.equal(r.valid,false);assert.equal(r.stage,"patch-validation");assert.equal(r.blocked,true);});
test("selects dependent regression tests and holds human approval",()=>{const src=[{path:"src/core.js",content:"export const x=2;"},{path:"src/app.js",content:'import "../src/core.js";'},{path:"tests/core.test.mjs",content:'import "../src/core.js";'}];const r=runPatchEngineeringPipeline(patch(),src);assert.equal(r.valid,true);assert.deepEqual(r.regression.selectedTests,["tests/core.test.mjs"]);assert.equal(r.approval.allowed,false);assert.equal(r.gates.find(x=>x.id==="ci").status,"not-run");});
test("reports gaps when changed module has no direct test",()=>{const r=runPatchEngineeringPipeline(patch(),[{path:"src/core.js",content:"export const x=2;"}]);assert.deepEqual(r.regression.uncoveredChangedFiles,["src/core.js"]);assert.ok(r.recommendations.some(x=>x.includes("integration tests")));});
test("bounds source inventory and reports review-only policy",()=>{const src=Array.from({length:250},(_,i)=>({path:"src/"+i+".js",content:""}));const r=runPatchEngineeringPipeline(patch(),src);assert.equal(r.sourceInventory.loaded,200);assert.match(formatPatchEngineeringPipeline(r),/Auto apply: no/);});
