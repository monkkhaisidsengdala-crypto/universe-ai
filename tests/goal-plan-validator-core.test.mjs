import test from "node:test";
import assert from "node:assert/strict";
import { validateGoalPlan } from "../goal-plan-validator-core.js";

test("accepts a valid dependency graph with parallel branches", () => {
  const result = validateGoalPlan({ steps: [
    { id: "foundation", title: "Build foundation", dependsOn: [] },
    { id: "frontend", title: "Build frontend", dependsOn: ["foundation"] },
    { id: "backend", title: "Build backend", dependsOn: ["foundation"] },
    { id: "integration", title: "Integrate", dependsOn: ["frontend", "backend"] }
  ] });
  assert.equal(result.valid, true);
  assert.equal(result.independentSteps, 1);
  assert.deepEqual(result.steps[3].dependsOn, ["frontend", "backend"]);
});

test("keeps legacy string plans as a sequential dependency chain", () => {
  const result = validateGoalPlan({ steps: ["One", "Two", "Three"] });
  assert.equal(result.valid, true);
  assert.deepEqual(result.steps.map(step => step.dependsOn), [[], ["step-1"], ["step-2"]]);
});

test("rejects empty titles, duplicate IDs and duplicate titles", () => {
  const result = validateGoalPlan({ steps: [
    { id: "same", title: "Repeated" },
    { id: "same", title: "Repeated" },
    { id: "empty", title: "   " }
  ] });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("รหัสงานซ้ำ")));
  assert.ok(result.errors.some(error => error.includes("ชื่องานซ้ำ")));
  assert.ok(result.errors.some(error => error.includes("ไม่มีชื่อ")));
});

test("rejects missing, duplicate, self and cyclic dependencies", () => {
  const result = validateGoalPlan({ steps: [
    { id: "a", title: "A", dependsOn: ["missing"] },
    { id: "b", title: "B", dependsOn: ["b"] },
    { id: "c", title: "C", dependsOn: ["d", "d"] },
    { id: "d", title: "D", dependsOn: ["c"] }
  ] });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("ไม่พบงาน")));
  assert.ok(result.errors.some(error => error.includes("ตัวเอง")));
  assert.ok(result.errors.some(error => error.includes("ซ้ำในงาน")));
  assert.ok(result.errors.some(error => error.includes("วงจร")));
});

test("enforces total task and input bounds", () => {
  assert.equal(validateGoalPlan({ steps: ["A", "B"] }, { existingTaskCount: 199 }).valid, false);
  assert.equal(validateGoalPlan({ steps: Array.from({ length: 201 }, (_, i) => "Task " + i) }).valid, false);
  assert.equal(validateGoalPlan({ steps: [] }).valid, false);
});

test("does not mutate the supplied plan", () => {
  const plan = { steps: [{ id: "a", title: "A", dependsOn: [] }] };
  const before = JSON.stringify(plan);
  validateGoalPlan(plan);
  assert.equal(JSON.stringify(plan), before);
});
