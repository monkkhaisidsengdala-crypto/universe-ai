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
