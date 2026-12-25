const MAX_PATCH_LENGTH = 1_000_000;
const MAX_PATCH_FILES = 100;

const PATH_RULES = [
  { id: "database-migration", pattern: /^(?:migrations\/|schema\/)/i, points: 30, label: "Database schema or migration", checks: ["ตรวจ migration บนฐานข้อมูลทดสอบ", "เตรียมแผน rollback และตรวจ backward compatibility"] },
  { id: "workflow-security", pattern: /^\.github\/workflows\//i, points: 25, label: "CI/CD workflow", checks: ["ตรวจ permissions, event triggers และ secrets exposure", "ยืนยันว่าไม่มี privileged execution จาก untrusted pull request"] },
  { id: "runtime-config", pattern: /^(?:wrangler\.toml|wrangler\.jsonc|\.github\/dependabot\.yml)$/i, points: 25, label: "Runtime or deployment configuration", checks: ["ตรวจ environment bindings, routes และ deployment targets"] },
  { id: "dependency-manifest", pattern: /^(?:package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/i, points: 20, label: "Dependency graph", checks: ["ตรวจ package provenance, advisories และ license metadata"] },
  { id: "worker-api", pattern: /^(?:worker(?:-standalone)?\.js|src\/.*worker.*\.js)$/i, points: 20, label: "Worker API or request handling", checks: ["ตรวจ authentication, authorization, input validation และ rate limits"] },
  { id: "ai-core", pattern: /(?:cognitive-core|learning-engine|command-center|developer-agent|plugin-engine|skill-engine)/i, points: 15, label: "AI core, learning or tool execution", checks: ["ตรวจ prompt boundaries, tool permissions และ untrusted input handling"] },
  { id: "security-code", pattern: /(?:security|auth|permission|secret|token)/i, points: 20, label: "Security-sensitive code", checks: ["ตรวจ least privilege, secret handling และ regression tests"] },
  { id: "tests", pattern: /(^|\/)(?:tests?|__tests__)(\/|$)|\.(?:test|spec)\.[cm]?[jt]sx?$/i, points: 0, label: "Automated tests", checks: [] }
];

export function analyzePatchImpact(input) {
  const patch = String(input ?? "");
  const errors = [];
  if (!patch.trim()) errors.push("ไม่พบเนื้อหา Patch");
  if (patch.length > MAX_PATCH_LENGTH) errors.push("Patch ยาวเกิน 1,000,000 ตัวอักษร");
  const sections = patch.split(/^diff --git /m).slice(1);
  if (!sections.length && patch.trim()) errors.push("ไม่พบ diff --git header");
  if (sections.length > MAX_PATCH_FILES) errors.push("Patch มีไฟล์มากกว่า 100 ไฟล์");
  const files = [];
  const categories = new Map();
  let addedLines = 0, deletedLines = 0;
  const signals = [];
  for (const section of sections.slice(0, MAX_PATCH_FILES)) {
    const header = section.split("\n", 1)[0].match(/^a\/(.+) b\/(.+)$/);
    if (!header || header[1] !== header[2]) {
      errors.push("พบ file path ไม่ถูกต้องหรือมีการเปลี่ยนชื่อ");
      continue;
    }
    const file = header[2];
    files.push(file);
    for (const rule of PATH_RULES) {
      if (rule.pattern.test(file)) {
        if (!categories.has(rule.id)) categories.set(rule.id, { id: rule.id, label: rule.label, points: rule.points, files: [] });
        categories.get(rule.id).files.push(file);
      }
    }
    for (const line of section.split("\n")) {
      if (line.startsWith("+++") || line.startsWith("---")) continue;
      if (line.startsWith("+")) {
        addedLines++;
        const value = line.slice(1);
        if (/\b(?:DROP\s+TABLE|DROP\s+DATABASE|TRUNCATE\s+TABLE)\b/i.test(value)) signals.push({ id: "destructive-sql", points: 25, detail: "พบคำสั่ง SQL ที่อาจลบข้อมูล" });
        if (/\b(?:deleteMany|deleteAll|delete\s+from)\b/i.test(value)) signals.push({ id: "bulk-delete", points: 15, detail: "พบรูปแบบลบข้อมูลจำนวนมาก" });
        if (/\b(?:authorization|authorize|permission|role|accessControl)\b/i.test(value)) signals.push({ id: "access-control-change", points: 10, detail: "มีการเปลี่ยนแปลงที่เกี่ยวข้องกับสิทธิ์การเข้าถึง" });
      } else if (line.startsWith("-")) deletedLines++;
    }
  }
  if (new Set(files).size !== files.length) errors.push("พบ file path ซ้ำใน Patch");
  const categoryList = [...categories.values()];
  const score = Math.min(100, categoryList.reduce((sum, item) => sum + item.points, 0) + signals.reduce((sum, item) => sum + item.points, 0) + (files.length > 4 ? 10 : 0));
  const level = score >= 60 ? "critical" : score >= 35 ? "high" : score >= 15 ? "medium" : "low";
  const recommendations = [...new Set(categoryList.flatMap(item => PATH_RULES.find(rule => rule.id === item.id)?.checks || []))];
  if (signals.some(item => item.id === "destructive-sql")) recommendations.push("ห้ามรัน migration กับ production ก่อนตรวจ SQL และสำรองข้อมูล");
  if (signals.some(item => item.id === "access-control-change")) recommendations.push("เพิ่มกรณีทดสอบ allow/deny และ privilege escalation");
  if (files.some(file => /\.(?:[cm]?[jt]sx?)$/i.test(file)) && !categoryList.some(item => item.id === "tests")) recommendations.push("พิจารณาเพิ่ม regression tests สำหรับ source code ที่เปลี่ยน");
  return {
    validInput: errors.length === 0,
    errors,
    files: [...new Set(files)],
    addedLines,
    deletedLines,
    categories: categoryList,
    signals,
    score,
    level,
    recommendations: [...new Set(recommendations)],
    mode: "heuristic-impact-estimate"
  };
}
