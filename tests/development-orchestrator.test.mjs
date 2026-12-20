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
