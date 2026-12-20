const TEST_PATH = /^(?:tests?|__tests__|spec)\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+\.(?:test|spec)\.[cm]?js$/i;
const MAX_SELECTED_TESTS = 30;

export function buildTestExecutionPlan(regression = {}, availableFiles = []) {
  const available = new Set(Array.isArray(availableFiles) ? availableFiles : []);
  const candidates = Array.isArray(regression.selectedTests) ? regression.selectedTests : [];
  const selectedTests = [...new Set(candidates.map(value => String(value))) ]
    .filter(file => TEST_PATH.test(file) && available.has(file))
    .sort()
    .slice(0, MAX_SELECTED_TESTS);
  const reasons = [];
  if (selectedTests.length) reasons.push("เลือกจาก dependency graph ของไฟล์ที่เปลี่ยน");
  if (regression.uncoveredChangedFiles?.length) reasons.push("มีไฟล์เปลี่ยนที่ยังไม่พบ test import โดยตรง จึงต้องพึ่ง full regression suite ด้วย");
  return {
    schemaVersion: 1,
    mode: selectedTests.length ? "selected-plus-full-suite" : "full-suite-only",
    selectedTests,
    truncated: candidates.length > selectedTests.length,
    commands: selectedTests.length ? [
      { executable: "process.execPath", args: ["--test", ...selectedTests], shell: false, timeoutMs: 120000 },
      { executable: "npm", args: ["test"], shell: false, timeoutMs: 120000 }
    ] : [{ executable: "npm", args: ["test"], shell: false, timeoutMs: 120000 }],
    reasons
  };
}

export function summarizeTestExecution(plan, selectedResult, fullResult = null, durationMs = 0) {
  const normalize = result => result ? {
    status: result.status === 0 ? "passed" : "failed",
    exitCode: Number.isInteger(result.status) ? result.status : null,
    signal: result.signal || null
  } : { status: "not-run", exitCode: null, signal: null };
  const selected = plan.selectedTests.length ? normalize(selectedResult) : { status: "not-applicable", exitCode: null, signal: null };
  const full = normalize(fullResult);
  const failed = selected.status === "failed" || full.status === "failed";
  return {
    schemaVersion: 1,
    status: failed ? "failed" : full.status === "passed" && (selected.status === "passed" || selected.status === "not-applicable") ? "passed" : "incomplete",
    selectedTests: plan.selectedTests,
    selectedStatus: selected.status,
    selectedExitCode: selected.exitCode,
    fullSuiteStatus: full.status,
    fullSuiteExitCode: full.exitCode,
    durationMs: Math.max(0, Math.min(600000, Number(durationMs) || 0)),
    truncated: Boolean(plan.truncated),
    confidence: "ci-execution-result"
  };
}
