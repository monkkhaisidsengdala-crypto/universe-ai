export const MAX_WORKFLOW_STEPS = 12;
export const MAX_WORKFLOW_GOAL_LENGTH = 1000;
export const MAX_STAGE_EVIDENCE_LENGTH = 500;

export const DEVELOPMENT_STAGES = Object.freeze([
  { id: "planning", title: "วางแผนและกำหนดขอบเขต", requiresEvidence: true },
  { id: "task-breakdown", title: "แตกงานและจัดลำดับ", requiresEvidence: true },
  { id: "implementation", title: "พัฒนาโค้ดและบันทึกข้อเสนอ", requiresEvidence: true },
  { id: "patch-validation", title: "ตรวจรูปแบบ Patch และความปลอดภัย", requiresEvidence: true },
  { id: "code-review", title: "ทบทวนโค้ดและความเสี่ยง", requiresEvidence: true },
  { id: "regression-tests", title: "ทดสอบ Regression และ CI", requiresEvidence: true },
  { id: "human-approval", title: "อนุมัติโดยมนุษย์", requiresEvidence: true },
  { id: "release", title: "เผยแพร่และตรวจสอบหลังเผยแพร่", requiresEvidence: true }
]);

const clean = (value, max) => String(value ?? "").trim().slice(0, max);

export function createDevelopmentWorkflow({ goal, planSteps = [], createdAt = new Date().toISOString() } = {}) {
  const normalizedGoal = clean(goal, MAX_WORKFLOW_GOAL_LENGTH);
  if (!normalizedGoal) return { valid: false, reason: "กรุณาระบุเป้าหมายการพัฒนา" };
  const steps = Array.isArray(planSteps)
    ? [...new Set(planSteps.map(item => clean(item, 500)).filter(Boolean))].slice(0, MAX_WORKFLOW_STEPS)
    : [];
  return {
    valid: true,
    workflow: {
      id: "dev-" + clean(createdAt, 40).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
      goal: normalizedGoal,
      planSteps: steps,
      createdAt: clean(createdAt, 40),
      updatedAt: clean(createdAt, 40),
      stages: DEVELOPMENT_STAGES.map((stage, index) => ({
        ...stage,
        status: index === 0 ? "ready" : "blocked",
        evidence: "",
        completedAt: null
      }))
    }
  };
}

export function completeDevelopmentStage(workflow, stageId, evidence, completedAt = new Date().toISOString()) {
  if (!workflow || !Array.isArray(workflow.stages)) return { valid: false, reason: "ไม่พบ Workflow ที่ถูกต้อง" };
  const index = workflow.stages.findIndex(stage => stage.id === stageId);
  if (index < 0) return { valid: false, reason: "ไม่รู้จักขั้นตอนนี้" };
  const stage = workflow.stages[index];
  if (stage.status === "done") return { valid: false, reason: "ขั้นตอนนี้เสร็จแล้ว" };
  const next = workflow.stages.find(item => item.status !== "done");
  if (!next || next.id !== stageId) return { valid: false, reason: "ต้องทำขั้นตอนก่อนหน้าให้เสร็จก่อน" };
  const proof = clean(evidence, MAX_STAGE_EVIDENCE_LENGTH);
  if (proof.length < 4) return { valid: false, reason: "กรุณาระบุหลักฐานหรือผลตรวจอย่างน้อย 4 ตัวอักษร" };
  const stages = workflow.stages.map(item => ({ ...item }));
  stages[index] = { ...stage, status: "done", evidence: proof, completedAt: clean(completedAt, 40) };
  const following = stages[index + 1];
  if (following) following.status = "ready";
  return {
    valid: true,
    workflow: { ...workflow, stages, updatedAt: clean(completedAt, 40) }
  };
}

export function summarizeDevelopmentWorkflow(workflow) {
  const stages = Array.isArray(workflow?.stages) ? workflow.stages : [];
  const completed = stages.filter(stage => stage.status === "done").length;
  const next = stages.find(stage => stage.status !== "done") || null;
  return {
    total: stages.length,
    completed,
    remaining: stages.length - completed,
    progressPercent: stages.length ? Math.round(completed / stages.length * 100) : 0,
    nextStage: next?.id || null,
    nextTitle: next?.title || "Workflow เสร็จครบทุกขั้นตอน",
    status: completed === stages.length && stages.length ? "completed" : completed ? "in_progress" : "ready"
  };
}

const AUTOMATED_STAGE_TYPES = Object.freeze({
  "patch-validation": "patch-validation",
  "code-review": "code-review",
  "regression-tests": "regression-tests"
});

export function applyAutomatedWorkflowEvidence(workflow, { type, success, summary, reference = "", completedAt = new Date().toISOString() } = {}) {
  const stageId = AUTOMATED_STAGE_TYPES[String(type || "")];
  if (!stageId) return { valid: false, reason: "ไม่รองรับชนิดหลักฐานอัตโนมัตินี้" };
  if (success !== true) return { valid: false, reason: "ผลตรวจไม่ผ่าน จึงไม่เลื่อน Workflow" };
  const current = Array.isArray(workflow?.stages) ? workflow.stages.find(stage => stage.status === "ready") : null;
  if (!current || current.id !== stageId) return { valid: false, reason: "หลักฐานนี้ยังไม่ตรงกับขั้นตอนที่กำลังรอ" };
  const detail = clean(summary, 300);
  const url = clean(reference, 300);
  if (detail.length < 4) return { valid: false, reason: "หลักฐานสรุปสั้นเกินไป" };
  const proof = url ? detail + " · " + url : detail;
  return completeDevelopmentStage(workflow, stageId, proof, completedAt);
}
