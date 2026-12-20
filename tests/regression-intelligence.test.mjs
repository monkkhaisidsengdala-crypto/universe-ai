import test from "node:test";
import assert from "node:assert/strict";
import { buildModuleGraph } from "../module-dependency-core.js";
import { analyzeRegressionCoverage } from "../regression-intelligence-core.js";

test("selects directly and transitively affected test files", () => {
  const graph = buildModuleGraph([
    { path: "src/core.js", content: "export const core = 1;" },
    { path: "src/service.js", content: 'import "./core.js";' },
    { path: "tests/core.test.mjs", content: 'import "../src/core.js";' },
    { path: "tests/service.test.mjs", content: 'import "../src/service.js";' }
  ]);
  const result = analyzeRegressionCoverage(graph, ["src/core.js"]);
  assert.deepEqual(result.selectedTests, ["tests/core.test.mjs", "tests/service.test.mjs"]);
  assert.deepEqual(result.uncoveredChangedFiles, []);
  assert.equal(result.coverage, 100);
});

test("reports changed files without a directly importing test", () => {
  const graph = buildModuleGraph([
    { path: "src/orphan.js", content: "export const value = 1;" },
    { path: "tests/other.test.js", content: "assert.equal(1, 1);" }
  ]);
  const result = analyzeRegressionCoverage(graph, ["src/orphan.js"]);
  assert.deepEqual(result.uncoveredChangedFiles, ["src/orphan.js"]);
  assert.equal(result.coverage, 0);
});

test("returns null coverage when no changed source is in the graph", () => {
  const graph = buildModuleGraph([{ path: "src/a.js", content: "" }]);
  const result = analyzeRegressionCoverage(graph, ["missing.js"]);
  assert.equal(result.coverage, null);
  assert.deepEqual(result.selectedTests, []);
});

test("detects test naming and directory conventions", () => {
  const graph = buildModuleGraph([
    { path: "src/a.js", content: "" },
    { path: "__tests__/a.spec.js", content: 'import "../src/a.js";' },
    { path: "spec/b.js", content: "" }
  ]);
  const result = analyzeRegressionCoverage(graph, ["src/a.js"]);
  assert.equal(result.discoveredTestFiles, 2);
  assert.deepEqual(result.selectedTests, ["__tests__/a.spec.js"]);
});

test("prioritizes untested security and API modules above ordinary modules", () => {
  const graph = buildModuleGraph([
    { path: "src/auth-security.js", content: "export const check = true;" },
    { path: "src/worker-api.js", content: "export const handle = true;" },
    { path: "src/format.js", content: "export const format = true;" },
    { path: "tests/format.test.js", content: 'import "../src/format.js";' }
  ]);
  const result = analyzeRegressionCoverage(graph, ["src/auth-security.js", "src/worker-api.js"]);
  const gaps = result.testGapAnalysis.prioritized;
  assert.ok(gaps.find(item => item.file === "src/auth-security.js").score >
    gaps.find(item => item.file === "src/worker-api.js").score);
  assert.equal(gaps.find(item => item.file === "src/auth-security.js").priority, "critical");
  assert.ok(gaps.find(item => item.file === "src/auth-security.js").suggestedCases.some(value => value.includes("สิทธิ์")));
});

test("reports repository modules without direct test imports as review candidates", () => {
  const graph = buildModuleGraph([
    { path: "src/a.js", content: "export const a = 1;" },
    { path: "src/b.js", content: "export const b = 1;" },
    { path: "tests/a.test.js", content: 'import "../src/a.js";' }
  ]);
  const result = analyzeRegressionCoverage(graph, []);
  assert.equal(result.testGapAnalysis.totalGaps, 1);
  assert.equal(result.testGapAnalysis.prioritized[0].file, "src/b.js");
});
