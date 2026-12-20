import { validateUnifiedPatch } from "./developer-patch-core.js";
(() => {
  "use strict";
  const input = document.getElementById("patchInput");
  const validate = document.getElementById("validatePatch");
  const importAiPatch = document.getElementById("importAiPatch");
  const aiOutput = document.getElementById("developerAgentOutput");
  const clear = document.getElementById("clearPatch");
  const output = document.getElementById("patchValidationOutput");
  const status = document.getElementById("patchValidationStatus");
  if (!input || !validate || !clear || !output || !status) return;
  importAiPatch?.addEventListener("click", () => {
    const answer = aiOutput?.textContent || "";
    let candidate = "";
    let searchFrom = 0;
    while (searchFrom < answer.length) {
      const fenceStart = answer.indexOf("```", searchFrom);
      if (fenceStart < 0) break;
      const contentStart = answer.indexOf("\n", fenceStart);
      const fenceEnd = contentStart >= 0 ? answer.indexOf("```", contentStart + 1) : -1;
      if (contentStart < 0 || fenceEnd < 0) break;
      const block = answer.slice(contentStart + 1, fenceEnd).trim();
      if (block.startsWith("diff --git ")) { candidate = block; break; }
      searchFrom = fenceEnd + 3;
    }
    if (!candidate) {
      const diffStart = answer.indexOf("diff --git ");
      if (diffStart >= 0) candidate = answer.slice(diffStart);
    }
    if (!candidate || !candidate.includes("diff --git ")) {
      output.textContent = "ไม่พบ unified diff ในผล AI · ให้สั่ง AI ระบุ Patch ใน code fence ```diff";
      status.textContent = "ไม่พบ Patch";
      status.className = "status wait";
      return;
    }
    input.value = candidate.trim();
    output.textContent = "นำ Patch จากผล AI มาใส่แล้ว · ยังไม่ได้ตรวจสอบ · กรุณากดตรวจสอบ Patch";
    status.textContent = "รอตรวจ Patch จาก AI";
    status.className = "status wait";
  });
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
    window.dispatchEvent(new CustomEvent("universe:patch-validated", {
      detail: {
        success: result.valid === true,
        summary: result.valid
          ? "Patch Validator ผ่านโครงสร้าง · " + result.fileCount + " ไฟล์"
          : "Patch Validator ไม่ผ่าน · " + result.errors.slice(0, 3).join("; ")
      }
    }));
  });
  clear.addEventListener("click", () => {
    input.value = "";
    output.textContent = "ล้าง Patch แล้ว · ยังไม่มีการเปลี่ยนแปลง repository";
    status.textContent = "รอตรวจ Patch";
    status.className = "status todo";
  });
})();
