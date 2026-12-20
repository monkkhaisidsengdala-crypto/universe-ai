import test from "node:test";
import assert from "node:assert/strict";
import { buildModuleGraph, analyzeModuleImpact } from "../module-dependency-core.js";

test("builds local import graph and resolves extensionless imports", () => {
  const graph = buildModuleGraph([
    { path: "src/main.js", content: 'import { run } from "./core";' },
    { path: "src/core.js", content: 'export const run = () => true;' },
    { path: "src/view.mjs", content: 'import "./core.js";' }
  ]);
  assert.deepEqual(graph.dependencies["src/main.js"], ["src/core.js"]);
  assert.deepEqual(graph.dependents["src/core.js"], ["src/main.js", "src/view.mjs"]);
});

test("tracks transitive dependents of changed modules", () => {
  const graph = buildModuleGraph([
    { path: "src/a.js", content: 'import "./b.js";' },
    { path: "src/b.js", content: 'import "./c.js";' },
    { path: "src/c.js", content: 'export const c = 1;' },
    { path: "src/unrelated.js", content: 'export const x = 1;' }
  ]);
  const impact = analyzeModuleImpact(graph, ["src/c.js"]);
  assert.deepEqual(impact.impactedDependents, ["src/a.js", "src/b.js"]);
  assert.equal(impact.impactedCount, 2);
  assert.equal(impact.risk, "low");
});

test("ignores external packages and reports unresolved local imports", () => {
  const graph = buildModuleGraph([
    { path: "src/app.js", content: 'import React from "react"; import "./missing.js";' }
  ]);
  assert.equal(graph.edges.length, 0);
  assert.equal(graph.unresolved.length, 1);
  assert.equal(graph.unresolved[0].specifier, "./missing.js");
});

test("supports require and dynamic import local references", () => {
  const graph = buildModuleGraph([
    { path: "lib/a.cjs", content: 'const b = require("./b");' },
    { path: "lib/b.cjs", content: 'export const b = true;' },
    { path: "lib/c.js", content: 'const lazy = import("./b.cjs");' }
  ]);
  assert.equal(graph.edges.length, 2);
});

test("bounds source inventory and ignores unsafe or unsupported paths", () => {
  const graph = buildModuleGraph([
    { path: "../escape.js", content: 'import "./x.js";' },
    { path: "/absolute.js", content: "" },
    { path: "README.md", content: "" },
    { path: "ok.js", content: "x" }
  ]);
  assert.deepEqual(graph.files, ["ok.js"]);
  assert.equal(analyzeModuleImpact(graph, ["not-found.js"]).risk, "unknown");
});
