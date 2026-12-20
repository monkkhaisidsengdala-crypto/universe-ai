import { validateUnifiedPatch } from "./developer-patch-core.js";
(() => {
  "use strict";
  const input = document.getElementById("patchInput");
  const validate = document.getElementById("validatePatch");
  const clear = document.getElementById("clearPatch");
  const output = document.getElementById("patchValidationOutput");
  const status = document.getElementById("patchValidationStatus");
  if (!input || !validate || !clear || !output || !status) return;
  validate.addEventListener("click", () => {
    const result = validateUnifiedPatch(input.value);
    const lines = [
      result.valid ? "PATCH STRUCTURE: PASS" : "PATCH STRUCTURE: BLOCKED",
      "Mode: " + result.mode,
      "Files: " + result.fileCount + " / 8",
      "Size: " + result.patchLength + " / 24,000 characters",
      "",
      "Files:",
      ...(result.files.length ? result.files.map(path => " • " + path) : [" • none"]),
      "",
      "Errors:",
      ...(result.errors.length ? result.errors.map(item => " • " + item) : [" • none"]),
      "",
      "Warnings:",
      ...(result.warnings.length ? result.warnings.map(item => " • " + item) : [" • none"]),
      "",
      "ข้อสรุป: " + (result.valid
        ? "รูปแบบผ่านการตรวจเบื้องต้นเท่านั้น ต้องตรวจเนื้อหาและรัน CI ก่อนพิจารณาใช้"
        : "ห้ามนำ Patch นี้ไปใช้จนกว่าจะแก้ข้อผิดพลาดและตรวจใหม่"),
      "ไม่มีการ apply, commit, deploy หรือส่ง Patch ออกจากเบราว์เซอร์"
    ];
    output.textContent = lines.join("\n");
    status.textContent = result.valid ? "ผ่านโครงสร้างเบื้องต้น" : "พบข้อผิดพลาด";
    status.className = "status " + (result.valid ? "ok" : "bad");
  });
  clear.addEventListener("click", () => {
    input.value = "";
    output.textContent = "ล้าง Patch แล้ว · ยังไม่มีการเปลี่ยนแปลง repository";
    status.textContent = "รอตรวจ Patch";
    status.className = "status todo";
  });
})();
