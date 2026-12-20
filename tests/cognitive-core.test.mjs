import test from "node:test";
import assert from "node:assert/strict";
import { classifyTask, prepareCognition, reviewResponse, createReflection } from "../cognitive-core.js";

test("classifies engineering and knowledge tasks", () => {
  assert.equal(classifyTask("ช่วยแก้โค้ด Cloudflare"), "engineering");
  assert.equal(classifyTask("ช่วยค้นฐานความรู้ memory"), "knowledge");
});
test("prepares plan, skills, memory and bounded history", () => {
  const result = prepareCognition({
    message: "ช่วยพัฒนาโค้ด AI",
    memories: [{ title: "ระบบ", content: "ใช้ D1" }],
    history: Array.from({ length:  12 }, (_, i) => ({ role: "user", content: String(i) }))
  });
  assert.equal(result.success, true);
  assert.equal(result.history.length, 8);
  assert.equal(result.memories.length, 1);
  assert.ok(result.plan.length >= 4);
  assert.equal(result.policy.knowledgeRequiresReview, true);
});
test("rejects empty input and answer", () => {
  assert.equal(prepareCognition({ message: "" }).success, false);
  assert.equal(reviewResponse({ answer: "" }).success, false);
});
test("reflection is pending review and validates ratings", () => {
  const result = createReflection({ message: "ถาม", answer: "คำตอบ", rating: 5 });
  assert.equal(result.event.status, "pending_review");
  assert.equal(result.requiresHumanApproval, true);
  assert.equal(createReflection({ message: "ถาม", answer: "ตอบ", rating: 9 }).success, false);
});
