import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { reviewUnifiedPatch } from "../code-review-core.js";
import { analyzePatchImpact } from "../patch-impact-core.js";
import { buildSecurityReport, compareSecurityReports, renderSecurityReportMarkdown } from "../security-intelligence-core.js";
import { buildTestExecutionPlan, summarizeTestExecution } from "../test-execution-core.js";
import { analyzeTestFailure } from "../test-failure-core.js";
import { analyzeTestRootCause } from "../test-root-cause-core.js";
import { buildFixProposal } from "../fix-proposal-core.js";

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
const moduleReportPath = process.env.MODULE_REPORT_JSON || "module-dependency-report.json";
const moduleRun = spawnSync(process.execPath, ["scripts/analyze-module-dependencies.mjs"], {
  encoding: "utf8",
  env: { ...process.env, CHANGED_FILES: impact.files.join("\n"), MODULE_REPORT_JSON: moduleReportPath }
});
if (moduleRun.status !== 0) {
  console.error("Module dependency analysis failed:", (moduleRun.stderr || moduleRun.stdout || "").slice(0, 2000));
  process.exit(1);
}
let moduleImpact = null;
try {
  moduleImpact = JSON.parse(readFileSync(moduleReportPath, "utf8"));
} catch (error) {
  console.error("Module dependency report unavailable:", error.message);
  process.exit(1);
}
const executionPlan = buildTestExecutionPlan(moduleImpact.regression, moduleImpact.regression?.selectedTests || []);
const executionStarted = Date.now();
let selectedRun = null;
if (executionPlan.selectedTests.length) {
  selectedRun = spawnSync(process.execPath, ["--test", ...executionPlan.selectedTests], {
    encoding: "utf8", timeout: 120000, maxBuffer: 1024 * 1024, shell: false,
    env: { CI: "true", NODE_ENV: "test", PATH: process.env.PATH || "" }
  });
}
const fullRun = spawnSync("npm", ["test"], {
  encoding: "utf8", timeout: 120000, maxBuffer: 2 * 1024 * 1024, shell: false,
  env: { CI: "true", NODE_ENV: "test", PATH: process.env.PATH || "" }
});
const testExecution = summarizeTestExecution(executionPlan, selectedRun, fullRun, Date.now() - executionStarted);
const testFailure = analyzeTestFailure({ execution: testExecution, changedFiles: impact.files, impactedDependents: moduleImpact.impactedDependents });
const testRootCause = analyzeTestRootCause({ selectedResult: selectedRun, fullResult: fullRun, changedFiles: impact.files, impactedDependents: moduleImpact.impactedDependents });
const fixProposal = buildFixProposal({ rootCause: testRootCause, changedFiles: impact.files, impactedDependents: moduleImpact.impactedDependents, selectedTests: executionPlan.selectedTests });
console.log("Test execution intelligence: " + testExecution.status + "; selected=" + testExecution.selectedTests.length + " (" + testExecution.selectedStatus + "); full-suite=" + testExecution.fullSuiteStatus);
console.log("Test failure triage: " + testFailure.status + "; areas=" + testFailure.likelyAreas.join(", "));
console.log("Test root-cause evidence: " + testRootCause.status + "; classes=" + testRootCause.likelyClasses.join(", "));
console.log("Fix proposal: " + fixProposal.status + "; proposals=" + fixProposal.proposals.length);
for (const failure of testRootCause.failures) console.log(`[ROOT-CAUSE-CANDIDATE] ${failure.stage}: ${failure.classification}; ${failure.excerpts.join(" | ")}`);
for (const recommendation of testFailure.recommendations) console.log(`[TEST-TRIAGE] ${recommendation}`);
if (selectedRun && selectedRun.status !== 0) console.error("Selected regression tests failed:", (selectedRun.stderr || selectedRun.stdout || "").slice(-4000));
if (fullRun.status !== 0) console.error("Full regression suite failed:", (fullRun.stderr || fullRun.stdout || "").slice(-6000));

const report = buildSecurityReport({
  impact,
  review: result,
  moduleImpact,
  regression: moduleImpact.regression,
  testExecution,
  testFailure,
  testRootCause,
  fixProposal,
  metadata: {
    commit: process.env.GITHUB_SHA || "local",
    pullRequest: process.env.GITHUB_PR_NUMBER || null,
    baseRef: process.env.GITHUB_BASE_REF || "unknown",
    headRef: process.env.GITHUB_HEAD_REF || "unknown"
  }
});
let comparison = null;
const baselinePath = process.env.SECURITY_BASELINE_PATH;
if (baselinePath) {
  try {
    comparison = compareSecurityReports(JSON.parse(readFileSync(baselinePath, "utf8")), report);
    if (!comparison.comparable) console.warn("Baseline comparison skipped:", comparison.reason);
  } catch (error) {
    console.warn("Baseline report could not be read:", error.message);
  }
}
const reportJsonPath = process.env.SECURITY_REPORT_JSON || "security-review-report.json";
const reportMarkdownPath = process.env.SECURITY_REPORT_MARKDOWN || "security-review-report.md";
writeFileSync(reportJsonPath, JSON.stringify(report, null, 2) + "\n", { mode: 0o600 });
writeFileSync(reportMarkdownPath, renderSecurityReportMarkdown(report, comparison), { mode: 0o600 });
console.log(`Security report artifacts written: ${reportJsonPath}, ${reportMarkdownPath}`);
console.log(`Impact estimate: ${impact.level.toUpperCase()} (${impact.score}/100) · files=${impact.files.length} · +${impact.addedLines}/-${impact.deletedLines}`);
console.log(`Module impact: ${moduleImpact.risk} · impacted dependents=${moduleImpact.impactedCount} · graph=${moduleImpact.graphSummary.files} files/${moduleImpact.graphSummary.edges} edges`);
for (const file of moduleImpact.impactedDependents) console.log(`[DEPENDENT] ${file}`);
console.log(`Regression tests selected: ${moduleImpact.regression?.selectedTests?.length ?? 0}; direct-link coverage: ${moduleImpact.regression?.coverage ?? "n/a"}%`);
for (const file of moduleImpact.regression?.selectedTests || []) console.log(`[TEST] ${file}`);
for (const file of moduleImpact.regression?.uncoveredChangedFiles || []) console.log(`[TEST-GAP] ${file}`);
for (const category of impact.categories) {
  console.log(`[IMPACT] ${category.label}: ${category.files.join(", ")}`);
}
for (const signal of impact.signals) {
  console.log(`[SIGNAL] ${signal.detail}`);
}
for (const recommendation of impact.recommendations) {
  console.log(`[CHECK] ${recommendation}`);
}
if (testExecution.status !== "passed") {
  console.error("Automated test execution did not pass; review is blocked.");
  process.exit(1);
}
if (!impact.validInput) {
  console.error(impact.errors.join("\n"));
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
  console.error(result.errors.join("\n"));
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
