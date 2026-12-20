import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeQuery,
  createKnowledgeRecord,
  evaluateKnowledge,
  recordFeedback,
  suggestImprovement,
  validateSource
} from "../learning-engine.js";

test("query analysis preserves Thai text and creates bounded retrieval terms", () => {
  const result = analyzeQuery("ช่วยค้นหาความรู้เกี่ยวกับฐานข้อมูล Universe AI");
  assert.equal(result.success, true);
  assert.equal(result.language, "th");
  assert.match(result.normalizedQuery, /universe ai/);
  assert.ok(result.searchTerms.length <= 20);
  assert.ok(result.searchTerms.includes("database"));
});

test("query analysis rejects empty input", () => {
  assert.deepEqual(analyzeQuery("   "), { success: false, error: "กรุณาป้อนคำถาม" });
});

test("source validation requires HTTPS and exact or subdomain allowlist matches", () => {
  assert.equal(validateSource("https://docs.example.com/guide", ["example.com"]).valid, true);
  assert.equal(validateSource("https://notexample.com", ["example.com"]).valid, false);
  assert.equal(validateSource("http://example.com", ["example.com"]).valid, false);
  assert.equal(validateSource("not a url", ["example.com"]).valid, false);
});

test("new knowledge remains pending review regardless of source metadata", () => {
  const result = createKnowledgeRecord({
    title: "Verified concept",
    content: "A concise knowledge entry.",
    source: "https://docs.example.com",
    category: "engineering"
  });
  assert.equal(result.success, true);
  assert.equal(result.record.status, "pending_review");
  assert.ok(result.record.id.startsWith("universe_"));
  assert.ok(result.record.createdAt);
});

test("knowledge creation rejects empty and overlong content", () => {
  assert.equal(createKnowledgeRecord({ content: " " }).success, false);
  assert.equal(createKnowledgeRecord({ content: "x".repeat(12001) }).success, false);
});

test("evidence scoring validates ranges and never bypasses human approval", () => {
  const eligible = evaluateKnowledge({ relevance: 1, reliability: 1, completeness: 1 });
  assert.equal(eligible.score, 1);
  assert.equal(eligible.recommendedStatus, "eligible_for_review");
  assert.equal(eligible.requiresHumanApproval, true);
  assert.equal(evaluateKnowledge({ relevance: 2, reliability: 0, completeness: 0 }).success, false);
});

test("feedback records validate ratings and bound stored text", () => {
  const result = recordFeedback({
    question: "q".repeat(3000),
    answer: "a".repeat(6000),
    comment: "c".repeat(1200),
    rating: 5
  });
  assert.equal(result.success, true);
  assert.equal(result.feedback.question.length, 2000);
  assert.equal(result.feedback.answer.length, 5000);
  assert.equal(result.feedback.comment.length, 1000);
  assert.equal(result.feedback.status, "recorded");
  assert.equal(recordFeedback({ rating: 6 }).success, false);
});

test("improvement suggestions handle empty, low and high rating samples", () => {
  const empty = suggestImprovement([]);
  assert.equal(empty.sampleSize, 0);
  assert.equal(empty.requiresHumanApproval, true);
  const low = suggestImprovement([{ rating: 1 }, { rating: 2 }]);
  assert.equal(low.averageRating, 1.5);
  assert.ok(low.suggestions.includes("ตรวจสอบความถูกต้องของคำตอบ"));
  const high = suggestImprovement([{ rating: 5 }, { rating: 4 }]);
  assert.equal(high.averageRating, 4.5);
  assert.equal(high.requiresHumanApproval, true);
  assert.equal(suggestImprovement([{ rating: 0 }]).success, false);
});
