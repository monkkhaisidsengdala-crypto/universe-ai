import test from "node:test";
import assert from "node:assert/strict";
import { listSkills, selectSkills, buildSkillContext, skillEngineVersion } from "../skill-engine.js";

test("skill registry exposes five named skills", () => {
  assert.equal(listSkills().length, 5);
  assert.equal(skillEngineVersion, "1.0.0");
});

test("selectSkills chooses relevant skills and caps result count", () => {
  const selected = selectSkills("ช่วย debug โค้ด Cloudflare API", 2);
  assert.ok(selected.some(skill => skill.id === "software-engineering"));
  assert.ok(selected.length <= 2);
});

test("Thai and English knowledge requests select knowledge curation", () => {
  const selected = selectSkills("ช่วยค้นฐานความรู้ memory RAG");
  assert.ok(selected.some(skill => skill.id === "knowledge-curation"));
});

test("empty task selects no skills", () => {
  assert.deepEqual(selectSkills("   "), []);
});

test("skill context never enables downloaded code execution", () => {
  const context = buildSkillContext("ช่วยวิเคราะห์ feedback คะแนน");
  assert.equal(context.executableCodeLoaded, false);
  assert.equal(context.requiresHumanApproval, true);
  assert.ok(context.selected.some(skill => skill.id === "feedback-analysis"));
});
