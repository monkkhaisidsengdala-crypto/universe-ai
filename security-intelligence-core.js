const LEVEL_RANK = { low: 0, medium: 1, high: 2, critical: 3 };

export function buildSecurityReport({ impact, review, moduleImpact = null, regression = null, testExecution = null, testFailure = null, testRootCause = null, fixProposal = null, metadata = {} } = {}) {
  if (!impact || !review) throw new TypeError("impact and review results are required");
  const timestamp = metadata.timestamp || new Date().toISOString();
  const report = {
    schemaVersion: 1,
    generatedAt: timestamp,
    commit: String(metadata.commit || "unknown").slice(0, 80),
    pullRequest: metadata.pullRequest ? String(metadata.pullRequest).slice(0, 40) : null,
    baseRef: String(metadata.baseRef || "unknown").slice(0, 120),
    headRef: String(metadata.headRef || "unknown").slice(0, 120),
    impact: {
      score: Number(impact.score) || 0,
      level: LEVEL_RANK[impact.level] === undefined ? "unknown" : impact.level,
      files: Array.isArray(impact.files) ? impact.files.slice(0, 8) : [],
      addedLines: Number(impact.addedLines) || 0,
      deletedLines: Number(impact.deletedLines) || 0,
      categories: Array.isArray(impact.categories) ? impact.categories.slice(0, 20) : [],
      signals: Array.isArray(impact.signals) ? impact.signals.slice(0, 50) : [],
      recommendations: Array.isArray(impact.recommendations) ? impact.recommendations.slice(0, 30) : []
    },
    review: {
      validInput: Boolean(review.validInput),
      verdict: String(review.verdict || "unknown"),
      counts: {
        high: Number(review.counts?.high) || 0,
        medium: Number(review.counts?.medium) || 0,
        low: Number(review.counts?.low) || 0
      },
      findings: Array.isArray(review.findings) ? review.findings.slice(0, 100) : []
    },
    moduleImpact: moduleImpact ? {
      schemaVersion: 1,
      changedFiles: Array.isArray(moduleImpact.changedFiles) ? moduleImpact.changedFiles.slice(0, 50) : [],
      impactedDependents: Array.isArray(moduleImpact.impactedDependents) ? moduleImpact.impactedDependents.slice(0, 100) : [],
      impactedCount: Number(moduleImpact.impactedCount) || 0,
      risk: String(moduleImpact.risk || "unknown"),
      unresolvedImports: Array.isArray(moduleImpact.unresolvedImports) ? moduleImpact.unresolvedImports.slice(0, 50) : [],
      graphSummary: moduleImpact.graphSummary || null,
      recommendations: Array.isArray(moduleImpact.recommendations) ? moduleImpact.recommendations.slice(0, 30) : []
    } : null,
    testExecution: testExecution ? {
      schemaVersion: 1,
      status: String(testExecution.status || "unknown"),
      selectedTests: Array.isArray(testExecution.selectedTests) ? testExecution.selectedTests.slice(0, 30) : [],
      selectedStatus: String(testExecution.selectedStatus || "unknown"),
      selectedExitCode: Number.isInteger(testExecution.selectedExitCode) ? testExecution.selectedExitCode : null,
      fullSuiteStatus: String(testExecution.fullSuiteStatus || "unknown"),
      fullSuiteExitCode: Number.isInteger(testExecution.fullSuiteExitCode) ? testExecution.fullSuiteExitCode : null,
      durationMs: Number(testExecution.durationMs) || 0,
      truncated: Boolean(testExecution.truncated),
      confidence: "ci-execution-result"
    } : null,
    testFailure: testFailure ? { schemaVersion: 1, status: String(testFailure.status || "unknown"), failedStages: Array.isArray(testFailure.failedStages) ? testFailure.failedStages.slice(0, 5) : [], selectedTests: Array.isArray(testFailure.selectedTests) ? testFailure.selectedTests.slice(0, 30) : [], affectedFiles: Array.isArray(testFailure.affectedFiles) ? testFailure.affectedFiles.slice(0, 50) : [], likelyAreas: Array.isArray(testFailure.likelyAreas) ? testFailure.likelyAreas.slice(0, 10) : [], recommendations: Array.isArray(testFailure.recommendations) ? testFailure.recommendations.slice(0, 12) : [] } : null,
    testRootCause: testRootCause ? { schemaVersion: 1, status: String(testRootCause.status || "unknown"), likelyClasses: Array.isArray(testRootCause.likelyClasses) ? testRootCause.likelyClasses.slice(0, 10) : [], relatedFiles: Array.isArray(testRootCause.relatedFiles) ? testRootCause.relatedFiles.slice(0, 50) : [], failures: Array.isArray(testRootCause.failures) ? testRootCause.failures.slice(0, 5).map(item => ({ stage: String(item.stage || ""), classification: String(item.classification || "unknown"), exitCode: Number.isInteger(item.exitCode) ? item.exitCode : null, signal: item.signal || null, outputAvailable: Boolean(item.outputAvailable), timedOut: Boolean(item.timedOut), excerpts: Array.isArray(item.excerpts) ? item.excerpts.slice(0, 5).map(value => String(value).slice(0, 1200)) : [] })) : [], recommendations: Array.isArray(testRootCause.recommendations) ? testRootCause.recommendations.slice(0, 10) : [], confidence: String(testRootCause.confidence || "unknown"), limitations: Array.isArray(testRootCause.limitations) ? testRootCause.limitations.slice(0, 5) : [] } : null,
    fixProposal: fixProposal ? { schemaVersion: 1, status: String(fixProposal.status || "unknown"), proposals: Array.isArray(fixProposal.proposals) ? fixProposal.proposals.slice(0, 10).map(item => ({ id: String(item.id || ""), category: String(item.category || ""), title: String(item.title || ""), evidence: Array.isArray(item.evidence) ? item.evidence.slice(0, 3).map(entry => ({ stage: String(entry.stage || ""), classification: String(entry.classification || ""), excerpts: Array.isArray(entry.excerpts) ? entry.excerpts.slice(0, 3).map(value => String(value).slice(0, 500)) : [] })) : [], candidateFiles: Array.isArray(item.candidateFiles) ? item.candidateFiles.slice(0, 20) : [], actions: Array.isArray(item.actions) ? item.actions.slice(0, 5) : [], regressionCases: Array.isArray(item.regressionCases) ? item.regressionCases.slice(0, 10) : [], acceptanceCriteria: Array.isArray(item.acceptanceCriteria) ? item.acceptanceCriteria.slice(0, 5) : [] })) : [], candidateFiles: Array.isArray(fixProposal.candidateFiles) ? fixProposal.candidateFiles.slice(0, 30) : [], existingRegressionTests: Array.isArray(fixProposal.existingRegressionTests) ? fixProposal.existingRegressionTests.slice(0, 30) : [], suggestedTestCases: Array.isArray(fixProposal.suggestedTestCases) ? fixProposal.suggestedTestCases.slice(0, 20) : [], limitations: Array.isArray(fixProposal.limitations) ? fixProposal.limitations.slice(0, 5) : [] } : null,
    regression: regression ? {
      changedFiles: Array.isArray(regression.changedFiles) ? regression.changedFiles.slice(0, 50) : [],
      discoveredTestFiles: Number(regression.discoveredTestFiles) || 0,
      selectedTests: Array.isArray(regression.selectedTests) ? regression.selectedTests.slice(0, 100) : [],
      coveredChangedFiles: Array.isArray(regression.coveredChangedFiles) ? regression.coveredChangedFiles.slice(0, 50) : [],
      uncoveredChangedFiles: Array.isArray(regression.uncoveredChangedFiles) ? regression.uncoveredChangedFiles.slice(0, 50) : [],
      coverage: Number.isFinite(regression.coverage) ? regression.coverage : null,
      confidence: String(regression.confidence || "unknown"),
      testGapAnalysis: regression.testGapAnalysis ? {
        totalGaps: Number(regression.testGapAnalysis.totalGaps) || 0,
        counts: regression.testGapAnalysis.counts || {},
        prioritized: Array.isArray(regression.testGapAnalysis.prioritized) ? regression.testGapAnalysis.prioritized.slice(0, 100) : [],
        inventoryTruncated: Boolean(regression.testGapAnalysis.inventoryTruncated),
        confidence: String(regression.testGapAnalysis.confidence || "unknown")
      } : null,
      recommendations: Array.isArray(regression.recommendations) ? regression.recommendations.slice(0, 30) : []
    } : null
  };
  return report;
}


export function compareRegressionHistory(previous, current) {
  if (!previous || !current || previous.schemaVersion !== 1 || current.schemaVersion !== 1) {
    return { comparable: false, reason: "ต้องใช้รายงาน schemaVersion 1 ทั้งสองชุด" };
  }
  const oldClasses = new Set(previous.testRootCause?.likelyClasses || []);
  const newClasses = new Set(current.testRootCause?.likelyClasses || []);
  const oldGaps = new Set((previous.regression?.testGapAnalysis?.prioritized || []).map(item => item.file));
  const newGaps = new Set((current.regression?.testGapAnalysis?.prioritized || []).map(item => item.file));
  const oldTests = new Set(previous.regression?.selectedTests || []);
  const newTests = new Set(current.regression?.selectedTests || []);
  const oldFailures = new Set((previous.testRootCause?.failures || []).map(item => item.stage + ":" + item.classification));
  const newFailures = new Set((current.testRootCause?.failures || []).map(item => item.stage + ":" + item.classification));
  return {
    comparable: true,
    recurringFailurePatterns: [...newFailures].filter(item => oldFailures.has(item)).slice(0, 20),
    newFailurePatterns: [...newFailures].filter(item => !oldFailures.has(item)).slice(0, 20),
    resolvedFailurePatterns: [...oldFailures].filter(item => !newFailures.has(item)).slice(0, 20),
    recurringErrorClasses: [...newClasses].filter(item => oldClasses.has(item)).slice(0, 10),
    newErrorClasses: [...newClasses].filter(item => !oldClasses.has(item)).slice(0, 10),
    resolvedErrorClasses: [...oldClasses].filter(item => !newClasses.has(item)).slice(0, 10),
    persistentTestGaps: [...newGaps].filter(item => oldGaps.has(item)).slice(0, 30),
    newTestGaps: [...newGaps].filter(item => !oldGaps.has(item)).slice(0, 30),
    resolvedTestGaps: [...oldGaps].filter(item => !newGaps.has(item)).slice(0, 30),
    recurringSelectedTests: [...newTests].filter(item => oldTests.has(item)).slice(0, 30)
  };
}

export function compareSecurityReports(previous, current) {
  if (!previous || !current || previous.schemaVersion !== 1 || current.schemaVersion !== 1) {
    return { comparable: false, reason: "ต้องใช้รายงาน schemaVersion 1 ทั้งสองชุด" };
  }
  const oldScore = Number(previous.impact?.score);
  const newScore = Number(current.impact?.score);
  if (!Number.isFinite(oldScore) || !Number.isFinite(newScore)) {
    return { comparable: false, reason: "คะแนนความเสี่ยงไม่ถูกต้อง" };
  }
  const previousFindings = previous.review?.counts || {};
  const currentFindings = current.review?.counts || {};
  const previousFiles = new Set(previous.impact?.files || []);
  const currentFiles = new Set(current.impact?.files || []);
  const addedFiles = [...currentFiles].filter(file => !previousFiles.has(file));
  const removedFiles = [...previousFiles].filter(file => !currentFiles.has(file));
  const scoreDelta = newScore - oldScore;
  const oldLevel = previous.impact?.level || "unknown";
  const newLevel = current.impact?.level || "unknown";
  const levelDelta = LEVEL_RANK[newLevel] === undefined || LEVEL_RANK[oldLevel] === undefined
    ? null : LEVEL_RANK[newLevel] - LEVEL_RANK[oldLevel];
  const findingDelta = {};
  for (const key of ["high", "medium", "low"]) {
    findingDelta[key] = (Number(currentFindings[key]) || 0) - (Number(previousFindings[key]) || 0);
  }
  return {
    comparable: true,
    scoreDelta,
    direction: scoreDelta > 0 ? "increased" : scoreDelta < 0 ? "decreased" : "unchanged",
    levelDelta,
    previousLevel: oldLevel,
    currentLevel: newLevel,
    findingDelta,
    addedFiles,
    removedFiles,
    testExecution: {
      previous: previous.testExecution?.status || "unknown",
      current: current.testExecution?.status || "unknown",
      improved: previous.testExecution?.status === "failed" && current.testExecution?.status === "passed"
    },
    regressionHistory: compareRegressionHistory(previous, current),
    testFailure: {
      previous: previous.testFailure?.status || "unknown",
      current: current.testFailure?.status || "unknown",
      addedAreas: (current.testFailure?.likelyAreas || []).filter(area => !(previous.testFailure?.likelyAreas || []).includes(area)),
      resolvedAreas: (previous.testFailure?.likelyAreas || []).filter(area => !(current.testFailure?.likelyAreas || []).includes(area)),
      newFailedStages: (current.testFailure?.failedStages || []).filter(stage => !(previous.testFailure?.failedStages || []).includes(stage)),
      resolvedFailedStages: (previous.testFailure?.failedStages || []).filter(stage => !(current.testFailure?.failedStages || []).includes(stage))
    }
  };
}

export function renderSecurityReportMarkdown(report, comparison = null) {
  const lines = [
    "# Universe AI Security Review",
    "",
    `- Generated: ${report.generatedAt}`,
    `- Commit: ${report.commit}`,
    `- Pull request: ${report.pullRequest || "n/a"}`,
    `- Impact: ${report.impact.level} (${report.impact.score}/100)`,
    `- Changed files: ${report.impact.files.length}`,
    `- Added/deleted lines: +${report.impact.addedLines}/-${report.impact.deletedLines}`,
    `- Static findings: high ${report.review.counts.high}, medium ${report.review.counts.medium}, low ${report.review.counts.low}`,
    "",
    "## Affected files",
    ...report.impact.files.map(file => `- ${file}`),
    "",
    "## Recommended checks",
    ...(report.impact.recommendations.length ? report.impact.recommendations.map(item => `- ${item}`) : ["- No additional heuristic recommendations."]),
    "",
    ...(report.moduleImpact ? [
      "",
      "## Module dependency impact",
      `- Impacted dependents: ${report.moduleImpact.impactedCount} (${report.moduleImpact.risk})`,
      ...(report.moduleImpact.impactedDependents.length ? report.moduleImpact.impactedDependents.map(file => `- Dependent: ${file}`) : ["- No local dependents identified."]),
      `- Graph inventory: ${report.moduleImpact.graphSummary?.files ?? "n/a"} files, ${report.moduleImpact.graphSummary?.edges ?? "n/a"} edges`
    ] : []),
    ...(report.regression ? [
      "",
      "## Regression test selection",
      `- Test files discovered: ${report.regression.discoveredTestFiles}`,
      `- Selected tests: ${report.regression.selectedTests.length}`,
      `- Direct-import coverage estimate: ${report.regression.coverage === null ? "n/a" : report.regression.coverage + "%"}`,
      ...(report.regression.selectedTests.length ? report.regression.selectedTests.map(file => `- Run: ${file}`) : ["- No affected test file selected."]),
      ...(report.regression.uncoveredChangedFiles.length ? report.regression.uncoveredChangedFiles.map(file => `- Test gap to review: ${file}`) : ["- No direct-import test gaps detected."]),
      ...(report.regression.testGapAnalysis ? [
        `- Total untested-module candidates: ${report.regression.testGapAnalysis.totalGaps}`,
        ...report.regression.testGapAnalysis.prioritized.slice(0, 20).map(gap => `- [${gap.priority.toUpperCase()} ${gap.score}/100] ${gap.file}: ${gap.suggestedCases.join("; ")}`)
      ] : [])
    ] : []),
    ...(report.testExecution ? [
      "",
      "## Automated test execution",
      `- Overall status: ${report.testExecution.status}`,
      `- Selected regression tests: ${report.testExecution.selectedTests.length} (${report.testExecution.selectedStatus})`,
      `- Full suite: ${report.testExecution.fullSuiteStatus}`,
      `- Duration: ${report.testExecution.durationMs} ms`,
      ...(report.testExecution.selectedTests.length ? report.testExecution.selectedTests.map(file => `- Executed: ${file}`) : [])
    ] : []),
    ...(report.fixProposal ? [
      "",
      "## Fix proposal and regression plan",
      `- Status: ${report.fixProposal.status}`,
      `- Proposal count: ${report.fixProposal.proposals.length}`,
      ...(report.fixProposal.existingRegressionTests.length ? report.fixProposal.existingRegressionTests.map(file => `- Existing regression test: ${file}`) : ["- Existing regression tests: none selected"]),
      ...report.fixProposal.proposals.flatMap(item => [`### ${item.title} (${item.category})`, `- Candidate files: ${item.candidateFiles.join(", ") || "not identified"}`, ...item.actions.map(value => `- Suggested action: ${value}`), ...item.regressionCases.map(value => `- Regression case: ${value}`), ...item.acceptanceCriteria.map(value => `- Acceptance: ${value}`)]),
      ...report.fixProposal.limitations.map(value => `- Limitation: ${value}`)
    ] : []),
    ...(report.testRootCause ? [
      "",
      "## Test root-cause evidence",
      `- Analysis status: ${report.testRootCause.status}`,
      `- Likely error classes: ${report.testRootCause.likelyClasses.join(", ") || "none identified"}`,
      ...report.testRootCause.failures.flatMap(item => [`- ${item.stage}: ${item.classification} (exit ${item.exitCode ?? "unknown"})`, ...item.excerpts.map(line => `  - ${line}`)]),
      ...report.testRootCause.recommendations.map(item => `- Next check: ${item}`),
      ...report.testRootCause.limitations.map(item => `- Limitation: ${item}`)
    ] : []),
    ...(report.testFailure ? [
      "",
      "## Test failure triage",
      `- Triage status: ${report.testFailure.status}`,
      `- Failed stages: ${report.testFailure.failedStages.join(", ") || "none"}`,
      `- Likely areas: ${report.testFailure.likelyAreas.join(", ") || "not identified"}`,
      ...(report.testFailure.affectedFiles.length ? report.testFailure.affectedFiles.map(file => `- Related file: ${file}`) : []),
      ...report.testFailure.recommendations.map(item => `- Triage: ${item}`)
    ] : []),
    "## Limitations",
    "This is a heuristic review artifact, not a security certification or proof of absence of vulnerabilities."
  ];
  if (comparison?.comparable) {
    lines.splice(10, 0, "", "## Comparison with supplied baseline", `- Score change: ${comparison.scoreDelta >= 0 ? "+" : ""}${comparison.scoreDelta} (${comparison.direction})`, `- Impact level: ${comparison.previousLevel} → ${comparison.currentLevel}`, `- Finding count delta: high ${comparison.findingDelta.high}, medium ${comparison.findingDelta.medium}, low ${comparison.findingDelta.low}`, `- Test execution: ${comparison.testExecution.previous} → ${comparison.testExecution.current}${comparison.testExecution.improved ? " (recovered)" : ""}`, `- Test failure areas added/resolved: ${comparison.testFailure.addedAreas.join(", ") || "none"} / ${comparison.testFailure.resolvedAreas.join(", ") || "none"}`, `- Failed stages added/resolved: ${comparison.testFailure.newFailedStages.join(", ") || "none"} / ${comparison.testFailure.resolvedFailedStages.join(", ") || "none"}`);
  }
  return lines.join("\n") + "\n";
}
