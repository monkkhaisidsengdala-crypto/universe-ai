import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { buildModuleGraph, analyzeModuleImpact } from "../module-dependency-core.js";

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
console.log(`Module graph: ${graph.files.length} files, ${graph.edges.length} local edges, ${graph.unresolved.length} unresolved relative imports`);
console.log(`Changed files: ${result.changedFiles.length}; impacted dependents: ${result.impactedCount}; impact: ${result.risk}`);
for (const file of result.changedFiles) console.log(`[CHANGED] ${file}`);
for (const file of result.impactedDependents) console.log(`[DEPENDENT] ${file}`);
for (const item of result.recommendations) console.log(`[CHECK] ${item}`);
