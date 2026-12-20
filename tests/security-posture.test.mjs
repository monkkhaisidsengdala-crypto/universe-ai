import test from "node:test";
import assert from "node:assert/strict";
import { summarizeSecurityRun, buildSecurityPosture } from "../security-posture-core.js";

test("normalizes successful and pending audit runs", () => {
  assert.equal(summarizeSecurityRun({ status: "completed", conclusion: "success" }).state, "success");
  assert.equal(summarizeSecurityRun({ status: "in_progress", conclusion: null }).state, "pending");
});
test("does not trust arbitrary URLs or unknown conclusions", () => {
  assert.equal(summarizeSecurityRun({ status: "completed", conclusion: "made-up", html_url: "javascript:alert(1)" }).state, "unknown");
  assert.equal(summarizeSecurityRun({ status: "completed", conclusion: "success", html_url: "javascript:alert(1)" }).url, "");
});
test("reports missing lockfile and human review requirements", () => {
  const result = buildSecurityPosture({ lockfilePresent: false });
  assert.equal(result.verdict, "incomplete");
  assert.equal(result.items.find(x => x.id === "license").state, "blocked");
  assert.equal(result.items.find(x => x.id === "code-review").state, "manual");
});
test("does not equate a successful audit workflow with full security approval", () => {
  const result = buildSecurityPosture({ auditRun: { status: "completed", conclusion: "success" }, lockfilePresent: true });
  assert.equal(result.verdict, "human-review");
  assert.equal(result.items.find(x => x.id === "license").state, "manual");
});
test("flags failed audit workflow for review", () => {
  const result = buildSecurityPosture({ auditRun: { status: "completed", conclusion: "failure" }, lockfilePresent: true });
  assert.equal(result.verdict, "review-required");
});
