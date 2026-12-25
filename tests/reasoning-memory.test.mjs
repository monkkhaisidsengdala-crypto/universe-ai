import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker-standalone.js";
import { createAccessTestContext } from "./helpers/cloudflare-access-test-context.mjs";

const profileId = "123e4567-e89b-42d3-a456-426614174000";

test("reasoning endpoint returns an ordered dependency-validated workflow", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "ช่วยวางแผนพัฒนา API และทดสอบระบบ" })
  }), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.version, "5.6.0");
  assert.equal(body.workflow.taskType, "engineering");
  assert.equal(body.workflow.executionMode, "plan_only");
  assert.equal(body.workflow.validation.valid, true);
  assert.ok(body.workflow.steps.length >= 4);
  assert.equal(body.workflow.modelWeightsUpdated, false);
});

test("reasoning endpoint rejects empty and oversized input", async () => {
  const empty = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: " " })
  }), {});
  assert.equal(empty.status, 400);
  const large = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "x".repeat(12001) })
  }), {});
  assert.equal(large.status, 413);
});

test("memory insights return aggregate topic counts without memory content", async () => {
  let sql = "";
  const db = { prepare(query) {
    sql = query;
    return { bind(id) {
      assert.equal(id, profileId);
      return { all: async () => ({ results: [
        { id: "1", content: "กำลังพัฒนา Universe AI ด้วย Cloudflare และ GitHub", created_at: "2026-12-20T10:00:00Z" },
        { id: "2", content: "ชอบคำอธิบายภาษาไทยแบบง่าย", created_at: "2026-12-19T10:00:00Z" }
      ] }) };
    } };
  } };
  const access = await createAccessTestContext(db, profileId);
  const response = await worker.fetch(new Request("https://example.test/api/memory/insights?profileId=spoofed-profile", { headers: access.headers }), access.env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.memoryCount, 2);
  assert.equal(body.contentReturned, false);
  assert.ok(body.topicSummary.some(item => item.topic === "project"));
  assert.ok(body.topicSummary.some(item => item.topic === "preferences"));
  assert.match(sql, /ORDER BY created_at DESC LIMIT 50/);
  assert.equal(JSON.stringify(body).includes("กำลังพัฒนา Universe AI"), false);
});

test("memory insights require a valid profile ID", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/memory/insights?profileId=" + profileId), { DB: {} });
  const body = await response.json();
  assert.equal(response.status, 401);
  assert.equal(body.error, "ACCESS_TOKEN_REQUIRED");
});


test("core reasoning exposes priorities and structural plan review", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({message:"ช่วยวางแผนพัฒนา API และทดสอบระบบ"})
  }),{});
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.version,"5.6.0");
  assert.ok(body.workflow.priorities.length >= 4);
  assert.equal(body.workflow.planReview.valid,true);
  assert.equal(body.workflow.planReview.hasVerificationStep,true);
  assert.equal(body.workflow.modelWeightsUpdated,false);
});

test("constraint assessment reports lexical coverage without claiming verification", async () => {
  const response=await worker.fetch(new Request("https://example.test/api/core/assess",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({candidate:"The API must use HTTPS and include tests.",constraints:[
      {id:"c1",label:"HTTPS security",keywords:"HTTPS security"},
      {id:"c2",label:"Automated tests",keywords:"tests automated"}
    ]})
  }),{});
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.version,"5.6.0");
  assert.equal(body.assessment.total,2);
  assert.equal(body.assessment.detected,2);
  assert.equal(body.assessment.verified,false);
  assert.equal(body.assessment.method,"keyword_overlap_only");
});

test("constraint assessment validates required constraints and input size", async () => {
  const empty=await worker.fetch(new Request("https://example.test/api/core/assess",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({candidate:"answer"})
  }),{});
  assert.equal(empty.status,400);
  const large=await worker.fetch(new Request("https://example.test/api/core/assess",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({candidate:"x".repeat(12001),constraints:[{label:"x"}]})
  }),{});
  assert.equal(large.status,413);
});
