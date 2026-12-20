export const MAX_PATCH_LENGTH = 24000;
export const MAX_PATCH_FILES = 8;
const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /\b(?:AIza[0-9A-Za-z_-]{25,}|gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,})\b/,
  /\b(?:api[_-]?key|secret|password|passwd|access[_-]?token)\b\s*[:=]\s*["'][^"']{12,}["']/i
];
const BLOCKED_PATHS = new Set([".env", ".env.local", ".env.production"]);
export function validatePatchPath(value) {
  const path = String(value ?? "").trim();
  if (!path || path.length > 240 || path.startsWith("/") || path.includes("\\") ||
      path.split("/").some(part => !part || part === "." || part === "..") ||
      !/^[A-Za-z0-9._/@+-]+$/.test(path) || BLOCKED_PATHS.has(path) ||
      path.split("/").some(part => part.startsWith(".env"))) {
    return { valid: false, reason: "พาธไม่ปลอดภัยหรืออยู่นอก repository" };
  }
  return { valid: true, path };
}
export function validateUnifiedPatch(input) {
  const patch = String(input ?? "");
  const errors = [], warnings = [], files = [];
  if (!patch.trim()) errors.push("ไม่พบเนื้อหา Patch");
  if (patch.length > MAX_PATCH_LENGTH) errors.push("Patch ยาวเกิน 24,000 ตัวอักษร");
  if (/^GIT binary patch|^Binary files /m.test(patch)) errors.push("ไม่รองรับ binary patch");
  if (/^rename (?:from|to) /m.test(patch)) errors.push("ไม่รองรับการ rename ไฟล์ในรุ่นนี้");
  if (/^deleted file mode /m.test(patch) || /^--- \/dev\/null$/m.test(patch)) errors.push("ไม่อนุญาตให้ลบไฟล์ผ่าน Patch Validator");
  if (SECRET_PATTERNS.some(pattern => pattern.test(patch))) errors.push("พบรูปแบบที่อาจเป็น secret หรือ credential ใน Patch");
  const sections = patch.split(/^diff --git /m).slice(1);
  if (!sections.length) {
    errors.push("ต้องเป็น unified diff ที่มี diff --git header");
  } else {
    for (const section of sections) {
      const header = section.split("\n", 1)[0];
      const match = header.match(/^a\/(.+) b\/(.+)$/);
      if (!match) { errors.push("รูปแบบ diff --git header ไม่ถูกต้อง"); continue; }
      const oldPath = validatePatchPath(match[1]), newPath = validatePatchPath(match[2]);
      if (!oldPath.valid || !newPath.valid || oldPath.path !== newPath.path) {
        errors.push("พาธไฟล์ไม่ถูกต้องหรือเปลี่ยนชื่อไฟล์: " + header);
        continue;
      }
      const body = section;
      const oldHeader = body.match(/^--- a\/(.+)$/m);
      const newHeader = body.match(/^\+\+\+ b\/(.+)$/m);
      if (!oldHeader || !newHeader || oldHeader[1] !== oldPath.path || newHeader[1] !== newPath.path) {
        errors.push("ขาด ---/+++ file headers หรือพาธไม่ตรงกัน: " + oldPath.path);
        continue;
      }
      const hunkLines = body.split("\n");
      let hunkCount = 0;
      for (let index = 0; index < hunkLines.length; index++) {
        const line = hunkLines[index];
        if (!line.startsWith("@@ ")) continue;
        const header = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
        if (!header) {
          errors.push("รูปแบบ hunk header ไม่ถูกต้อง: " + oldPath.path);
          continue;
        }
        hunkCount++;
        const expectedOld = header[2] === undefined ? 1 : Number(header[2]);
        const expectedNew = header[4] === undefined ? 1 : Number(header[4]);
        let actualOld = 0, actualNew = 0;
        for (let cursor = index + 1; cursor < hunkLines.length; cursor++) {
          const hunkLine = hunkLines[cursor];
          if (hunkLine.startsWith("@@ ") || hunkLine.startsWith("diff --git ")) break;
          if (hunkLine.startsWith("\\ No newline at end of file")) continue;
          if (hunkLine.startsWith(" ")) { actualOld++; actualNew++; continue; }
          if (hunkLine.startsWith("-")) { actualOld++; continue; }
          if (hunkLine.startsWith("+")) { actualNew++; continue; }
          if (hunkLine === "") continue;
          errors.push("พบแถวใน hunk ที่ไม่มี prefix ถูกต้อง: " + oldPath.path);
        }
        if (actualOld !== expectedOld || actualNew !== expectedNew) {
          errors.push("จำนวนบรรทัดใน hunk ไม่ตรงกับ header สำหรับ " + oldPath.path +
            " (คาดว่า -" + expectedOld + "/+" + expectedNew +
            " แต่พบ -" + actualOld + "/+" + actualNew + ")");
        }
      }
      if (!hunkCount) errors.push("ไม่พบ hunk header สำหรับ " + oldPath.path);
      if (/^\+\+\+ \/dev\/null$/m.test(body)) errors.push("ไม่อนุญาตให้เพิ่มไฟล์ใหม่โดยไม่มีต้นฉบับในรุ่นนี้");
      files.push(oldPath.path);
      if (oldPath.path.startsWith(".github/workflows/") || oldPath.path.startsWith("migrations/") ||
          oldPath.path === "wrangler.toml" || oldPath.path === "package.json") {
        warnings.push("ไฟล์มีผลต่อ workflow, schema หรือ build configuration ต้องตรวจโดยผู้ดูแล: " + oldPath.path);
      }
    }
  }
  if (files.length > MAX_PATCH_FILES) errors.push("Patch มีไฟล์มากกว่า 8 ไฟล์");
  if (new Set(files).size !== files.length) errors.push("พบไฟล์ซ้ำใน Patch");
  return {
    valid: errors.length === 0,
    errors,
    warnings,
    files,
    fileCount: files.length,
    patchLength: patch.length,
    mode: "proposal-only"
  };
}
