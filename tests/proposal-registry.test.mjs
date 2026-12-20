import test from "node:test";
import assert from "node:assert/strict";
import { createProposalIntake, validateProposal, PROPOSAL_REGISTRY_VERSION } from "../proposal-registry.js";

const validProposal = overrides => ({
  id: "community-research",
  type: "skill",
  title: "Community Research",
  description: "A reviewed research instruction package.",
  source: "https://github.com/example/community-research",
  payload: { instructions: "Prefer primary sources and report uncertainty." },
  ...overrides
});

test("proposal intake accepts safe declarative content as pending review", () => {
  const result = createProposalIntake(validProposal());
  assert.equal(result.accepted, true);
  assert.equal(result.proposal.status, "pending_review");
  assert.equal(result.proposal.trusted, false);
  assert.equal(result.proposal.executable, false);
  assert.equal(result.proposal.permissionsGranted, false);
  assert.equal(result.codeExecuted, false);
  assert.equal(PROPOSAL_REGISTRY_VERSION, "1.0.0");
});

test("proposal intake accepts plugin metadata but does not enable it", () => {
  const result = validateProposal(validProposal({ type: "plugin" }));
  assert.equal(result.valid, true);
  assert.equal(result.proposal.executable, false);
});

test("proposal intake rejects malformed types, identifiers, and unsafe sources", () => {
  const result = validateProposal(validProposal({
    type: "workflow",
    id: "../unsafe",
    source: "http://example.com/proposal"
  }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("invalid_proposal_type"));
  assert.ok(result.errors.includes("invalid_proposal_id"));
  assert.ok(result.errors.includes("source_must_be_https"));
});

test("proposal payload cannot set executable, trust, status, or permission fields", () => {
  const result = validateProposal(validProposal({
    payload: { instructions: "hello", executable: true, permissions: ["github.write"] }
  }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("forbidden_payload_field:executable"));
  assert.ok(result.errors.includes("forbidden_payload_field:permissions"));
});

test("proposal intake rejects oversized and non-object payloads", () => {
  const oversized = validateProposal(validProposal({ payload: { instructions: "x".repeat(24001) } }));
  assert.ok(oversized.errors.includes("payload_too_large"));
  const malformed = validateProposal(validProposal({ payload: "not-an-object" }));
  assert.ok(malformed.errors.includes("payload_must_be_object"));
});

test("proposal intake rejects invalid top-level values", () => {
  assert.deepEqual(validateProposal(null), {
    valid: false,
    errors: ["proposal_must_be_object"],
    proposal: null
  });
});


test("proposal intake rejects forbidden fields nested inside payload objects", () => {
  const result = validateProposal(validProposal({
    payload: { metadata: { runtime: { code: "return 1", executable: true } } }
  }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("forbidden_payload_field:code"));
  assert.ok(result.errors.includes("forbidden_payload_field:executable"));
});

test("proposal intake rejects excessively nested payloads", () => {
  let payload = { value: "safe" };
  for (let i = 0; i < 14; i++) payload = { nested: payload };
  const result = validateProposal(validProposal({ payload }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("payload_too_deep"));
});
