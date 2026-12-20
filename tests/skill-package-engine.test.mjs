import test from "node:test";
import assert from "node:assert/strict";
import { validateSkillPackage, createSkillPackageProposal, SKILL_PACKAGE_VERSION } from "../skill-package-engine.js";

const validSkill = overrides => ({
  id: "secure-research",
  name: "Secure Research",
  version: "1.0.0",
  description: "Research instructions with source verification.",
  license: "MIT",
  source: "https://github.com/example/secure-research",
  instructions: "Check primary sources, compare publication dates, and report uncertainty.",
  capabilities: [],
  ...overrides
});

test("skill package intake accepts declarative instructions as untrusted pending review", () => {
  const result = validateSkillPackage(validSkill());
  assert.equal(result.valid, true);
  assert.equal(result.skill.status, "pending_review");
  assert.equal(result.skill.trusted, false);
  assert.equal(result.skill.executable, false);
  assert.equal(result.skill.grantsPermissions, false);
  assert.equal(SKILL_PACKAGE_VERSION, "1.0.0");
});

test("skill package intake rejects invalid identifiers, oversized instructions, and unsafe sources", () => {
  const result = validateSkillPackage(validSkill({
    id: "../evil",
    source: "http://example.com/skill",
    instructions: "x".repeat(12001)
  }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("invalid_skill_id"));
  assert.ok(result.errors.includes("source_must_be_https"));
  assert.ok(result.errors.includes("invalid_instructions"));
});

test("skill instructions cannot grant tools or permissions", () => {
  const result = validateSkillPackage(validSkill({ capabilities: ["github.write"] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("skills_cannot_grant_tool_capabilities"));
});

test("proposal wrapper explicitly reports untrusted instructions and no script execution", () => {
  const proposal = createSkillPackageProposal(validSkill());
  assert.equal(proposal.accepted, true);
  assert.equal(proposal.requiresHumanReview, true);
  assert.equal(proposal.instructionsAreUntrusted, true);
  assert.equal(proposal.scriptsExecuted, false);
});

test("skill package intake rejects malformed package input", () => {
  const proposal = createSkillPackageProposal(null);
  assert.equal(proposal.accepted, false);
  assert.equal(proposal.proposal, null);
  assert.deepEqual(proposal.errors, ["package_must_be_object"]);
});
