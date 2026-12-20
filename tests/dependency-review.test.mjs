import test from "node:test";
import assert from "node:assert/strict";
import { reviewDependencyManifest } from "../dependency-review-core.js";

test("reports missing lockfile and semver range without calling it a vulnerability", () => {
  const result = reviewDependencyManifest(JSON.stringify({ devDependencies: { wrangler: "^4.0.0" } }));
  assert.equal(result.validInput, true);
  assert.equal(result.dependencyCount, 1);
  assert.ok(result.findings.some(item => item.id === "missing-lockfile"));
  assert.equal(result.findings.some(item => /CVE|vulnerab/i.test(item.title)), false);
});

test("recognizes a supplied lockfile", () => {
  const result = reviewDependencyManifest('{"dependencies":{"safe":"1.2.3"}}', { lockfiles: ["package-lock.json"] });
  assert.equal(result.findings.some(item => item.id === "missing-lockfile"), false);
});

test("flags floating and non-registry dependency sources", () => {
  const result = reviewDependencyManifest(JSON.stringify({ dependencies: { a: "*", b: "git+https://example.invalid/repo" } }));
  assert.ok(result.findings.some(item => item.id === "floating-version"));
  assert.ok(result.findings.some(item => item.id === "non-registry-source"));
});

test("flags lifecycle install hooks without executing them", () => {
  const result = reviewDependencyManifest(JSON.stringify({ scripts: { postinstall: "node setup.js" } }));
  assert.ok(result.findings.some(item => item.id === "lifecycle-script"));
  assert.match(result.summary, /ไม่ได้รัน scripts/);
});

test("rejects invalid, oversized and non-object manifests", () => {
  assert.equal(reviewDependencyManifest("").validInput, false);
  assert.equal(reviewDependencyManifest("[]").validInput, false);
  assert.equal(reviewDependencyManifest("x".repeat(100001)).validInput, false);
});

test("handles empty dependency sets and absent license metadata", () => {
  const result = reviewDependencyManifest('{"scripts":{"test":"node --test"}}');
  assert.equal(result.dependencyCount, 0);
  assert.ok(result.findings.some(item => item.id === "no-dependencies"));
  assert.ok(result.findings.some(item => item.id === "license-unspecified"));
});
