const RULES = [
  { id: "dynamic-code", severity: "high", title: "Dynamic code execution", pattern: /\b(?:eval\s*\(|new\s+Function\s*\()/, advice: "หลีกเลี่ยงการประมวลผล source แบบ dynamic หรือใช้ interpreter ที่จำกัดความสามารถ" },
  { id: "process-execution", severity: "high", title: "Process execution API", pattern: /\b(?:child_process|execSync|spawnSync|execFileSync)\b/, advice: "ตรวจสอบ input validation, allowlist, timeout และการแยกสิทธิ์ของ process" },
  { id: "secret-literal", severity: "high", title: "Possible credential literal", pattern: /(?:AIza[0-9A-Za-z_-]{25,}|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/, advice: "นำ credential ออกจาก source และเปลี่ยน secret ที่อาจรั่วไหล" },
  { id: "unsafe-html", severity: "high", title: "Unsafe HTML sink", pattern: /\.innerHTML\s*=/, advice: "ใช้ textContent หรือ DOM APIs; หากจำเป็นต้อง HTML ให้ sanitize ด้วย library ที่เชื่อถือได้" },
  { id: "workflow-broad-permissions", severity: "high", title: "Broad workflow permissions", pattern: /\bpermissions:\s*write-all\b/, advice: "กำหนด permissions แบบ least privilege เป็นราย scope" },
  { id: "workflow-untrusted-trigger", severity: "high", title: "Privileged workflow trigger", pattern: /\bpull_request_target\b/, advice: "อย่ารันโค้ดจาก fork ด้วยสิทธิ์ privileged; แยกการอ่าน metadata จากการ execute code" },
  { id: "weak-random", severity: "medium", title: "Non-cryptographic randomness", pattern: /\bMath\.random\s*\(/, advice: "ใช้ crypto.getRandomValues หรือ crypto.randomUUID สำหรับ token และ identifier ที่มีความสำคัญด้านความปลอดภัย" },
  { id: "debugger", severity: "low", title: "Debugger statement", pattern: /^\s*\+\s*debugger\s*;?\s*$/, advice: "ลบ debugger ก่อน merge" },
  { id: "disabled-tls", severity: "high", title: "TLS verification disabled", pattern: /\brejectUnauthorized\s*:\s*false\b/, advice: "เปิดการตรวจสอบ TLS certificate กลับมา" },
  { id: "weak-hash", severity: "medium", title: "Weak cryptographic hash", pattern: /createHash\s*\(\s*["'](?:md5|sha1)["']\s*\)/i, advice: "ใช้ SHA-256 หรือ algorithm ที่เหมาะกับ use case; password ต้องใช้ password hashing เฉพาะทาง" }
];
const TEST_PATH = /(^|\/)(?:tests?|__tests__)(\/|$)|\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const CONFIG_PATH = /^(?:\.github\/workflows\/|migrations\/)|^(?:wrangler\.toml|package\.json)$/i;
const MAX_REVIEW_PATCH_LENGTH = 256 * 1024;
const MAX_REVIEW_PATCH_FILES = 50;

export function reviewUnifiedPatch(input) {
  const patch = String(input ?? "");
  const findings = [];
  const files = [];
  const errors = [];
  if (!patch.trim()) errors.push("กรุณาใส่ unified diff ก่อนตรวจ Code Review");
  if (patch.length > MAX_REVIEW_PATCH_LENGTH) errors.push("Patch ยาวเกิน 256 KiB");
  const sections = patch.split(/^diff --git /m).slice(1);
  if (!sections.length && patch.trim()) errors.push("ไม่พบ diff --git header");
  let addedLines = 0;
  if (sections.length > MAX_REVIEW_PATCH_FILES) errors.push("Patch มีไฟล์มากกว่า 50 ไฟล์");
  for (const section of sections.slice(0, MAX_REVIEW_PATCH_FILES)) {
    const header = section.split("\n", 1)[0].match(/^a\/(.+) b\/(.+)$/);
    if (!header) continue;
    const filePath = header[2];
    files.push(filePath);
    const lines = section.split("\n");
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      if (!line.startsWith("+") || line.startsWith("+++")) continue;
      addedLines++;
      const source = line.slice(1);
      for (const rule of RULES) {
        if (rule.pattern.test(source)) {
          findings.push({
            id: rule.id,
            severity: rule.severity,
            title: rule.title,
            file: filePath,
            lineInPatch: index + 1,
            evidence: source.trim().slice(0, 180),
            advice: rule.advice
          });
        }
      }
    }
    if (CONFIG_PATH.test(filePath)) {
      findings.push({
        id: "sensitive-config",
        severity: "medium",
        title: "Sensitive configuration or migration changed",
        file: filePath,
        lineInPatch: 1,
        evidence: filePath,
        advice: "ตรวจผลกระทบ, rollback plan, permissions และ environment ก่อน merge"
      });
    }
  }
  const hasTests = files.some(path => TEST_PATH.test(path));
  const sourceFiles = files.filter(path => /\.(?:[cm]?[jt]sx?)$/i.test(path) && !TEST_PATH.test(path));
  if (sourceFiles.length && !hasTests) {
    findings.push({
      id: "missing-tests",
      severity: "medium",
      title: "No test file included in this patch",
      file: sourceFiles[0],
      lineInPatch: 1,
      evidence: sourceFiles.join(", ").slice(0, 180),
      advice: "เพิ่ม regression tests สำหรับ behavior ที่เปลี่ยน และทดสอบทั้งกรณีปกติ/ขอบเขต/ข้อผิดพลาด"
    });
  }
  const severityRank = { high: 0, medium: 1, low: 2, info: 3 };
  findings.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  const unique = [];
  const seen = new Set();
  for (const finding of findings) {
    const key = finding.id + "|" + finding.file + "|" + finding.evidence;
    if (!seen.has(key)) { seen.add(key); unique.push(finding); }
  }
  const counts = { high: 0, medium: 0, low: 0 };
  for (const finding of unique) if (counts[finding.severity] !== undefined) counts[finding.severity]++;
  return {
    validInput: errors.length === 0,
    errors,
    files: [...new Set(files)],
    addedLines,
    findings: unique.slice(0, 100),
    counts,
    verdict: errors.length ? "invalid" : counts.high ? "block" : counts.medium ? "review" : "no-high-risk-findings",
    mode: "heuristic-read-only"
  };
}
