const TEST_PATH = /(?:^|\/)(?:tests?|__tests__|spec)(?:\/|$)|\.(?:test|spec)\.[cm]?js$/i;
const MAX_TESTS = 5000;
const MAX_GAPS = 100;

function suggestTestCases(file) {
  const path = file.toLowerCase();
  const suggestions = ["กรณีทำงานปกติ (happy path)", "ข้อมูลว่าง ผิดรูปแบบ และค่าขอบเขต"];
  if (/worker|api|route|handler/.test(path)) suggestions.push("HTTP method, status code, input validation และ error response");
  if (/auth|security|permission|token|secret/.test(path)) suggestions.push("กรณีอนุญาต/ปฏิเสธสิทธิ์ และการปกป้องข้อมูลลับ");
  if (/migration|database|db|repository|storage/.test(path)) suggestions.push("ข้อมูลเดิม, transaction failure และความเข้ากันได้ของ schema");
  if (/ai|cognitive|learning|prompt|agent|skill|plugin/.test(path)) suggestions.push("untrusted prompt/input, ขอบเขตเครื่องมือ และการอ้างอิงแหล่งข้อมูล");
  if (/ui|view|component|studio|frontend|command-center/.test(path)) suggestions.push("keyboard, mobile layout, accessibility และสถานะ loading/error");
  return [...new Set(suggestions)].slice(0, 6);
}

function testGapPriority(file, dependentCount) {
  const path = file.toLowerCase();
  let score = 30;
  const signals = ["ไม่มี test file ที่ import โมดูลนี้โดยตรง"];
  if (/worker|api|route|handler/.test(path)) { score += 25; signals.push("เป็นส่วนรับคำขอหรือ API"); }
  if (/auth|security|permission|token|secret/.test(path)) { score += 30; signals.push("เกี่ยวข้องกับความปลอดภัยหรือสิทธิ์"); }
  if (/migration|database|db|repository|storage/.test(path)) { score += 25; signals.push("เกี่ยวข้องกับข้อมูลหรือ persistence"); }
  if (/ai|cognitive|learning|prompt|agent|skill|plugin/.test(path)) { score += 20; signals.push("เกี่ยวข้องกับ AI หรือการทำงานของเครื่องมือ"); }
  score += Math.min(20, dependentCount * 2);
  score = Math.min(100, score);
  return { score, priority: score >= 75 ? "critical" : score >= 55 ? "high" : score >= 35 ? "medium" : "low", signals };
}

export function analyzeRegressionCoverage(graph, changedPaths = []) {
  const files = Array.isArray(graph?.files) ? graph.files : [];
  const known = new Set(files);
  const tests = files.filter(file => TEST_PATH.test(file)).slice(0, MAX_TESTS);
  const reverse = graph?.dependents || {};
  const dependencies = graph?.dependencies || {};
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
  const testTargets = new Map(tests.map(file => [file, new Set(dependencies[file] || [])]));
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
  const testImports = new Set(tests.flatMap(file => [...(testTargets.get(file) || [])]));
  const untestedModules = files.filter(file => !TEST_PATH.test(file) && !testImports.has(file)).slice(0, MAX_GAPS);
  const gapFiles = [...new Set([...uncoveredChangedFiles, ...untestedModules])];
  const prioritizedGaps = gapFiles.map(file => {
    const priority = testGapPriority(file, (reverse[file] || []).length);
    return { file, ...priority, suggestedCases: suggestTestCases(file) };
  }).sort((a, b) => b.score - a.score || a.file.localeCompare(b.file)).slice(0, MAX_GAPS);
  const gapCounts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const gap of prioritizedGaps) gapCounts[gap.priority]++;
  const recommendations = [];
  if (selectedTests.length) recommendations.push("รันชุดทดสอบที่เลือกและ regression suite ทั้งหมดก่อน merge");
  if (uncoveredChangedFiles.length) recommendations.push("จัดการ Test Gap ของไฟล์ที่เปลี่ยนก่อน merge โดยเริ่มจากรายการ priority สูง");
  if (untestedModules.length) recommendations.push("ตรวจสอบโมดูลที่ยังไม่มี test import โดยตรง และยืนยันว่ามีการทดสอบผ่าน integration หรือ contract tests หรือไม่");
  if (!tests.length) recommendations.push("ยังไม่พบไฟล์ทดสอบตามรูปแบบ tests, __tests__, test หรือ spec");
  return {
    changedFiles: changed,
    discoveredTestFiles: tests.length,
    selectedTests,
    coveredChangedFiles,
    uncoveredChangedFiles,
    coverage: changed.length ? Math.round((coveredChangedFiles.length / changed.length) * 100) : null,
    testGapAnalysis: {
      totalGaps: prioritizedGaps.length,
      counts: gapCounts,
      prioritized: prioritizedGaps,
      inventoryTruncated: untestedModules.length >= MAX_GAPS,
      confidence: "static-import-heuristic"
    },
    confidence: "static-import-heuristic",
    recommendations
  };
}
