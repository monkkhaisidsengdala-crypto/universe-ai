import { reviewUnifiedPatch } from "./code-review-core.js";
import { validateUnifiedPatch } from "./developer-patch-core.js";
(() => {
  "use strict";
  const button = document.getElementById("runCodeReview");
  const input = document.getElementById("patchInput");
  const status = document.getElementById("codeReviewStatus");
  const summary = document.getElementById("codeReviewSummary");
  const output = document.getElementById("codeReviewOutput");
  if (!button || !input || !status || !summary || !output) return;
  const node = (tag, className, value) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = value;
    return element;
  };
  button.addEventListener("click", () => {
    const patchCheck = validateUnifiedPatch(input.value);
    if (!patchCheck.valid) {
      summary.replaceChildren();
      status.textContent = "Patch ไม่ผ่านการตรวจโครงสร้าง";
      status.className = "status bad";
      output.textContent = "กรุณาแก้ Patch Validator errors ก่อน Code Review:\\n" + patchCheck.errors.join("\\n");
      return;
    }
    const result = reviewUnifiedPatch(input.value);
    summary.replaceChildren();
    output.replaceChildren();
    if (result.errors.length) {
      status.textContent = "ข้อมูล Patch ไม่ถูกต้อง";
      status.className = "status bad";
      output.textContent = result.errors.join("\n");
      return;
    }
    const items = [
      ["ไฟล์", String(result.files.length)],
      ["บรรทัดเพิ่ม", String(result.addedLines)],
      ["ความเสี่ยงสูง", String(result.counts.high)],
      ["ปานกลาง", String(result.counts.medium)],
      ["ต่ำ", String(result.counts.low)]
    ];
    for (const [label, value] of items) {
      const cell = document.createElement("div");
      cell.append(node("div", "muted small", label), node("b", "", value));
      summary.append(cell);
    }
    if (result.verdict === "block") {
      status.textContent = "พบความเสี่ยงสูง · ต้องแก้ไข";
      status.className = "status bad";
    } else if (result.verdict === "review") {
      status.textContent = "ต้องให้ผู้พัฒนาตรวจ";
      status.className = "status wait";
    } else {
      status.textContent = "ไม่พบรูปแบบเสี่ยงสูงจากกฎชุดนี้";
      status.className = "status ok";
    }
    const lines = [
      "CODE REVIEW: " + result.verdict.toUpperCase(),
      "Mode: " + result.mode,
      "Files: " + (result.files.join(", ") || "none"),
      "",
      "Findings:"
    ];
    if (!result.findings.length) lines.push(" • ไม่พบรายการจากกฎ heuristic ที่เปิดใช้งาน");
    for (const finding of result.findings) {
      lines.push(
        " • [" + finding.severity.toUpperCase() + "] " + finding.title,
        "   File: " + finding.file + " · patch line: " + finding.lineInPatch,
        "   Evidence: " + finding.evidence,
        "   Recommendation: " + finding.advice
      );
    }
    lines.push("", "หมายเหตุ: ผลนี้เป็นการคัดกรองเบื้องต้น ไม่แทนการ review โดยผู้พัฒนา, dependency audit, tests หรือ CI");
    output.textContent = lines.join("\n");
    window.dispatchEvent(new CustomEvent("universe:code-reviewed", {
      detail: {
        success: result.validInput === true && result.verdict !== "block",
        summary: "Static Code Review " + result.verdict + " · high " + result.counts.high + ", medium " + result.counts.medium + ", low " + result.counts.low
      }
    }));
  });
})();
