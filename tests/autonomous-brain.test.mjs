import test from "node:test";
import assert from "node:assert/strict";
import { buildAutonomousDecision } from "../worker-standalone.js";

test("builds an internal plan without requiring an external model", () => {
  const result = buildAutonomousDecision({ message: "ช่วยวางแผนพัฒนา Universe AI" });
  assert.equal(result.success, true);
  assert.equal(result.engine, "universe-autonomous-brain");
  assert.equal(result.mode, "internal_deterministic_reasoning");
  assert.equal(result.modelPolicy.required, false);
  assert.equal(result.modelPolicy.dependency, "none_for_classification_planning_and_policy");
  assert.ok(result.workflow.steps.length >= 4);
});

test("uses approved knowledge as optional internal context", () => {
  const result = buildAutonomousDecision({ message: "ค้นฐานความรู้ของระบบ", knowledgeCount: 3 });
  assert.equal(result.mode, "internal_reasoning_with_retrieval");
  assert.equal(result.context.evidenceAvailable, true);
});

test("discloses evidence gaps for research without retrieved knowledge", () => {
  const result = buildAutonomousDecision({ message: "ค้นคว้าข้อมูลและแหล่งอ้างอิง" });
  assert.equal(result.readiness, "needs_evidence");
  assert.equal(result.context.evidenceGap, true);
  assert.equal(result.modelPolicy.required, false);
});

test("requires human approval for production and destructive actions", () => {
  for (const message of ["ช่วย deploy production", "ลบข้อมูลทั้งหมด"]) {
    const result = buildAutonomousDecision({ message });
    assert.equal(result.risk.requiresHumanApproval, true);
    assert.equal(result.readiness, "awaiting_human_approval");
    assert.equal(result.risk.externalActionExecuted, false);
  }
});

test("detects destructive operations across Thai and English phrasing", () => {
  for (const message of [
    "ล้างข้อมูลทั้งหมด",
    "รีเซ็ตฐานข้อมูล",
    "truncate the database",
    "remove all user records"
  ]) {
    const result = buildAutonomousDecision({ message });
    assert.equal(result.risk.requiresHumanApproval, true, message);
    assert.equal(result.risk.signals.includes("destructive_change"), true, message);
  }
});

test("requires approval for production mutations but not informational discussion", () => {
  for (const message of [
    "modify production config",
    "แก้ไข production settings",
    "migrate the production database"
  ]) {
    const result = buildAutonomousDecision({ message });
    assert.equal(result.risk.requiresHumanApproval, true, message);
    assert.equal(result.risk.signals.includes("production_change"), true, message);
  }
  const informational = buildAutonomousDecision({ message: "อธิบายว่า production environment คืออะไร" });
  assert.equal(informational.risk.requiresHumanApproval, false);
});

test("requires approval when the caller requests an external action", () => {
  const result = buildAutonomousDecision({ message: "ตรวจสถานะระบบ", requestsExternalAction: true });
  assert.equal(result.risk.requiresHumanApproval, true);
});

test("bounds context counters and rejects invalid input", () => {
  const result = buildAutonomousDecision({
    message: "วิเคราะห์ระบบ",
    knowledgeCount: 1000,
    historyCount: 99,
    externalModelAvailable: true
  });
  assert.equal(result.context.approvedKnowledgeCount, 100);
  assert.equal(result.context.historyMessagesUsed, 8);
  assert.equal(result.modelPolicy.externalModelAvailable, true);
  assert.equal(result.modelPolicy.required, false);
  assert.equal(buildAutonomousDecision({ message: "" }).success, false);
  assert.equal(buildAutonomousDecision({ message: "x".repeat(12001) }).success, false);
});

test("labels the engine as bounded deterministic reasoning, not a language model", () => {
  const result = buildAutonomousDecision({ message: "อธิบายระบบ" });
  assert.equal(result.autonomyLevel, "bounded_deterministic");
  assert.ok(result.limitations.some(item => item.includes("ไม่ใช่โมเดลภาษาที่เข้าใจความหมายทั่วไป")));
});

test("uses inherited engineering goal to select the engineering workflow",()=>{
  const history=[
    {role:"user",content:"ช่วยพัฒนา GitHub Actions API และ Cloudflare Worker"},
    {role:"assistant",content:"เพิ่ม semantic context แล้ว"},
    {role:"user",content:"ต่อ"},
    {role:"assistant",content:"ติดตาม active goal แล้ว"}
  ];
  const result=buildAutonomousDecision({message:"ต่อ",history,historyCount:4});
  assert.equal(result.taskType,"engineering");
  assert.equal(result.workflow.taskType,"engineering");
  assert.equal(result.context.continuationDetected,true);
  assert.equal(result.context.activeGoalInherited,true);
  assert.match(result.context.activeGoal,/GitHub Actions API/);
  assert.equal(result.risk.externalActionExecuted,false);
});
test("does not inherit an old engineering goal into a new explicit explanation",()=>{
  const history=[{role:"user",content:"ช่วยพัฒนา API"},{role:"assistant",content:"ได้ครับ"}];
  const result=buildAutonomousDecision({message:"อธิบายคำว่า latency",history});
  assert.equal(result.context.activeGoalInherited,false);
  assert.equal(result.context.activeGoal,null);
  assert.equal(result.taskType,"general");
});
