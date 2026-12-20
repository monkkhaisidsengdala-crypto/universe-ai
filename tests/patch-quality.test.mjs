import test from "node:test";
import assert from "node:assert/strict";
import {analyzePatchQuality,formatPatchQuality} from "../patch-quality-core.js";
const report=(before,after)=>analyzePatchQuality({valid:true,files:[{path:"src/a.js",beforeContent:before,changedContent:after,changedLines:1}]});
test("scores a clean patch and reports heuristic limits",()=>{const r=report("const a=1;","const a=2;");assert.equal(r.valid,true);assert.equal(r.score,100);assert.equal(r.grade,"good");assert.match(formatPatchQuality(r),/static heuristic/);});
test("flags newly introduced dynamic execution and unsafe HTML",()=>{const r=report("const a=1;","eval(input); node.innerHTML = value;");assert.ok(r.findings.some(x=>x.id==="dynamic-code"&&x.severity==="high"));assert.ok(r.findings.some(x=>x.id==="unsafe-html"));});
test("flags credential-like literals",()=>{const r=report("const a=1;","const api_key = \"super-secret-value-123456\";");assert.ok(r.findings.some(x=>x.id==="credential-assignment"));assert.equal(r.grade,"high-risk");});
test("does not flag pre-existing patterns as newly introduced",()=>{const r=report("eval(input);","eval(input);");assert.equal(r.findings.length,0);});
test("blocks invalid sandbox input",()=>{const r=analyzePatchQuality({valid:false});assert.equal(r.valid,false);assert.equal(r.score,null);});
