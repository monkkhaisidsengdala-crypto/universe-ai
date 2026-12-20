const MAX_TEXT = 1200;
const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\\s\\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /((?:api[_-]?key|secret|password|token|authorization)\\s*[:=]\\s*)[^\\s,;]+/gi,
  /Bearer\\s+[A-Za-z0-9._~+\\/-]+=*/gi
];

function clean(value) {
  let text = String(value ?? "").replace(/\\u001b\\[[0-9;]*m/g, "").replace(/[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]/g, " ");
  for (const pattern of SECRET_PATTERNS) text = text.replace(pattern, "[REDACTED]");
  return text.slice(0, MAX_TEXT);
}

function classify(text) {
  const value = text.toLowerCase();
  if (/assertionerror|expected .* (?:to equal|to be|strictly)/.test(value)) return "assertion";
  if (/typeerror|cannot read propert|undefined is not|not a function/.test(value)) return "type-or-null-reference";
  if (/syntaxerror|unexpected token|unexpected end/.test(value)) return "syntax";
  if (/timeout|timed out|aborterror/.test(value)) return "timeout";
  if (/econnrefused|enotfound|fetch failed|network/.test(value)) return "network-or-service";
  if (/permission denied|eacces|unauthorized|forbidden/.test(value)) return "permission";
  return "unclassified";
}

export function analyzeTestRootCause({ selectedResult = null, fullResult = null, changedFiles = [], impactedDependents = [] } = {}) {
  const runs = [
    { stage: "selected-regression", result: selectedResult },
    { stage: "full-suite", result: fullResult }
  ];
  const failures = [];
  for (const run of runs) {
    if (!run.result || run.result.status === 0) continue;
    const output = clean([run.result.stderr, run.result.stdout].filter(Boolean).join("\\n"));
    const lines = output.split(/\\r?\\n/).map(line => line.trim()).filter(Boolean);
    const errorLines = lines.filter(line => /(?:not ok |Error:|AssertionError|TypeError|SyntaxError|failed|timed out|ECONN|EACCES)/i.test(line)).slice(-8);
    failures.push({
      stage: run.stage,
      exitCode: Number.isInteger(run.result.status) ? run.result.status : null,
      signal: run.result.signal || null,
      classification: classify(errorLines.join(" ") || output),
      excerpts: errorLines.map(clean).slice(-5),
      outputAvailable: Boolean(output),
      timedOut: Boolean(run.result.error?.code === "ETIMEDOUT")
    });
  }
  const files = [...new Set([...(Array.isArray(changedFiles) ? changedFiles : []), ...(Array.isArray(impactedDependents) ? impactedDependents : [])].map(String))].filter(item => item.length <= 240).slice(0, 50);
  const classes = [...new Set(failures.map(item => item.classification))];
  const recommendations = [];
  if (classes.includes("assertion")) recommendations.push("เปรียบเทียบ expected/actual และเพิ่ม regression test ที่ทำซ้ำ assertion นี้");
  if (classes.includes("type-or-null-reference")) recommendations.push("ตรวจค่า null/undefined, schema validation และ boundary ก่อนเรียกใช้ property");
  if (classes.includes("syntax")) recommendations.push("ตรวจ syntax และรัน quality check กับไฟล์ที่เปลี่ยน");
  if (classes.includes("timeout")) recommendations.push("ตรวจ async completion, timeout budget และการ cleanup resource");
  if (classes.includes("network-or-service")) recommendations.push("ตรวจ service dependency, mock/stub และการจัดการ network failure");
  if (classes.includes("permission")) recommendations.push("ตรวจสิทธิ์และ authorization โดยไม่เปิดเผย credentials");
  if (!failures.length) recommendations.push("ไม่มีหลักฐาน test failure ในผลลัพธ์ที่ให้มา");
  if (failures.some(item => item.classification === "unclassified")) recommendations.push("ตรวจ log เต็มใน CI เพื่อระบุ failure ที่ยังจำแนกไม่ได้");
  return {
    schemaVersion: 1,
    status: failures.length ? "failure-evidence-analyzed" : (selectedResult || fullResult) ? "no-failure-evidence" : "insufficient-evidence",
    failures,
    likelyClasses: classes,
    relatedFiles: files,
    recommendations: recommendations.slice(0, 10),
    confidence: "bounded-log-pattern-analysis",
    limitations: ["การจัดประเภทจากข้อความ log เป็น heuristic ไม่ใช่การพิสูจน์ root cause", "ตัวอย่าง log ถูกจำกัดและปกปิดรูปแบบ secrets ที่รู้จัก", "ต้องตรวจ full CI logs และให้มนุษย์ยืนยันก่อนแก้โค้ด"]
  };
}
