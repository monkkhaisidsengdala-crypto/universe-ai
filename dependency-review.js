import { reviewDependencyManifest } from "./dependency-review-core.js";

const REPO = "https://raw.githubusercontent.com/monkkhaisidsengdala-crypto/universe-ai/main/";
const button = document.getElementById("dependencyReviewRun");
const output = document.getElementById("dependencyReviewOutput");

async function readOptional(path) {
  const response = await fetch(REPO + path, { cache: "no-store" });
  return response.ok ? path : null;
}

function render(result) {
  const lines = [
    "DEPENDENCY & SUPPLY CHAIN REVIEW",
    "ผล: " + result.verdict,
    "Dependencies: " + result.dependencyCount,
    "Lockfiles: " + (result.lockfiles.length ? result.lockfiles.join(", ") : "ไม่พบ"),
    "Counts: " + Object.entries(result.counts || {}).map(([key, value]) => key + "=" + value).join(" · "),
    "",
    ...result.findings.map(item => "[" + item.severity.toUpperCase() + "] " + item.title + "\n" + item.detail),
    "",
    result.summary,
    "ข้อจำกัด: ไม่ได้รัน npm install, ไม่ได้ตรวจ package registry/CVE แบบสด และไม่ใช่การรับรองความปลอดภัย"
  ];
  output.textContent = lines.join("\n");
}

button?.addEventListener("click", async () => {
  button.disabled = true;
  button.textContent = "กำลังตรวจ repository…";
  output.textContent = "กำลังอ่าน package.json และตรวจหา lockfiles แบบ read-only";
  try {
    const response = await fetch(REPO + "package.json", { cache: "no-store" });
    if (!response.ok) throw new Error("อ่าน package.json ไม่สำเร็จ HTTP " + response.status);
    const manifest = await response.text();
    const found = (await Promise.all(["package-lock.json", "pnpm-lock.yaml", "yarn.lock"].map(readOptional))).filter(Boolean);
    render(reviewDependencyManifest(manifest, { lockfiles: found }));
  } catch (error) {
    output.textContent = "ตรวจไม่สำเร็จ: " + (error?.message || "unknown error");
  } finally {
    button.disabled = false;
    button.textContent = "ตรวจ Dependencies จาก main";
  }
});
