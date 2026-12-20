import test from "node:test";
import assert from "node:assert/strict";
import {assessArchitectureRisks,formatArchitectureRisks} from "../architecture-risk-core.js";
test("flags unmatched client endpoints as high risk",()=>{const r=assessArchitectureRisks({unmatchedClients:[{path:"/api/missing",file:"ui.js",line:8}]});assert.equal(r.counts.high,1);assert.equal(r.risks[0].id,"unmatched-api");});
test("flags unverified database guard and migration inventory",()=>{const r=assessArchitectureRisks({},[{path:"db.js",content:'env.DB.prepare("SELECT 1")'}],["worker.js"]);assert.equal(r.counts.medium,2);});
test("does not flag database code with explicit binding guard",()=>{const r=assessArchitectureRisks({},[{path:"worker.js",content:'if (!env.DB) return; env.DB.prepare("SELECT 1")'}],["migrations/0001.sql"]);assert.equal(r.risks.length,1);assert.equal(r.risks[0].severity,"info");});
test("reports external fetch timeout as low confidence heuristic",()=>{const r=assessArchitectureRisks({},[{path:"api.js",content:'fetch("https://service.example/api")'}]);assert.equal(r.counts.low,1);assert.match(formatArchitectureRisks(r),/STATIC REVIEW/);});
