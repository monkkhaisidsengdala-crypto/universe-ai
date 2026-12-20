import test from "node:test";
import assert from "node:assert/strict";
import {simulatePatchInMemory,formatPatchSandboxReport} from "../patch-sandbox-core.js";
const diff=(a,b)=>"diff --git a/src/core.js b/src/core.js\n--- a/src/core.js\n+++ b/src/core.js\n@@ -1,1 +1,1 @@\n-"+a+"\n+"+b+"\n";
test("simulates valid patch without modifying source inventory",()=>{const source={path:"src/core.js",content:"const x = 1;"};const r=simulatePatchInMemory(diff("const x = 1;","const x = 2;"),[source]);assert.equal(r.valid,true);assert.equal(r.files[0].changedContent,"const x = 2;");assert.equal(source.content,"const x = 1;");assert.equal(r.summary.addedLines,1);});
test("blocks source mismatch safely",()=>{const r=simulatePatchInMemory(diff("const x = 1;","const x = 2;"),[{path:"src/core.js",content:"const x = 9;"}]);assert.equal(r.valid,false);assert.equal(r.stage,"delete-mismatch");});
test("blocks missing source and invalid patch",()=>{assert.equal(simulatePatchInMemory(diff("a","b"),[]).stage,"source-match");assert.equal(simulatePatchInMemory("not a diff",[]).stage,"validation");});
test("reports line metrics and policy",()=>{const r=simulatePatchInMemory(diff("let a = 1;","let a = 3;"),[{path:"src/core.js",content:"let a = 1;\n"}]);assert.equal(r.summary.changedFiles,1);assert.match(formatPatchSandboxReport(r),/no code execution/);});
