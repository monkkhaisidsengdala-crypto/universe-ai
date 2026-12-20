import test from "node:test";
import assert from "node:assert/strict";
import {
  createDevelopmentWorkflow,
  completeDevelopmentStage,
  summarizeDevelopmentWorkflow,
  DEVELOPMENT_STAGES
} from "../development-orchestrator-core.js";

test("creates a bounded workflow with sequential stages", () => {
  const result = createDevelopmentWorkflow({ goal: "เพิ่มระบบ orchestrator", planSteps: Array.from({ length: 20 }, (_, i) => "งาน " + i), createdAt: "2026-12-20T12:00:00.000Z" });
  assert.equal(result.valid, true);
  assert.equal(result.workflow.planSteps.length, 12);
  assert.equal(result.workflow.stages.length, DEVELOPMENT_STAGES.length);
  assert.equal(result.workflow.stages[0].status, "ready");
  assert.equal(result.workflow.stages[1].status, "blocked");
});

test("rejects an empty goal and unknown stage", () => {
  assert.equal(createDevelopmentWorkflow({ goal: " " }).valid, false);
  const workflow = createDevelopmentWorkflow({ goal: "goal" }).workflow;
  assert.equal(completeDevelopmentStage(workflow, "unknown", "proof").valid, false);
});

test("requires prior stages and evidence before completing a stage", () => {
  const workflow = createDevelopmentWorkflow({ goal: "goal" }).workflow;
  assert.equal(completeDevelopmentStage(workflow, "task-breakdown", "done").valid, false);
  assert.equal(completeDevelopmentStage(workflow, "planning", "x").valid, false);
  const result = completeDevelopmentStage(workflow, "planning", "แผนได้รับการตรวจแล้ว", "2026-12-20T12:01:00Z");
  assert.equal(result.valid, true);
  assert.equal(result.workflow.stages[0].status, "done");
  assert.equal(result.workflow.stages[1].status, "ready");
});

test("requires human approval stage in sequence and does not auto-complete it", () => {
  let workflow = createDevelopmentWorkflow({ goal: "release" }).workflow;
  for (const stage of DEVELOPMENT_STAGES.slice(0, 6)) {
    const result = completeDevelopmentStage(workflow, stage.id, "ตรวจสอบ " + stage.id);
    assert.equal(result.valid, true);
    workflow = result.workflow;
  }
  assert.equal(workflow.stages[6].id, "human-approval");
  assert.equal(workflow.stages[6].status, "ready");
  assert.equal(workflow.stages[7].status, "blocked");
});

test("summarizes progress without claiming deployment", () => {
  const workflow = createDevelopmentWorkflow({ goal: "goal" }).workflow;
  assert.deepEqual(summarizeDevelopmentWorkflow(workflow), {
    total: 8, completed: 0, remaining: 8, progressPercent: 0,
    nextStage: "planning", nextTitle: "วางแผนและกำหนดขอบเขต", status: "ready"
  });
});

import { applyAutomatedWorkflowEvidence } from "../development-orchestrator-core.js";

test("automated evidence advances only its matching ready stage", () => {
  const workflow = createDevelopmentWorkflow({ goal: "automated gates" }).workflow;
  const wrong = applyAutomatedWorkflowEvidence(workflow, {
    type: "code-review", success: true, summary: "Review completed"
  });
  assert.equal(wrong.valid, false);
  const plan = completeDevelopmentStage(workflow, "planning", "Plan reviewed").workflow;
  const tasks = completeDevelopmentStage(plan, "task-breakdown", "Tasks created").workflow;
  const implementation = completeDevelopmentStage(tasks, "implementation", "Code proposal ready").workflow;
  const patch = applyAutomatedWorkflowEvidence(implementation, {
    type: "patch-validation", success: true, summary: "Unified diff structure passed"
  });
  assert.equal(patch.valid, true);
  assert.equal(patch.workflow.stages[3].status, "done");
  assert.equal(patch.workflow.stages[4].status, "ready");
});

test("failed or unsupported automated evidence never advances a stage", () => {
  const workflow = createDevelopmentWorkflow({ goal: "automated gates" }).workflow;
  assert.equal(applyAutomatedWorkflowEvidence(workflow, {
    type: "patch-validation", success: false, summary: "Patch invalid"
  }).valid, false);
  assert.equal(applyAutomatedWorkflowEvidence(workflow, {
    type: "unknown", success: true, summary: "Something passed"
  }).valid, false);
});

test("automated evidence can advance review and CI only in sequence", () => {
  let workflow = createDevelopmentWorkflow({ goal: "complete automated gates" }).workflow;
  for (const [stage, proof] of [
    ["planning", "Plan approved"],
    ["task-breakdown", "Tasks prioritized"],
    ["implementation", "Implementation proposal ready"]
  ]) {
    const result = completeDevelopmentStage(workflow, stage, proof);
    assert.equal(result.valid, true);
    workflow = result.workflow;
  }
  for (const [type, summary] of [
    ["patch-validation", "Patch structure passed"],
    ["code-review", "Static review completed"],
    ["regression-tests", "Universe AI tests passed on main"]
  ]) {
    const result = applyAutomatedWorkflowEvidence(workflow, { type, success: true, summary });
    assert.equal(result.valid, true, type);
    workflow = result.workflow;
  }
  assert.equal(workflow.stages[5].status, "done");
  assert.equal(workflow.stages[6].id, "human-approval");
  assert.equal(workflow.stages[6].status, "ready");
  assert.equal(workflow.stages[7].status, "blocked");
});


import {
  prioritizeDevelopmentTasks,
  analyzeWorkflowBlockers,
  recordWorkflowGateFailure
} from "../development-orchestrator-core.js";

test("prioritizes security and data tasks ahead of general UI work", () => {
  const result = prioritizeDevelopmentTasks([
    "ปรับ UI หน้าหลัก",
    "เพิ่ม API endpoint",
    "แก้ช่องโหว่ security",
    "เพิ่ม migration ฐานข้อมูล"
  ]);
  assert.deepEqual(result.map(item => item.title), [
    "แก้ช่องโหว่ security",
    "เพิ่ม migration ฐานข้อมูล",
    "เพิ่ม API endpoint",
    "ปรับ UI หน้าหลัก"
  ]);
  assert.equal(result[0].priority, "high");
});

test("records failed automated gates as blockers without advancing stages", () => {
  const workflow = createDevelopmentWorkflow({ goal: "secure release" }).workflow;
  const prepared = completeDevelopmentStage(workflow, "planning", "Plan ready").workflow;
  const tasks = completeDevelopmentStage(prepared, "task-breakdown", "Tasks ready").workflow;
  const implementation = completeDevelopmentStage(tasks, "implementation", "Proposal ready").workflow;
  const failed = recordWorkflowGateFailure(implementation, {
    type: "patch-validation",
    summary: "Patch has an invalid hunk count",
    reference: "https://github.com/example/run/1",
    recordedAt: "2026-12-20T12:10:00Z"
  });
  assert.equal(failed.valid, true);
  assert.equal(failed.workflow.stages[3].status, "ready");
  const analysis = analyzeWorkflowBlockers(failed.workflow);
  assert.equal(analysis.status, "blocked");
  assert.equal(analysis.blockers[0].stage, "patch-validation");
  assert.match(analysis.blockers[0].recommendation, /รันการตรวจเดิม/);
});

test("highlights human approval as a release blocker", () => {
  let workflow = createDevelopmentWorkflow({ goal: "release safely" }).workflow;
  for (const stage of DEVELOPMENT_STAGES.slice(0, 6)) {
    workflow = completeDevelopmentStage(workflow, stage.id, "verified " + stage.id).workflow;
  }
  const analysis = analyzeWorkflowBlockers(workflow);
  assert.equal(analysis.status, "blocked");
  assert.equal(analysis.blockers[0].type, "human-approval");
});


import { summarizeGateHistory } from "../development-orchestrator-core.js";

test("tracks failed gates and only marks them resolved after a successful matching gate", () => {
  let workflow = createDevelopmentWorkflow({ goal: "verify recovery" }).workflow;
  workflow = completeDevelopmentStage(workflow, "planning", "Plan ready").workflow;
  workflow = completeDevelopmentStage(workflow, "task-breakdown", "Tasks ready").workflow;
  workflow = completeDevelopmentStage(workflow, "implementation", "Patch drafted").workflow;
  const failed = recordWorkflowGateFailure(workflow, {
    type: "patch-validation",
    summary: "Patch hunk count mismatch",
    recordedAt: "2026-12-20T12:20:00Z"
  });
  assert.equal(failed.valid, true);
  let history = summarizeGateHistory(failed.workflow);
  assert.equal(history.open, 1);
  assert.equal(history.resolved, 0);

  const wrongGate = applyAutomatedWorkflowEvidence(failed.workflow, {
    type: "code-review", success: true, summary: "Review completed"
  });
  assert.equal(wrongGate.valid, false);

  const recovered = applyAutomatedWorkflowEvidence(failed.workflow, {
    type: "patch-validation", success: true, summary: "Patch validation passed",
    reference: "https://github.com/example/run/2",
    completedAt: "2026-12-20T12:25:00Z"
  });
  assert.equal(recovered.valid, true);
  history = summarizeGateHistory(recovered.workflow);
  assert.equal(history.open, 0);
  assert.equal(history.resolved, 1);
  assert.equal(history.verified, 1);
  assert.equal(recovered.workflow.lastGateFailure, null);
});

test("detects recurring gate failure patterns in bounded history", () => {
  let workflow = createDevelopmentWorkflow({ goal: "repeat failures" }).workflow;
  workflow = completeDevelopmentStage(workflow, "planning", "Plan ready").workflow;
  workflow = completeDevelopmentStage(workflow, "task-breakdown", "Tasks ready").workflow;
  workflow = completeDevelopmentStage(workflow, "implementation", "Patch drafted").workflow;
  for (let i = 0; i < 2; i++) {
    const failed = recordWorkflowGateFailure(workflow, {
      type: "patch-validation",
      summary: "Invalid hunk count",
      recordedAt: "2026-12-20T12:30:0" + i + "Z"
    });
    workflow = failed.workflow;
  }
  const recovered = applyAutomatedWorkflowEvidence(workflow, {
    type: "patch-validation", success: true, summary: "Validation passed",
    completedAt: "2026-12-20T12:31:00Z"
  });
  workflow = recovered.workflow;
  const history = summarizeGateHistory(workflow);
  assert.ok(history.recurringPatterns.some(value => value.includes("patch-validation:invalid hunk count")));
  assert.equal(history.open, 0);
  assert.equal(history.resolved, 2);
  assert.ok(history.totalEvents <= 20);
});


import { recordAdaptivePlanAnalysis, summarizeAdaptivePlanHistory } from "../development-orchestrator-core.js";

test("records bounded adaptive failure analysis without changing workflow stages", () => {
  let workflow = createDevelopmentWorkflow({ goal: "adaptive recovery" }).workflow;
  const originalStages = JSON.stringify(workflow.stages);
  const result = {
    valid: true, failedTaskId: "task-a", failedTaskTitle: "Build API",
    failureCategory: "dependency", failureReason: "Required package missing",
    directImpactTaskIds: ["task-b"], indirectImpactTaskIds: ["task-c"],
    independentReadyTaskIds: ["task-d"], retryRecommended: false,
    approvalRequired: true, stateChanged: false
  };
  const recorded = recordAdaptivePlanAnalysis(workflow, result, "2026-12-20T13:00:00Z");
  assert.equal(recorded.valid, true);
  workflow = recorded.workflow;
  assert.equal(JSON.stringify(workflow.stages), originalStages);
  assert.equal(workflow.adaptivePlanHistory.length, 1);
  const summary = summarizeAdaptivePlanHistory(workflow);
  assert.equal(summary.total, 1);
  assert.equal(summary.categories.dependency, 1);
  assert.equal(summary.recent[0].directImpactCount, 1);
  assert.equal(summary.recent[0].indirectImpactCount, 1);
  assert.equal(summary.recent[0].independentReadyCount, 1);
});

test("rejects malformed adaptive analysis and caps history at twenty entries", () => {
  const workflow = createDevelopmentWorkflow({ goal: "bounded adaptive history" }).workflow;
  assert.equal(recordAdaptivePlanAnalysis(workflow, { valid: true }).valid, false);
  let current = workflow;
  for (let index = 0; index < 25; index++) {
    const result = recordAdaptivePlanAnalysis(current, {
      valid: true, failedTaskId: "task-" + index, failureCategory: "unknown",
      directImpactTaskIds: [], indirectImpactTaskIds: [], independentReadyTaskIds: [],
      retryRecommended: false
    }, "2026-12-20T13:00:00Z");
    assert.equal(result.valid, true);
    current = result.workflow;
  }
  assert.equal(current.adaptivePlanHistory.length, 20);
  assert.equal(summarizeAdaptivePlanHistory(current).total, 20);
});


import { reviewAdaptivePlanAnalysis, prioritizeDevelopmentTasksWithAdaptiveHistory } from "../development-orchestrator-core.js";

test("only explicitly approved repeated failure records influence task priority", () => {
  let workflow = createDevelopmentWorkflow({ goal: "reviewed learning" }).workflow;
  const report = {
    valid: true, failedTaskId: "task-api", failedTaskTitle: "Build API",
    failureCategory: "dependency", directImpactTaskIds: [], indirectImpactTaskIds: [],
    independentReadyTaskIds: [], retryRecommended: false
  };
  for (let index = 0; index < 3; index++) {
    const saved = recordAdaptivePlanAnalysis(workflow, report, "2026-12-20T13:10:0" + index + "Z");
    workflow = saved.workflow;
  }
  let ranked = prioritizeDevelopmentTasksWithAdaptiveHistory(["Build API", "Improve mobile UI"], workflow);
  assert.equal(ranked.find(item => item.title === "Build API").historySignal, "");
  for (let index = 0; index < 3; index++) {
    const approved = reviewAdaptivePlanAnalysis(workflow, index, "approve", "2026-12-20T13:11:00Z");
    assert.equal(approved.valid, true);
    workflow = approved.workflow;
  }
  ranked = prioritizeDevelopmentTasksWithAdaptiveHistory(["Build API", "Improve mobile UI"], workflow);
  const api = ranked.find(item => item.title === "Build API");
  assert.match(api.historySignal, /อนุมัติ 3 ครั้ง/);
  assert.ok(api.priorityScore > 30);
});

test("rejected and pending history cannot change priority and review is one-time", () => {
  let workflow = createDevelopmentWorkflow({ goal: "review safeguards" }).workflow;
  const saved = recordAdaptivePlanAnalysis(workflow, {
    valid: true, failedTaskId: "task-ui", failedTaskTitle: "Improve mobile UI",
    failureCategory: "unknown", directImpactTaskIds: [], indirectImpactTaskIds: [],
    independentReadyTaskIds: [], retryRecommended: false
  });
  workflow = saved.workflow;
  const rejected = reviewAdaptivePlanAnalysis(workflow, 0, "reject");
  assert.equal(rejected.valid, true);
  workflow = rejected.workflow;
  assert.equal(reviewAdaptivePlanAnalysis(workflow, 0, "approve").valid, false);
  const ranked = prioritizeDevelopmentTasksWithAdaptiveHistory(["Improve mobile UI"], workflow);
  assert.equal(ranked[0].historySignal, "");
});

import { recordAdaptiveRecoveryAssessment, reviewAdaptiveRecoveryAssessment } from "../development-orchestrator-core.js";

test("requires approved failure history and evidence before recording recovery assessment", () => {
  let workflow = createDevelopmentWorkflow({ goal: "recovery evidence" }).workflow;
  const recorded = recordAdaptivePlanAnalysis(workflow, {
    valid: true, failedTaskId: "task-a", failedTaskTitle: "Build API",
    failureCategory: "dependency", directImpactTaskIds: [], indirectImpactTaskIds: [],
    independentReadyTaskIds: [], retryRecommended: false
  });
  workflow = recorded.workflow;
  assert.equal(recordAdaptiveRecoveryAssessment(workflow, 0, { outcome: "recovered", evidence: "CI passed" }).valid, false);
  workflow = reviewAdaptivePlanAnalysis(workflow, 0, "approve").workflow;
  assert.equal(recordAdaptiveRecoveryAssessment(workflow, 0, { outcome: "recovered", evidence: "short" }).valid, false);
  assert.equal(recordAdaptiveRecoveryAssessment(workflow, 0, { outcome: "recovered", evidence: "CI passed on follow-up", commitSha: "bad-sha" }).valid, false);
  const assessed = recordAdaptiveRecoveryAssessment(workflow, 0, {
    outcome: "recovered", evidence: "CI run passed on follow-up commit",
    commitSha: "a".repeat(40), assessedAt: "2026-12-20T14:00:00Z"
  });
  assert.equal(assessed.valid, true);
  assert.equal(assessed.assessment.reviewStatus, "pending");
  assert.equal(assessed.assessment.commitSha, "a".repeat(40));
});

test("recovery assessment requires one-time human review and preserves the original failure", () => {
  let workflow = createDevelopmentWorkflow({ goal: "review recovery" }).workflow;
  workflow = recordAdaptivePlanAnalysis(workflow, {
    valid: true, failedTaskId: "task-b", failedTaskTitle: "Fix Worker",
    failureCategory: "configuration", directImpactTaskIds: [], indirectImpactTaskIds: [],
    independentReadyTaskIds: [], retryRecommended: false
  }).workflow;
  workflow = reviewAdaptivePlanAnalysis(workflow, 0, "approve").workflow;
  workflow = recordAdaptiveRecoveryAssessment(workflow, 0, {
    outcome: "persistent", evidence: "The same regression remains after retry"
  }).workflow;
  const reviewed = reviewAdaptiveRecoveryAssessment(workflow, 0, "approve", "2026-12-20T14:02:00Z");
  assert.equal(reviewed.valid, true);
  assert.equal(reviewed.workflow.adaptivePlanHistory[0].recoveryAssessment.reviewStatus, "approved");
  assert.equal(reviewed.workflow.adaptivePlanHistory[0].reviewStatus, "approved");
  assert.equal(reviewAdaptiveRecoveryAssessment(reviewed.workflow, 0, "reject").valid, false);
  assert.equal(recordAdaptiveRecoveryAssessment(reviewed.workflow, 0, {
    outcome: "recovered", evidence: "New evidence after approval"
  }).valid, false);
});


test("only approved recovery lessons add a bounded advisory priority signal", () => {
  const workflow = createDevelopmentWorkflow({ goal: "lesson-guided planning" }).workflow;
  const base = prioritizeDevelopmentTasksWithAdaptiveHistory(["Build API"], workflow, { lessons: [] })[0];
  const pending = prioritizeDevelopmentTasksWithAdaptiveHistory(["Build API"], workflow, {
    lessons: [{ title: "ผลทบทวน: Build API", stage: "adaptive-recovery", status: "pending" }]
  })[0];
  const rejected = prioritizeDevelopmentTasksWithAdaptiveHistory(["Build API"], workflow, {
    lessons: [{ title: "ผลทบทวน: Build API", stage: "adaptive-recovery", status: "rejected" }]
  })[0];
  assert.equal(pending.priorityScore, base.priorityScore);
  assert.equal(rejected.priorityScore, base.priorityScore);
  assert.equal(pending.learningSignal, "");
  const approved = prioritizeDevelopmentTasksWithAdaptiveHistory(["Build API", "Improve mobile UI"], workflow, {
    lessons: [
      { title: "ผลทบทวน: Build API", stage: "adaptive-recovery", status: "approved" },
      { title: "ผลทบทวน: Build API", stage: "adaptive-recovery", status: "approved" },
      { title: "Build API", stage: "general", status: "approved" }
    ]
  });
  const api = approved.find(item => item.title === "Build API");
  assert.equal(api.priorityScore, base.priorityScore + 5);
  assert.match(api.learningSignal, /อนุมัติแล้ว 2 รายการ/);
  assert.equal(approved.find(item => item.title === "Improve mobile UI").learningSignal, "");
});


test("approved recovery outcomes produce distinct task risk advice", () => {
  const workflow = createDevelopmentWorkflow({ goal: "risk-aware planning" }).workflow;
  const makeLesson = (title, outcome) => ({
    title: "ผลทบทวน: " + title, stage: "adaptive-recovery", status: "approved",
    tags: ["adaptive-recovery", outcome]
  });
  const ranked = prioritizeDevelopmentTasksWithAdaptiveHistory(
    ["Build API", "Fix Worker", "Improve mobile UI"],
    workflow,
    { lessons: [makeLesson("Build API", "persistent"), makeLesson("Fix Worker", "uncertain"), makeLesson("Improve mobile UI", "recovered")] }
  );
  const api = ranked.find(item => item.title === "Build API");
  const worker = ranked.find(item => item.title === "Fix Worker");
  const mobile = ranked.find(item => item.title === "Improve mobile UI");
  assert.equal(api.learningRisk, "high");
  assert.match(api.learningRiskSignal, /ปัญหายังคงอยู่/);
  assert.equal(worker.learningRisk, "medium");
  assert.match(worker.learningRiskSignal, /ไม่แน่ชัด/);
  assert.equal(mobile.learningRisk, "normal");
  assert.match(mobile.learningRiskSignal, /เคยแก้ไขได้/);
});

test("unapproved recovery outcomes never create risk warnings", () => {
  const workflow = createDevelopmentWorkflow({ goal: "risk review boundary" }).workflow;
  const ranked = prioritizeDevelopmentTasksWithAdaptiveHistory(["Build API"], workflow, {
    lessons: [
      { title: "ผลทบทวน: Build API", stage: "adaptive-recovery", status: "pending", tags: ["persistent"] },
      { title: "ผลทบทวน: Build API", stage: "adaptive-recovery", status: "rejected", tags: ["uncertain"] }
    ]
  });
  assert.equal(ranked[0].learningRisk, "normal");
  assert.equal(ranked[0].learningRiskSignal, "");
});


import { buildDevelopmentDecisionReport } from "../development-orchestrator-core.js";

test("cognitive decision report combines approved evidence and stays advisory", () => {
  let workflow = createDevelopmentWorkflow({ goal: "decision report" }).workflow;
  for (let index = 0; index < 2; index++) {
    workflow = recordAdaptivePlanAnalysis(workflow, {
      valid: true, failedTaskId: "task-api", failedTaskTitle: "Build API",
      failureCategory: "dependency", directImpactTaskIds: [], indirectImpactTaskIds: [],
      independentReadyTaskIds: [], retryRecommended: false
    }).workflow;
  }
  workflow = reviewAdaptivePlanAnalysis(workflow, 0, "approve").workflow;
  workflow = reviewAdaptivePlanAnalysis(workflow, 1, "approve").workflow;
  const memory = { lessons: [
    { id: "lesson-p", title: "ผลทบทวน: Build API", stage: "adaptive-recovery", status: "approved", tags: ["persistent"] },
    { id: "lesson-p", title: "ผลทบทวน: Build API", stage: "adaptive-recovery", status: "approved", tags: ["persistent"] },
    { id: "lesson-u", title: "ผลทบทวน: Build API", stage: "adaptive-recovery", status: "pending", tags: ["persistent"] }
  ] };
  const report = buildDevelopmentDecisionReport(["Build API", "Improve mobile UI"], workflow, memory);
  const api = report.items.find(item => item.title === "Build API");
  assert.equal(api.decision, "review-before-action");
  assert.match(api.recommendation, /ทบทวนหลักฐาน/);
  assert.ok(api.decisionReasons.length <= 5);
  assert.equal(report.summary.reviewBeforeAction, 1);
  assert.equal(report.summary.automaticActions, 0);
  assert.equal(report.summary.humanApprovalRequired, true);
  assert.equal(report.items.find(item => item.title === "Improve mobile UI").decision, "normal");
});

test("decision report ignores unapproved lessons and bounds its reason output", () => {
  const workflow = createDevelopmentWorkflow({ goal: "decision safeguards" }).workflow;
  const report = buildDevelopmentDecisionReport(["Improve mobile UI"], workflow, {
    lessons: Array.from({ length: 80 }, (_, index) => ({
      id: "pending-" + index, title: "ผลทบทวน: Improve mobile UI",
      stage: "adaptive-recovery", status: "pending", tags: ["persistent"]
    }))
  });
  assert.equal(report.items[0].decision, "normal");
  assert.equal(report.items[0].learningRisk, "normal");
  assert.equal(report.items[0].decisionReasons.length, 1);
  assert.equal(report.summary.total, 1);
});
