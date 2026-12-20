import { reviewDependencyLicenses } from "./dependency-license-core.js";

const REPO = "https://raw.githubusercontent.com/monkkhaisidsengdala-crypto/universe-ai/main/";
const button = document.getElementById("dependencyLicenseRun");
const output = document.getElementById("dependencyLicenseOutput");

button?.addEventListener("click", async () => {
  button.disabled = true;
  button.textContent = "กำลังตรวจ license metadata…";
  output.textContent = "กำลังอ่าน package-lock.json จาก main branch";
  try {
    const response = await fetch(REPO + "package-lock.json", { cache: "no-store" });
    if (!response.ok) throw new Error("ยังไม่พบ package-lock.json ที่ commit ใน main (HTTP " + response.status + ")");
    const result = reviewDependencyLicenses(await response.text());
    const lines = [
      "DEPENDENCY LICENSE REVIEW",
      "ผล: " + result.verdict,
      "Packages: " + result.packageCount,
      "Permissive: " + (result.counts?.permissive || 0),
      "Copyleft — ต้องทบทวน: " + (result.counts?.copyleft_review || 0),
      "Unknown: " + (result.counts?.unknown || 0),
      "Missing: " + (result.counts?.missing || 0),
      "",
      ...result.findings.map(item => "[" + item.category.toUpperCase() + "] " + item.name + " · " + item.license),
      result.truncated ? "รายการแสดงผลถูกจำกัดเพื่อความปลอดภัยของ UI" : "",
      "",
      result.summary,
      "ตรวจด้วย metadata เท่านั้น · ตรวจเงื่อนไข license ต้นฉบับและข้อกำหนดการแจกจ่ายด้วยตนเอง"
    ];
    output.textContent = lines.join("\n");
  } catch (error) {
    output.textContent = "ตรวจไม่สำเร็จ: " + (error?.message || "unknown error");
  } finally {
    button.disabled = false;
    button.textContent = "ตรวจ License จาก lockfile";
  }
});
