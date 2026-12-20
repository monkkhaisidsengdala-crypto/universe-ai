import test from "node:test";
import assert from "node:assert/strict";
import { reviewDependencyLicenses } from "../dependency-license-core.js";

const lock = packages => JSON.stringify({ lockfileVersion: 3, packages: { "": {}, ...packages } });

test("classifies common permissive licenses from lock metadata", () => {
  const result = reviewDependencyLicenses(lock({
    "node_modules/a": { license: "MIT" },
    "node_modules/b": { license: "Apache-2.0" },
    "node_modules/c": { license: "BSD-3-Clause" }
  }));
  assert.equal(result.packageCount, 3);
  assert.equal(result.counts.permissive, 3);
  assert.equal(result.verdict, "no-obvious-license-flags");
});

test("flags copyleft licenses for human review", () => {
  const result = reviewDependencyLicenses(lock({ "node_modules/a": { license: "GPL-3.0-only" } }));
  assert.equal(result.counts.copyleft_review, 1);
  assert.equal(result.verdict, "manual-review");
});

test("flags missing and unrecognized license metadata", () => {
  const result = reviewDependencyLicenses(lock({
    "node_modules/a": { version: "1.0.0" },
    "node_modules/b": { license: "Custom-License-42" }
  }));
  assert.equal(result.counts.missing, 1);
  assert.equal(result.counts.unknown, 1);
  assert.equal(result.verdict, "manual-review");
});

test("ignores the root project package", () => {
  const result = reviewDependencyLicenses(JSON.stringify({ packages: { "": { license: "UNLICENSED" } } }));
  assert.equal(result.packageCount, 0);
  assert.equal(result.counts.missing, 0);
});

test("rejects invalid, oversized and incompatible lockfiles", () => {
  assert.equal(reviewDependencyLicenses("").validInput, false);
  assert.equal(reviewDependencyLicenses("not-json").validInput, false);
  assert.equal(reviewDependencyLicenses(JSON.stringify({ dependencies: {} })).validInput, false);
  assert.equal(reviewDependencyLicenses("x".repeat(5_000_001)).validInput, false);
});

test("supports scoped package names and compound permissive expressions", () => {
  const result = reviewDependencyLicenses(lock({
    "node_modules/@scope/pkg": { license: "MIT OR Apache-2.0" }
  }));
  assert.equal(result.packageCount, 1);
  assert.equal(result.counts.permissive, 1);
});

test("recognizes versioned SPDX copyleft suffixes such as LGPL-or-later", () => {
  const result = reviewDependencyLicenses(lock({
    "node_modules/a": { license: "LGPL-3.0-or-later" },
    "node_modules/b": { license: "MIT AND GPL-3.0-only" }
  }));
  assert.equal(result.counts.copyleft_review, 2);
  assert.equal(result.verdict, "manual-review");
});
