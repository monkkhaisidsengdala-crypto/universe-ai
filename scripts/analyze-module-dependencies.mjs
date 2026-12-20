import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { writeFileSync } from "node:fs";
import { buildModuleGraph, analyzeModuleImpact } from "../module-dependency-core.js";
import { analyzeRegressionCoverage } from "../regression-intelligence-core.js";

const root = process.cwd();
const ignored = new Set([".git", "node_modules", ".wrangler", "dist", "coverage"]);
const sources = [];
function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) walk(path.join(directory, entry.name));
    } else if (/\.(?:js|mjs|cjs)$/.test(entry.name) && sources.length < 2000) {
      const absolute = path.join(directory, entry.name);
      if (statSync(absolute).size <= 300000) {
        sources.push({ path: path.relative(root, absolute).replace(/\\/g, "/"), content: readFileSync(absolute, "utf8") });
      }
    }
  }
}
walk(root);
const graph = buildModuleGraph(sources);
const changedPaths = String(process.env.CHANGED_FILES || "").split("\n").filter(Boolean);
const result = analyzeModuleImpact(graph, changedPaths);
const regression = analyzeRegressionCoverage(graph, changedPaths);
const reportPath = process.env.MODULE_REPORT_JSON;
if (reportPath) writeFileSync(reportPath, JSON.stringify({ schemaVersion: 1, ...result, regression, graphSummary: { files: graph.files.length, edges: graph.edges.length, unresolved: graph.unresolved.length } }, null, 2) + "\n", { mode: 0o600 });
console.log(`Module graph: ${graph.files.length} files, ${graph.edges.length} local edges, ${graph.unresolved.length} unresolved relative imports`);
console.log(`Changed files: ${result.changedFiles.length}; impacted dependents: ${result.impactedCount}; impact: ${result.risk}`);
for (const file of result.changedFiles) console.log(`[CHANGED] ${file}`);
for (const file of result.impactedDependents) console.log(`[DEPENDENT] ${file}`);
for (const item of result.recommendations) console.log(`[CHECK] ${item}`);
console.log(`Regression tests: ${regression.selectedTests.length} selected; directly linked changed files: ${regression.coverage ?? "n/a"}% heuristic`);
for (const file of regression.selectedTests) console.log(`[TEST] ${file}`);
for (const gap of regression.testGapAnalysis.prioritized) console.log(`[TEST-GAP] [${gap.priority.toUpperCase()} ${gap.score}/100] ${gap.file} · ${gap.suggestedCases.join("; ")}`);
for (const item of regression.recommendations) console.log(`[TEST-CHECK] ${item}`);
