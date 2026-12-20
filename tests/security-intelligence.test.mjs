import test from "node:test";
import assert from "node:assert/strict";
import { buildSecurityReport, compareSecurityReports, renderSecurityReportMarkdown } from "../security-intelligence-core.js";

const makeReport = (score, level, files = ["src/a.js"], counts = { high: 0, medium: 1, low: 0 }) =>
  buildSecurityReport({
    impact: { score, level, files, addedLines: 4, deletedLines: 2, categories: [], signals: [], recommendations: ["เพิ่ม regression tests"] },
    review: { validInput: true, verdict: "review", counts, findings: [] },
    metadata: { commit: "abc123", pullRequest: "12", baseRef: "main", headRef: "feature/test", timestamp: "2026-12-20T00:00:00.000Z" }
  });

test("builds a bounded versioned report with commit metadata", () => {
  const report = makeReport(20, "medium");
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.commit, "abc123");
  assert.equal(report.impact.score, 20);
  assert.equal(report.review.counts.medium, 1);
});

test("compares risk score, level, findings and changed files", () => {
  const previous = makeReport(10, "low", ["src/a.js"]);
  const current = makeReport(45, "high", ["src/a.js", "migrations/0006.sql"], { high: 1, medium: 2, low: 0 });
  const result = compareSecurityReports(previous, current);
  assert.equal(result.comparable, true);
  assert.equal(result.scoreDelta, 35);
  assert.equal(result.direction, "increased");
  assert.deepEqual(result.addedFiles, ["migrations/0006.sql"]);
  assert.equal(result.findingDelta.high, 1);
});

test("rejects incompatible report schemas and invalid scores", () => {
  assert.equal(compareSecurityReports({ schemaVersion: 2 }, makeReport(10, "low")).comparable, false);
  const invalid = makeReport(10, "low");
  invalid.impact.score = "invalid";
  assert.equal(compareSecurityReports(makeReport(5, "low"), invalid).comparable, false);
});

test("renders a human-readable markdown review artifact", () => {
  const report = makeReport(30, "medium");
  const markdown = renderSecurityReportMarkdown(report, compareSecurityReports(makeReport(10, "low"), report));
  assert.match(markdown, /Universe AI Security Review/);
  assert.match(markdown, /Score change: \+20/);
  assert.match(markdown, /not a security certification/);
});

test("includes module dependency impact in report and markdown", () => {
  const report = buildSecurityReport({
    impact: { score: 15, level: "medium", files: ["src/core.js"], addedLines: 2, deletedLines: 0 },
    review: { validInput: true, verdict: "review", counts: { high: 0, medium: 0, low: 0 } },
    moduleImpact: { impactedCount: 2, impactedDependents: ["src/a.js", "src/b.js"], risk: "low", graphSummary: { files: 20, edges: 14 }, recommendations: [] }
  });
  assert.equal(report.moduleImpact.impactedCount, 2);
  const markdown = renderSecurityReportMarkdown(report);
  assert.match(markdown, /Module dependency impact/);
  assert.match(markdown, /src\/a\.js/);
});

test("includes regression test selection and coverage gaps in report", () => {
  const report = buildSecurityReport({
    impact: { score: 0, level: "low", files: [] },
    review: { validInput: true, verdict: "review", counts: { high: 0, medium: 0, low: 0 } },
    regression: { discoveredTestFiles: 3, selectedTests: ["tests/a.test.js"], uncoveredChangedFiles: ["src/orphan.js"], coverage: 50, confidence: "static-import-heuristic" }
  });
  assert.equal(report.regression.coverage, 50);
  assert.deepEqual(report.regression.uncoveredChangedFiles, ["src/orphan.js"]);
  const markdown = renderSecurityReportMarkdown(report);
  assert.match(markdown, /Regression test selection/);
  assert.match(markdown, /src\/orphan\.js/);
});

test("includes ranked test gap candidates and suggested scenarios", () => {
  const report = buildSecurityReport({
    impact: { score: 10, level: "low", files: ["src/auth.js"] },
    review: { validInput: true, verdict: "review", counts: { high: 0, medium: 0, low: 0 } },
    regression: {
      discoveredTestFiles: 2,
      selectedTests: [],
      uncoveredChangedFiles: ["src/auth.js"],
      coverage: 0,
      confidence: "static-import-heuristic",
      testGapAnalysis: {
        totalGaps: 1,
        counts: { critical: 1, high: 0, medium: 0, low: 0 },
        prioritized: [{ file: "src/auth.js", score: 80, priority: "critical", suggestedCases: ["authorization allow/deny"] }],
        inventoryTruncated: false,
        confidence: "static-import-heuristic"
      }
    }
  });
  assert.equal(report.regression.testGapAnalysis.counts.critical, 1);
  const markdown = renderSecurityReportMarkdown(report);
  assert.match(markdown, /CRITICAL 80\/100/);
  assert.match(markdown, /authorization allow\/deny/);
});

test("records actual automated test execution in report and markdown", () => {
  const report = buildSecurityReport({
    impact: { score: 5, level: "low", files: ["src/core.js"] },
    review: { validInput: true, verdict: "review", counts: { high: 0, medium: 0, low: 0 } },
    testExecution: {
      status: "passed", selectedTests: ["tests/core.test.mjs"], selectedStatus: "passed",
      selectedExitCode: 0, fullSuiteStatus: "passed", fullSuiteExitCode: 0,
      durationMs: 3210, truncated: false
    }
  });
  assert.equal(report.testExecution.status, "passed");
  assert.equal(report.testExecution.fullSuiteStatus, "passed");
  const markdown = renderSecurityReportMarkdown(report);
  assert.match(markdown, /Automated test execution/);
  assert.match(markdown, /Full suite: passed/);
});

test("compares test execution recovery and recurring failure areas across runs", () => {
  const previous = makeReport(30, "medium");
  previous.testExecution = { status: "failed" };
  previous.testFailure = { status: "failure-needs-triage", likelyAreas: ["security", "api"], failedStages: ["full-suite"] };
  const current = makeReport(15, "low");
  current.testExecution = { status: "passed" };
  current.testFailure = { status: "no-failure-detected", likelyAreas: ["api"], failedStages: [] };
  const comparison = compareSecurityReports(previous, current);
  assert.equal(comparison.testExecution.improved, true);
  assert.deepEqual(comparison.testFailure.resolvedAreas, ["security"]);
  assert.deepEqual(comparison.testFailure.resolvedFailedStages, ["full-suite"]);
});

test("includes bounded root cause evidence in report and markdown", () => {
  const report = buildSecurityReport({
    impact: { score: 5, level: "low", files: ["src/api.js"] },
    review: { validInput: true, verdict: "review", counts: { high: 0, medium: 0, low: 0 } },
    testRootCause: {
      status: "failure-evidence-analyzed",
      likelyClasses: ["assertion"],
      relatedFiles: ["src/api.js"],
      failures: [{ stage: "full-suite", classification: "assertion", exitCode: 1, excerpts: ["AssertionError: expected false to equal true"] }],
      recommendations: ["ตรวจ expected/actual"],
      confidence: "bounded-log-pattern-analysis",
      limitations: ["heuristic"]
    }
  });
  assert.equal(report.testRootCause.status, "failure-evidence-analyzed");
  const markdown = renderSecurityReportMarkdown(report);
  assert.match(markdown, /Test root-cause evidence/);
  assert.match(markdown, /AssertionError/);
});

test("includes fix proposal and regression plan in report markdown", () => {
  const report = buildSecurityReport({
    impact: { score: 10, level: "low", files: ["src/api.js"] },
    review: { validInput: true, verdict: "review", counts: { high: 0, medium: 0, low: 0 } },
    fixProposal: {
      status: "proposal-ready-for-human-review",
      proposals: [{ id: "fix-1", category: "assertion", title: "ตรวจ expected/actual", candidateFiles: ["src/api.js"], actions: ["ตรวจ assertion"], regressionCases: ["ทดสอบกรณีเดิม"], acceptanceCriteria: ["CI ผ่าน"] }],
      candidateFiles: ["src/api.js"],
      existingRegressionTests: ["tests/api.test.mjs"],
      suggestedTestCases: ["ทดสอบกรณีเดิม"],
      limitations: ["ต้องให้มนุษย์ตรวจ"]
    }
  });
  assert.equal(report.fixProposal.status, "proposal-ready-for-human-review");
  const markdown = renderSecurityReportMarkdown(report);
  assert.match(markdown, /Fix proposal and regression plan/);
  assert.match(markdown, /tests\/api\.test\.mjs/);
});

test("compares recurring failure patterns and persistent regression gaps across reports", () => {
  const previous = makeReport(20, "medium");
  const current = makeReport(22, "medium");
  previous.testRootCause = { likelyClasses: ["assertion", "timeout"], failures: [{ stage: "full-suite", classification: "assertion" }] };
  current.testRootCause = { likelyClasses: ["assertion", "network-or-service"], failures: [{ stage: "full-suite", classification: "assertion" }, { stage: "selected-regression", classification: "network-or-service" }] };
  previous.regression = { selectedTests: ["tests/a.test.mjs"], testGapAnalysis: { prioritized: [{ file: "src/legacy.js" }, { file: "src/new.js" }] } };
  current.regression = { selectedTests: ["tests/a.test.mjs", "tests/b.test.mjs"], testGapAnalysis: { prioritized: [{ file: "src/legacy.js" }, { file: "src/next.js" }] } };
  const comparison = compareSecurityReports(previous, current);
  assert.deepEqual(comparison.regressionHistory.recurringFailurePatterns, ["full-suite:assertion"]);
  assert.deepEqual(comparison.regressionHistory.newFailurePatterns, ["selected-regression:network-or-service"]);
  assert.deepEqual(comparison.regressionHistory.persistentTestGaps, ["src/legacy.js"]);
  assert.deepEqual(comparison.regressionHistory.resolvedTestGaps, ["src/new.js"]);
  assert.deepEqual(comparison.regressionHistory.recurringSelectedTests, ["tests/a.test.mjs"]);
});
