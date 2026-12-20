const TEST_PATH = /(?:^|\/)(?:tests?|__tests__|spec)(?:\/|$)|\.(?:test|spec)\.[cm]?js$/i;
const MAX_TESTS = 5000;

export function analyzeRegressionCoverage(graph, changedPaths = []) {
  const files = Array.isArray(graph?.files) ? graph.files : [];
  const known = new Set(files);
  const tests = files.filter(file => TEST_PATH.test(file)).slice(0, MAX_TESTS);
  const reverse = graph?.dependents || {};
  const changed = [...new Set(changedPaths.map(value => String(value).replace(/\\/g, "/")))].filter(file => known.has(file));
  const selected = new Set();
  const queue = [...changed];
  const reached = new Set(changed);
  while (queue.length) {
    const current = queue.shift();
    for (const dependent of reverse[current] || []) {
      if (!reached.has(dependent)) {
        reached.add(dependent);
        queue.push(dependent);
      }
    }
  }
  for (const file of reached) if (TEST_PATH.test(file)) selected.add(file);
  const testTargets = new Map(tests.map(file => [file, new Set(graph.dependencies?.[file] || [])]));
  const coveredChangedFiles = [];
  const uncoveredChangedFiles = [];
  for (const file of changed) {
    const directTests = tests.filter(testFile => testTargets.get(testFile)?.has(file));
    if (directTests.length) {
      coveredChangedFiles.push({ file, tests: directTests });
      directTests.forEach(testFile => selected.add(testFile));
    } else {
      uncoveredChangedFiles.push(file);
    }
  }
  const selectedTests = [...selected].sort();
  const recommendations = [];
  if (selectedTests.length) recommendations.push("รันชุดทดสอบที่เลือกและ regression suite ทั้งหมดก่อน merge");
  if (uncoveredChangedFiles.length) recommendations.push("เพิ่มหรือยืนยันการทดสอบสำหรับไฟล์ที่ไม่มี test import เชื่อมโยงโดยตรง");
  if (!tests.length) recommendations.push("ยังไม่พบไฟล์ทดสอบตามรูปแบบ tests, __tests__, test หรือ spec");
  return {
    changedFiles: changed,
    discoveredTestFiles: tests.length,
    selectedTests,
    coveredChangedFiles,
    uncoveredChangedFiles,
    coverage: changed.length ? Math.round((coveredChangedFiles.length / changed.length) * 100) : null,
    confidence: "static-import-heuristic",
    recommendations
  };
}
