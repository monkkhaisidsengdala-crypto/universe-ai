import { buildSecurityPosture } from "./security-posture-core.js";
(() => {
  const button = document.getElementById("securityPostureRefresh");
  const output = document.getElementById("securityPostureOutput");
  const summary = document.getElementById("securityPostureSummary");
  if (!button || !output || !summary) return;
  const API = "https://api.github.com/repos/monkkhaisidsengdala-crypto/universe-ai";
  const RAW = "https://raw.githubusercontent.com/monkkhaisidsengdala-crypto/universe-ai/main/package-lock.json";
  const el = (tag, cls, value) => { const node = document.createElement(tag); if (cls) node.className = cls; node.textContent = value; return node; };
  async function get(url) {
    const response = await fetch(url, { cache: "no-store", headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error("GitHub API/Raw ตอบ HTTP " + response.status);
    return response.json();
  }
  async function load() {
    button.disabled = true;
    output.textContent = "กำลังตรวจ workflow และ lockfile จาก main…";
    summary.replaceChildren();
    try {
      const [auditPayload, lockResponse] = await Promise.all([
        get(API + "/actions/workflows/dependency-audit.yml/runs?branch=main&per_page=1"),
        fetch(RAW, { cache: "no-store" })
      ]);
      if (!lockResponse.ok && lockResponse.status !== 404) throw new Error("อ่าน lockfile ไม่สำเร็จ HTTP " + lockResponse.status);
      const runs = Array.isArray(auditPayload.workflow_runs) ? auditPayload.workflow_runs : [];
      const posture = buildSecurityPosture({ auditRun: runs[0] || null, lockfilePresent: lockResponse.ok, checkedAt: new Date().toLocaleString() });
      for (const item of posture.items) {
        const card = document.createElement("div");
        card.className = "task";
        const row = document.createElement("div");
        row.className = "rowline";
        row.append(el("b", "", item.label), el("span", "status " + (item.state === "success" ? "ok" : item.state === "failure" ? "bad" : "wait"), item.state === "success" ? "ผ่าน" : item.state === "failure" ? "ตรวจพบปัญหา" : item.state === "pending" ? "กำลังทำงาน" : item.state === "manual" ? "ต้องทบทวน" : item.state === "blocked" ? "รอข้อมูล" : "ยังไม่ยืนยัน"));
        card.append(row, el("p", "muted small", item.detail));
        if (item.url) { const link = el("a", "", "เปิดผล Dependency Audit"); link.href = item.url; link.target = "_blank"; link.rel = "noopener noreferrer"; card.append(link); }
        summary.append(card);
      }
      output.textContent = "Security posture: " + posture.verdict + "\nตรวจล่าสุด: " + posture.checkedAt + "\n\nข้อจำกัด: Dashboard นี้รวมสถานะ workflow และ lockfile เท่านั้น ไม่ใช่การรับรองว่า repository ปลอดภัย และไม่แทนที่การตรวจ patch, dependency และ license โดยผู้เชี่ยวชาญ";
    } catch (error) {
      output.textContent = "โหลด Security Posture ไม่สำเร็จ: " + (error?.message || "unknown error") + "\nลองใหม่ภายหลัง หรือเปิด GitHub Actions เพื่อตรวจสถานะโดยตรง";
      summary.replaceChildren(el("p", "muted small", "ข้อมูลยังไม่ครบ จึงไม่สรุปว่าปลอดภัย"));
    } finally { button.disabled = false; }
  }
  button.addEventListener("click", load);
  load();
})();
