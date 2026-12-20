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
  const completed = completeDevelopmentStage(workflow, stageId, proof, completedAt);
  if (!completed.valid) return completed;
  const history = Array.isArray(workflow.gateHistory) ? workflow.gateHistory.slice(-19) : [];
  for (let index = 0; index < history.length; index++) {
    if (history[index].type === type && history[index].status === "open") {
      history[index] = {
        ...history[index],
        status: "resolved",
        resolution: detail,
        resolvedAt: clean(completedAt, 40),
        resolutionReference: url
      };
    }
  }
  history.push({
    type: String(type), stage: stageId, status: "verified",
    summary: detail, reference: url, recordedAt: clean(completedAt, 40)
  });
  return { ...completed, workflow: { ...completed.workflow, lastGateFailure: null, gateHistory: history.slice(-20) } };
}


const TASK_PRIORITY_RULES = Object.freeze([
  { pattern: /security|secure|ความปลอดภัย|ช่องโหว่|secret|credential/i, score: 100, reason: "ความปลอดภัย" },
  { pattern: /auth|permission|authorization|สิทธิ์|ยืนยันตัวตน/i, score: 90, reason: "การควบคุมสิทธิ์" },
  { pattern: /migration|database|\bd1\b|schema|ฐานข้อมูล/i, score: 80, reason: "ความเสี่ยงข้อมูลและ Schema" },
  { pattern: /api|worker|endpoint|backend/i, score: 70, reason: "โครงสร้าง API/Backend" },
  { pattern: /test|regression|ci|ทดสอบ/i, score: 60, reason: "ความน่าเชื่อถือและการทดสอบ" },
  { pattern: /performance|latency|speed|ประสิทธิภาพ|ความเร็ว/i, score: 50, reason: "ประสิทธิภาพ" },
  { pattern: /ui|ux|mobile|interface|หน้าจอ/i, score: 40, reason: "ประสบการณ์ใช้งาน" }
]);

export function prioritizeDevelopmentTasks(items = []) {
  if (!Array.isArray(items)) return [];
  return items.map((value, index) => {
    const title = clean(value, 500);
    const rule = TASK_PRIORITY_RULES.find(item => item.pattern.test(title));
    return {
      title,
      originalIndex: index,
      priorityScore: rule?.score ?? 30,
      priority: (rule?.score ?? 30) >= 90 ? "high" : (rule?.score ?? 30) >= 60 ? "medium" : "normal",
      reason: rule?.reason ?? "งานทั่วไป"
    };
  }).filter(item => item.title).sort((a, b) => b.priorityScore - a.priorityScore || a.originalIndex - b.originalIndex)
    .map(({ originalIndex, ...item }) => item);
}

export function analyzeWorkflowBlockers(workflow) {
  const summary = summarizeDevelopmentWorkflow(workflow);
  const failed = workflow?.lastGateFailure;
  const blockers = [];
  if (failed && typeof failed === "object") {
    blockers.push({
      type: failed.type || "unknown",
      stage: failed.stage || summary.nextStage,
      summary: clean(failed.summary, 300),
      reference: clean(failed.reference, 300),
      recommendation: "แก้สาเหตุและรันการตรวจเดิมอีกครั้ง ก่อนเลื่อนขั้นตอน"
    });
  }
  if (summary.nextStage === "human-approval") {
    blockers.push({
      type: "human-approval",
      stage: "human-approval",
      summary: "รอการอนุมัติจากมนุษย์",
      reference: "",
      recommendation: "ตรวจหลักฐานทุกขั้นและให้ผู้มีอำนาจอนุมัติก่อน Release"
    });
  }
  if (summary.nextStage === "release") {
    blockers.push({
      type: "release",
      stage: "release",
      summary: "ยังไม่บันทึกผลเผยแพร่และตรวจสอบหลังเผยแพร่",
      reference: "",
      recommendation: "ดำเนินการ Release ผ่านช่องทางที่ได้รับอนุญาต แล้วบันทึก URL/ผลตรวจจริง"
    });
  }
  return {
    status: blockers.length ? "blocked" : summary.status,
    blockers,
    nextStage: summary.nextStage,
    nextTitle: summary.nextTitle
  };
}

export function recordWorkflowGateFailure(workflow, { type, summary, reference = "", recordedAt = new Date().toISOString() } = {}) {
  const stageId = AUTOMATED_STAGE_TYPES[String(type || "")];
  if (!stageId || !Array.isArray(workflow?.stages)) return { valid: false, reason: "หลักฐานความล้มเหลวไม่รองรับ" };
  const current = workflow.stages.find(stage => stage.status === "ready");
  if (!current || current.id !== stageId) return { valid: false, reason: "ผลตรวจไม่ตรงกับขั้นตอนปัจจุบัน" };
  const detail = clean(summary, 300);
  if (detail.length < 4) return { valid: false, reason: "รายละเอียดความล้มเหลวสั้นเกินไป" };
  return {
    valid: true,
    workflow: {
      ...workflow,
      gateHistory: [...(Array.isArray(workflow.gateHistory) ? workflow.gateHistory : []), {
        type: String(type), stage: stageId, status: "open", summary: detail,
        reference: clean(reference, 300), recordedAt: clean(recordedAt, 40)
      }].slice(-20),
      lastGateFailure: {
        type: String(type),
        stage: stageId,
        summary: detail,
        reference: clean(reference, 300),
        recordedAt: clean(recordedAt, 40)
      },
      updatedAt: clean(recordedAt, 40)
    }
  };
}


export function summarizeGateHistory(workflow) {
  const history = Array.isArray(workflow?.gateHistory) ? workflow.gateHistory.slice(-20) : [];
  const failures = history.filter(item => item.status === "open" || item.status === "resolved");
  const verified = history.filter(item => item.status === "verified").length;
  const resolved = failures.filter(item => item.status === "resolved").length;
  const open = failures.filter(item => item.status === "open").length;
  const keys = failures.map(item => String(item.type) + ":" + String(item.summary).trim().toLowerCase());
  const repeated = [...new Set(keys.filter((key, index) => keys.indexOf(key) !== index))];
  return {
    totalEvents: history.length,
    verified,
    resolved,
    open,
    recurringPatterns: repeated.slice(0, 10),
    recent: history.slice(-5).reverse().map(item => ({
      type: clean(item.type, 40),
      stage: clean(item.stage, 40),
      status: item.status === "resolved" || item.status === "verified" ? item.status : "open",
      summary: clean(item.summary, 200),
      resolution: clean(item.resolution, 200),
      recordedAt: clean(item.recordedAt, 40)
    }))
  };
}


const ADAPTIVE_FAILURE_CATEGORIES = new Set(["transient", "dependency", "configuration", "unknown"]);
const MAX_ADAPTIVE_HISTORY = 20;
const cleanTaskIds = value => Array.isArray(value)
  ? [...new Set(value.filter(id => typeof id === "string" && id.length > 0 && id.length <= 128))].slice(0, 200)
  : [];

export function recordAdaptivePlanAnalysis(workflow, result, recordedAt = new Date().toISOString()) {
  if (!workflow || !Array.isArray(workflow.stages) || result?.valid !== true
    || typeof result.failedTaskId !== "string" || !result.failedTaskId
    || !ADAPTIVE_FAILURE_CATEGORIES.has(result.failureCategory)) {
    return { valid: false, reason: "ผลวิเคราะห์แผนไม่ถูกต้องหรือไม่มี Workflow" };
  }
  const event = {
    failedTaskId: clean(result.failedTaskId, 128),
    failedTaskTitle: clean(result.failedTaskTitle, 160),
    failureCategory: result.failureCategory,
    failureReason: clean(result.failureReason, 240),
    directImpactTaskIds: cleanTaskIds(result.directImpactTaskIds),
    indirectImpactTaskIds: cleanTaskIds(result.indirectImpactTaskIds),
    independentReadyTaskIds: cleanTaskIds(result.independentReadyTaskIds),
    retryRecommended: result.retryRecommended === true,
    approvalRequired: true,
    reviewStatus: "pending",
    reviewedAt: null,
    stateChanged: false,
    recordedAt: clean(recordedAt, 40)
  };
  const history = Array.isArray(workflow.adaptivePlanHistory) ? workflow.adaptivePlanHistory : [];
  return {
    valid: true,
    workflow: {
      ...workflow,
      adaptivePlanHistory: [...history, event].slice(-MAX_ADAPTIVE_HISTORY),
      updatedAt: event.recordedAt
    },
    event
  };
}


export function reviewAdaptivePlanAnalysis(workflow, historyIndex, decision, reviewedAt = new Date().toISOString()) {
  const history = Array.isArray(workflow?.adaptivePlanHistory) ? workflow.adaptivePlanHistory : [];
  if (!Number.isInteger(historyIndex) || historyIndex < 0 || historyIndex >= history.length) {
    return { valid: false, reason: "ไม่พบรายการวิเคราะห์ที่ต้องการตรวจสอบ" };
  }
  if (decision !== "approve" && decision !== "reject") {
    return { valid: false, reason: "คำสั่งตรวจสอบไม่ถูกต้อง" };
  }
  const entry = history[historyIndex];
  if ((entry.reviewStatus || "pending") !== "pending") {
    return { valid: false, reason: "รายการนี้ผ่านการตรวจสอบแล้ว" };
  }
  const updated = history.map((item, index) => index === historyIndex
    ? { ...item, reviewStatus: decision === "approve" ? "approved" : "rejected", reviewedAt: clean(reviewedAt, 40) }
    : item);
  return {
    valid: true,
    workflow: { ...workflow, adaptivePlanHistory: updated, updatedAt: clean(reviewedAt, 40) }
  };
}

export function prioritizeDevelopmentTasksWithAdaptiveHistory(items = [], workflow, memory) {
  const base = prioritizeDevelopmentTasks(items);
  const history = Array.isArray(workflow?.adaptivePlanHistory) ? workflow.adaptivePlanHistory.slice(-MAX_ADAPTIVE_HISTORY) : [];
  const approved = history.filter(item => item.reviewStatus === "approved" && ADAPTIVE_FAILURE_CATEGORIES.has(item.failureCategory));
  const lessons = Array.isArray(memory?.lessons) ? memory.lessons.filter(item =>
    item && item.status === "approved" && item.stage === "adaptive-recovery"
  ).slice(-50) : [];
  return base.map(item => {
    const key = item.title.toLocaleLowerCase().replace(/\s+/g, " ").trim();
    const repeats = approved.filter(entry =>
      clean(entry.failedTaskTitle, 160).toLocaleLowerCase().replace(/\s+/g, " ").trim() === key
    ).length;
    const matchingLessons = lessons.filter(lesson =>
      clean(lesson.title, 120).replace(/^ผลทบทวน:\s*/i, "").toLocaleLowerCase().replace(/\s+/g, " ").trim() === key
    );
    const outcomes = matchingLessons.flatMap(lesson => Array.isArray(lesson.tags) ? lesson.tags : []);
    const persistent = outcomes.includes("persistent");
    const uncertain = outcomes.includes("uncertain");
    const recovered = outcomes.includes("recovered");
    const historyBoost = repeats >= 2 ? Math.min(25, 10 + (repeats - 2) * 5) : 0;
    const lessonBoost = matchingLessons.length ? 5 : 0;
    const score = item.priorityScore + historyBoost + lessonBoost;
    const learningRisk = persistent ? "high" : uncertain ? "medium" : "normal";
    const learningRiskSignal = persistent
      ? "คำเตือน: มีบทเรียนที่ระบุว่าปัญหายังคงอยู่ · ต้องตรวจหลักฐานล่าสุด"
      : uncertain
        ? "ควรระวัง: ผลการแก้ไขเดิมยังไม่แน่ชัด · ตรวจสอบก่อนดำเนินงาน"
        : recovered
          ? "มีบทเรียนว่าเคยแก้ไขได้ · ตรวจสอบว่าเงื่อนไขปัจจุบันยังตรงกัน"
          : "";
    return {
      ...item,
      priorityScore: score,
      priority: score >= 90 ? "high" : score >= 60 ? "medium" : "normal",
      historySignal: repeats >= 2
        ? "มีรายงานปัญหาซ้ำที่ผ่านการอนุมัติ " + repeats + " ครั้ง · ควรตรวจสอบ ไม่ใช่ข้อสรุปสาเหตุ"
        : "",
      learningSignal: matchingLessons.length
        ? "มีบทเรียนการแก้ไขที่อนุมัติแล้ว " + matchingLessons.length + " รายการ · เพิ่มน้ำหนักคำแนะนำ 5 คะแนน"
        : "",
      learningRisk,
      learningRiskSignal
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore);
}


export function buildDevelopmentDecisionReport(items = [], workflow, memory) {
  const ranked = prioritizeDevelopmentTasksWithAdaptiveHistory(items, workflow, memory);
  const decisions = ranked.map(task => {
    const reasons = [task.reason + " · คะแนนพื้นฐาน " + task.priorityScore];
    if (task.historySignal) reasons.push(task.historySignal);
    if (task.learningSignal) reasons.push(task.learningSignal);
    if (task.learningRiskSignal) reasons.push(task.learningRiskSignal);
    const decision = task.learningRisk === "high" ? "review-before-action"
      : task.priority === "high" ? "prioritize"
        : task.learningRisk === "medium" ? "verify-first" : "normal";
    const recommendation = decision === "review-before-action"
      ? "ทบทวนหลักฐานล่าสุดและแผนแก้ไขก่อนเริ่มงาน"
      : decision === "verify-first" ? "ตรวจสอบสถานะปัจจุบันก่อนจัดสรรงาน"
        : decision === "prioritize" ? "จัดไว้ในลำดับต้นตามกฎความสำคัญ"
          : "ดำเนินตามลำดับปกติและตรวจหลักฐานตามขั้นตอน";
    return { ...task, decision, recommendation,
      decisionReasons: reasons.slice(0, 5).map(reason => clean(reason, 240)),
      signalStrength: reasons.length >= 3 ? "multiple-reviewed-signals" : reasons.length === 2 ? "single-reviewed-signal" : "priority-rule-only"
    };
  });
  return { items: decisions, summary: {
    total: decisions.length,
    prioritize: decisions.filter(item => item.decision === "prioritize").length,
    verifyFirst: decisions.filter(item => item.decision === "verify-first").length,
    reviewBeforeAction: decisions.filter(item => item.decision === "review-before-action").length,
    normal: decisions.filter(item => item.decision === "normal").length,
    automaticActions: 0, humanApprovalRequired: true
  }};
}

const ADAPTIVE_RECOVERY_OUTCOMES = new Set(["recovered", "persistent", "uncertain"]);

export function recordAdaptiveRecoveryAssessment(workflow, historyIndex, {
  outcome, evidence, commitSha = "", assessedAt = new Date().toISOString()
} = {}) {
  const history = Array.isArray(workflow?.adaptivePlanHistory) ? workflow.adaptivePlanHistory : [];
  if (!Number.isInteger(historyIndex) || historyIndex < 0 || historyIndex >= history.length) {
    return { valid: false, reason: "ไม่พบประวัติความล้มเหลวที่ต้องการประเมิน" };
  }
  if (history[historyIndex].reviewStatus !== "approved") {
    return { valid: false, reason: "ต้องอนุมัติประวัติความล้มเหลวก่อนประเมินผลการแก้ไข" };
  }
  if (!ADAPTIVE_RECOVERY_OUTCOMES.has(outcome)) {
    return { valid: false, reason: "ผลประเมินต้องเป็น recovered, persistent หรือ uncertain" };
  }
  const proof = clean(evidence, 500);
  if (proof.length < 8) return { valid: false, reason: "กรุณาระบุหลักฐานอย่างน้อย 8 ตัวอักษร" };
  const sha = clean(commitSha, 40);
  if (sha && !/^[a-f0-9]{40}$/i.test(sha)) {
    return { valid: false, reason: "Commit SHA ต้องเป็นเลขฐานสิบหก 40 ตัวอักษร" };
  }
  const entry = history[historyIndex];
  if (entry.recoveryAssessment?.reviewStatus === "approved") {
    return { valid: false, reason: "ผลประเมินรายการนี้ได้รับการอนุมัติแล้ว" };
  }
  const assessment = {
    outcome, evidence: proof, commitSha: sha,
    reviewStatus: "pending", reviewedAt: null,
    assessedAt: clean(assessedAt, 40)
  };
  const updated = history.map((item, index) => index === historyIndex
    ? { ...item, recoveryAssessment: assessment }
    : item);
  return { valid: true, workflow: { ...workflow, adaptivePlanHistory: updated, updatedAt: assessment.assessedAt }, assessment };
}

export function reviewAdaptiveRecoveryAssessment(workflow, historyIndex, decision, reviewedAt = new Date().toISOString()) {
  const history = Array.isArray(workflow?.adaptivePlanHistory) ? workflow.adaptivePlanHistory : [];
  if (!Number.isInteger(historyIndex) || historyIndex < 0 || historyIndex >= history.length) {
    return { valid: false, reason: "ไม่พบผลประเมินที่ต้องการทบทวน" };
  }
  if (decision !== "approve" && decision !== "reject") {
    return { valid: false, reason: "คำสั่งทบทวนไม่ถูกต้อง" };
  }
  const assessment = history[historyIndex].recoveryAssessment;
  if (!assessment || assessment.reviewStatus !== "pending") {
    return { valid: false, reason: "ไม่มีผลประเมินที่รอทบทวน" };
  }
  const updated = history.map((item, index) => index === historyIndex
    ? { ...item, recoveryAssessment: { ...assessment, reviewStatus: decision === "approve" ? "approved" : "rejected", reviewedAt: clean(reviewedAt, 40) } }
    : item);
  return { valid: true, workflow: { ...workflow, adaptivePlanHistory: updated, updatedAt: clean(reviewedAt, 40) } };
}

export function summarizeAdaptivePlanHistory(workflow) {
  const history = Array.isArray(workflow?.adaptivePlanHistory)
    ? workflow.adaptivePlanHistory.slice(-MAX_ADAPTIVE_HISTORY) : [];
  const counts = { transient: 0, dependency: 0, configuration: 0, unknown: 0 };
  history.forEach(item => {
    if (ADAPTIVE_FAILURE_CATEGORIES.has(item.failureCategory)) counts[item.failureCategory]++;
  });
  return {
    total: history.length,
    categories: counts,
    recent: history.slice(-5).reverse().map(item => ({
      failedTaskId: clean(item.failedTaskId, 128),
      failedTaskTitle: clean(item.failedTaskTitle, 160),
      failureCategory: ADAPTIVE_FAILURE_CATEGORIES.has(item.failureCategory) ? item.failureCategory : "unknown",
      directImpactCount: cleanTaskIds(item.directImpactTaskIds).length,
      indirectImpactCount: cleanTaskIds(item.indirectImpactTaskIds).length,
      independentReadyCount: cleanTaskIds(item.independentReadyTaskIds).length,
      retryRecommended: item.retryRecommended === true,
      reviewStatus: item.reviewStatus === "approved" || item.reviewStatus === "rejected" ? item.reviewStatus : "pending",
      recordedAt: clean(item.recordedAt, 40)
    }))
  };
}
