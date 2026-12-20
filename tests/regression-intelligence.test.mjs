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
