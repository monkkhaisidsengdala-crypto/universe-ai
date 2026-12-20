import test from "node:test";
import assert from "node:assert/strict";
import { buildFixProposal } from "../fix-proposal-core.js";

test("builds a reviewable fix proposal from assertion evidence", () => {
  const result = buildFixProposal({
    rootCause: {
      status: "failure-evidence-analyzed",
      likelyClasses: ["assertion"],
      relatedFiles: ["src/api.js"],
      failures: [{ stage: "full-suite", classification: "assertion", excerpts: ["AssertionError"] }]
    },
    selectedTests: ["tests/api.test.mjs"]
  });
  assert.equal(result.status, "proposal-ready-for-human-review");
  assert.equal(result.proposals[0].category, "assertion");
  assert.ok(result.proposals[0].regressionCases.length > 0);
  assert.deepEqual(result.existingRegressionTests, ["tests/api.test.mjs"]);
});

test("creates focused proposals for multiple failure classes", () => {
  const result = buildFixProposal({ rootCause: { status: "failure-evidence-analyzed", likelyClasses: ["timeout", "permission"], failures: [] } });
  assert.equal(result.proposals.length, 2);
  assert.ok(result.suggestedTestCases.some(item => item.includes("timeout")));
  assert.ok(result.suggestedTestCases.some(item => item.includes("สิทธิ์")));
});

test("does not invent a fix when evidence is missing or unclassified", () => {
  const result = buildFixProposal({ rootCause: { status: "insufficient-evidence", likelyClasses: ["unclassified"] } });
  assert.equal(result.status, "insufficient-failure-evidence");
  assert.deepEqual(result.proposals, []);
});

test("bounds and deduplicates candidate paths", () => {
  const paths = Array.from({ length: 100 }, (_, index) => "src/file-" + index + ".js");
  const result = buildFixProposal({ rootCause: { status: "failure-evidence-analyzed", likelyClasses: ["syntax"], relatedFiles: paths }, changedFiles: paths });
  assert.ok(result.candidateFiles.length <= 30);
});

test("proposal explicitly does not apply or run changes", () => {
  const result = buildFixProposal({ rootCause: { status: "failure-evidence-analyzed", likelyClasses: ["network-or-service"] } });
  assert.ok(result.limitations.some(item => item.includes("ไม่ได้สร้างหรือแก้")));
});
