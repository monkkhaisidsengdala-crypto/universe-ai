import test from "node:test";
import assert from "node:assert/strict";
import worker, { buildSemanticUnderstanding } from "../worker-standalone.js";

test("reasoning API returns a deterministic, dependency-valid engineering workflow", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "ช่วยพัฒนาและทดสอบ API ใน GitHub" })
  }), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.workflow.taskType, "engineering");
  assert.equal(body.workflow.executionMode, "plan_only");
  assert.equal(body.workflow.requiresExternalExecution, false);
  assert.equal(body.workflow.requiresHumanApprovalForExternalActions, true);
  assert.equal(body.workflow.validation.valid, true);
  assert.equal(body.workflow.planReview.verified, false);
  assert.equal(body.workflow.selfEvaluation.verified, false);
  assert.equal(body.planAssessment.verified, false);
  assert.equal(body.planAssessment.automaticActions, 0);
  assert.deepEqual(body.planAssessment.structuralReview, body.workflow.planReview);
  assert.deepEqual(body.planAssessment.coverageEvaluation, body.workflow.selfEvaluation);
  assert.ok(Array.isArray(body.planAssessment.coverageEvaluation.coverage.targets));
  assert.ok(Array.isArray(body.planAssessment.coverageEvaluation.coverage.desiredOutputs));
  assert.equal(body.planAssessment.coverageEvaluation.humanApprovalRequired, true);
  assert.equal(body.brain.taskType, "engineering");
  assert.equal(body.brain.autonomyLevel, "bounded_deterministic");
  assert.equal(body.brain.readiness, "ready_to_plan");
  assert.equal(body.brain.activeGoalInherited, false);
  assert.ok(body.workflow.steps.length >= 4);
  assert.equal(body.workflow.steps[0].dependsOn.length, 0);
  assert.ok(body.workflow.steps.every((step, index) => step.order === index + 1));
  assert.equal(body.requiresModelCall, false);
});

test("reasoning API exposes the same human-approval safety gate as the autonomous brain", async () => {
  for (const [message, expectedSignal] of [
    ["deploy production", "production_change"],
    ["ล้างข้อมูลทั้งหมด", "destructive_change"]
  ]) {
    const response = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message })
    }), {});
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.safety.requiresHumanApproval, true, message);
    assert.equal(body.requiresHumanApproval, true, message);
    assert.ok(body.safety.signals.includes(expectedSignal), message);
    assert.equal(body.safety.externalActionExecuted, false, message);
    assert.equal(body.executionEnabled, false, message);
  }

  const informational = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "อธิบายว่า production environment คืออะไร" })
  }), {});
  const infoBody = await informational.json();
  assert.equal(infoBody.safety.requiresHumanApproval, false);
  assert.equal(infoBody.requiresHumanApproval, false);
  assert.equal(infoBody.executionEnabled, false);
});

test("reasoning API rejects malformed, empty, and oversized requests", async () => {
  const malformed = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{"
  }), {});
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error, "INVALID_JSON");

  const empty = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "  " })
  }), {});
  assert.equal(empty.status, 400);
  assert.equal((await empty.json()).error, "EMPTY_MESSAGE");

  const oversized = await worker.fetch(new Request("https://example.test/api/core/reasoning", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "x".repeat(12001) })
  }), {});
  assert.equal(oversized.status, 413);
  assert.equal((await oversized.json()).error, "MESSAGE_TOO_LONG");
});

test("constraint assessment tokenizes whitespace without splitting the letter s", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/core/assess", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      candidate: "password rotation is required",
      constraints: [{ id: "security", label: "Security practice", keywords: "password rotation" }]
    })
  }), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.assessment.results[0].matchedTerms, ["password", "rotation"]);
  assert.equal(body.assessment.results[0].coverage, 1);
});

test("constraint assessment API validates required input and returns structured assessment", async () => {
  const missing = await worker.fetch(new Request("https://example.test/api/core/assess", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ candidate: "deliver safely" })
  }), {});
  assert.equal(missing.status, 400);
  assert.equal((await missing.json()).error, "CONSTRAINTS_REQUIRED");

  const valid = await worker.fetch(new Request("https://example.test/api/core/assess", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ candidate: "Use HTTPS and keep API keys in server secrets.", constraints: ["HTTPS", "API keys"] })
  }), {});
  const body = await valid.json();
  assert.equal(valid.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.assessment.total, 2);
  assert.equal(body.assessment.results.length, 2);
  assert.equal(body.assessment.verified, false);
  assert.ok(body.assessment.results.every(item => typeof item === "object" && item !== null));
});

test("semantic continuation inherits the previous user goal despite punctuation", () => {
  for (const continuation of ["ต่อ!!!", "continue!!!", "next?", "ดำเนินต่อ。"]) {
    const result = buildSemanticUnderstanding(continuation, [
      { role: "user", content: "ช่วยพัฒนาและทดสอบ API ใน GitHub" },
      { role: "assistant", content: "กำลังดำเนินการตามแผน" }
    ]);
    assert.equal(result.success, true, continuation);
    assert.equal(result.signals.referencesPreviousContext, true, continuation);
    assert.equal(result.context.goalInherited, true, continuation);
    assert.equal(result.taskType, "engineering", continuation);
    assert.ok(result.semanticFrame.targets.length > 0, continuation);
  }
});

test("semantic continuation does not mistake a previous continuation for the goal anchor", () => {
  const result = buildSemanticUnderstanding("continue!", [
    { role: "user", content: "ช่วยพัฒนา API ใน GitHub" },
    { role: "assistant", content: "working on it" },
    { role: "user", content: "ต่อ!!!" }
  ]);
  assert.equal(result.context.goalInherited, true);
  assert.equal(result.taskType, "engineering");
});
