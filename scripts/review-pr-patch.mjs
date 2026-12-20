import { readFileSync } from "node:fs";
import { reviewUnifiedPatch } from "../code-review-core.js";
import { analyzePatchImpact } from "../patch-impact-core.js";

const patchPath = process.argv[2];
if (!patchPath) {
  console.error("Usage: node scripts/review-pr-patch.mjs <patch-file>");
  process.exit(2);
}
let patch;
try {
  patch = readFileSync(patchPath, "utf8");
} catch (error) {
  console.error("Unable to read generated PR patch:", error.message);
  process.exit(2);
}
const result = reviewUnifiedPatch(patch);
const impact = analyzePatchImpact(patch);
console.log(`Impact estimate: ${impact.level.toUpperCase()} (${impact.score}/100) · files=${impact.files.length} · +${impact.addedLines}/-${impact.deletedLines}`);
for (const category of impact.categories) {
  console.log(`[IMPACT] ${category.label}: ${category.files.join(", ")}`);
}
for (const signal of impact.signals) {
  console.log(`[SIGNAL] ${signal.detail}`);
}
for (const recommendation of impact.recommendations) {
  console.log(`[CHECK] ${recommendation}`);
}
if (!impact.validInput) {
  console.error(impact.errors.join("\\n"));
  process.exit(1);
}
console.log("Static PR patch review (heuristic, read-only)");
console.log(`Files: ${result.files.length}; added lines: ${result.addedLines}`);
console.log(`Findings: high=${result.counts.high}, medium=${result.counts.medium}, low=${result.counts.low}`);
for (const finding of result.findings) {
  console.log(`[${finding.severity.toUpperCase()}] ${finding.id} ${finding.file}: ${finding.title}`);
  console.log(`  ${finding.advice}`);
}
if (!result.validInput) {
  console.error(result.errors.join("\\n"));
  process.exit(1);
}
if (result.counts.high > 0) {
  console.error("PR patch review blocked: high-severity heuristic finding(s) require correction or a separately documented human review.");
  process.exit(1);
}
if (result.counts.medium > 0 || result.counts.low > 0) {
  console.warn("Review findings remain. This workflow does not replace human security review.");
} else {
  console.log("No high-risk heuristic findings detected; this is not a security certification.");
}
