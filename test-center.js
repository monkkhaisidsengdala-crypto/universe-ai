import { summarizeWorkflowRun, workflowLabel } from "./test-center-core.js";
import { analyzeFailedWorkflowJobs } from "./test-center-failure-core.js";
(() => {
  "use strict";
  const refresh = document.getElementById("testCenterRefresh");
  const state = document.getElementById("testCenterState");
  const summary = document.getElementById("testCenterSummary");
  const jobs = document.getElementById("testCenterJobs");
  const history = document.getElementById("testCenterHistory");
  const evidence = document.getElementById("testCenterEvidence");
  const failureAnalysis = document.getElementById("testCenterFailureAnalysis");
  const updated = document.getElementById("testCenterUpdated");
  const overviewState = document.getElementById("overviewCiState");
  const overviewLink = document.getElementById("overviewCiLink");
  if (!refresh || !state || !summary || !jobs || !updated) return;
  const endpoint = "https://api.github.com/repos/monkkhaisidsengdala-crypto/universe-ai/actions/runs?branch=main&per_page=10";
  const setState = (label, kind) => {
    state.textContent = label;
    state.className = "status " + kind;
    if (overviewState) overviewState.textContent = label;
  };
  const el = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = value;
    return node;
  };
  async function request(url) {
    const response = await fetch(url, {
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      cache: "no-store"
    });
    if (!response.ok) {
      if (response.status === 403 || response.status === 429) throw new Error("GitHub API จำกัดคำขอชั่วคราว กรุณารอสักครู่แล้วลองใหม่");
      throw new Error("GitHub API ตอบกลับ HTTP " + response.status);
    }
    return response.json();
  }
  async function load() {
    refresh.disabled = true;
    setState("กำลังโหลดผล CI", "wait");
    summary.replaceChildren(el("p", "muted small", "กำลังอ่าน GitHub Actions ของ main…"));
    jobs.replaceChildren();
    try {
      const payload = await request(endpoint);
      const runs = Array.isArray(payload.workflow_runs) ? payload.workflow_runs : [];
      if (history) {
        history.replaceChildren();
        for (const run of runs.slice(0, 10)) {
          const item = summarizeWorkflowRun(run);
          const row = document.createElement("div");
          row.className = "rowline";
          const detail = document.createElement("div");
          detail.append(
            el("b", "", item.name + " · #" + (item.id ?? "—")),
            el("div", "muted small", (item.branch || "—") + " · " + (item.sha || "—") + " · " + (item.updatedAt ? new Date(item.updatedAt).toLocaleString() : "เวลาไม่ระบุ"))
          );
          const label = workflowLabel(item);
          const stateClass = item.status !== "completed" ? "wait" : item.conclusion === "success" ? "ok" : item.conclusion === "failure" ? "bad" : "todo";
          const stateNode = el("span", "status " + stateClass, label);
          if (item.url) {
            const link = document.createElement("a");
            link.href = item.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "เปิด";
            detail.append(link);
          }
          row.append(detail, stateNode);
          history.append(row);
        }
        if (!runs.length) history.append(el("p", "muted small", "ยังไม่มีประวัติ Workflow บน main"));
      }
      const latest = runs[0];
      if (!latest) {
        setState("ไม่พบ Workflow", "todo");
        summary.replaceChildren(el("p", "muted small", "ยังไม่พบ GitHub Actions run บน main"));
        updated.textContent = "ตรวจสอบล่าสุด: " + new Date().toLocaleString();
        return;
      }
      let jobList = [];
      try {
        const jobPayload = await request("https://api.github.com/repos/monkkhaisidsengdala-crypto/universe-ai/actions/runs/" + encodeURIComponent(String(latest.id)) + "/jobs?per_page=30");
        jobList = Array.isArray(jobPayload.jobs) ? jobPayload.jobs : [];
      } catch (jobError) {
        jobs.append(el("p", "muted small", "อ่านรายละเอียด Job ไม่สำเร็จ: " + jobError.message));
      }
      const data = summarizeWorkflowRun(latest, jobList);
      if (evidence) {
        evidence.replaceChildren();
        try {
          const artifactPayload = await request("https://api.github.com/repos/monkkhaisidsengdala-crypto/universe-ai/actions/runs/" + encodeURIComponent(String(latest.id)) + "/artifacts?per_page=50");
          const artifacts = Array.isArray(artifactPayload.artifacts) ? artifactPayload.artifacts : [];
          const expectedName = "universe-ai-ci-evidence-" + latest.id + "-" + (latest.run_attempt || 1);
          const matches = artifacts.filter(item => !item.expired && item.name === expectedName);
          if (!matches.length) evidence.append(el("p", "muted small", "ไม่พบ Artifact ที่ตรงกับ Run ID และ Attempt นี้"));
          for (const artifact of matches) {
            const row = document.createElement("div");
            row.className = "task";
            row.append(el("b", "", artifact.name));
            row.append(el("div", "muted small", "Artifact ID " + artifact.id + " · " + Math.max(1, Math.round((artifact.size_in_bytes || 0) / 1024)) + " KB · SHA-256 " + String(artifact.digest || "ไม่ระบุ").replace(/^sha256:/, "").slice(0, 16) + "…"));
            row.append(el("div", "muted small", "สร้าง " + (artifact.created_at ? new Date(artifact.created_at).toLocaleString() : "ไม่ระบุ") + " · หมดอายุ " + (artifact.expires_at ? new Date(artifact.expires_at).toLocaleString() : "ไม่ระบุ")));
            const link = document.createElement("a");
            link.href = latest.html_url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "เปิด Run เพื่อดาวน์โหลด Artifact ↗";
            row.append(link);
            evidence.append(row);
          }
        } catch (artifactError) {
          evidence.append(el("p", "muted small", "ตรวจ Artifact ไม่สำเร็จ: " + artifactError.message));
        }
      }
      if (failureAnalysis) {
        failureAnalysis.replaceChildren();
        const analysis = analyzeFailedWorkflowJobs(jobList);
        if (!analysis.failedJobs.length) {
          const note = data.status !== "completed" ? "Run ยังไม่เสร็จ จึงยังสรุปขั้นตอนล้มเหลวไม่ได้" : data.conclusion === "success" ? "ไม่พบ Job ที่ล้มเหลวใน Run นี้" : "ไม่พบรายละเอียด Job ที่ล้มเหลวเพียงพอสำหรับวิเคราะห์";
          failureAnalysis.append(el("p", "muted small", note));
        } else {
          for (const failed of analysis.failedJobs) {
            const row = document.createElement("div");
            row.className = "task";
            row.append(el("b", "", failed.name + " · Job ล้มเหลว"));
            if (failed.failedSteps.length) {
              for (const step of failed.failedSteps) {
                row.append(el("div", "muted small", "Step " + (step.number ?? "—") + ": " + step.name + " · หมวดตรวจสอบ: " + step.category));
                row.append(el("div", "muted small", step.guidance));
              }
            } else {
              row.append(el("div", "muted small", "GitHub รายงานว่า Job ล้มเหลว แต่ไม่มีรายละเอียด Step ที่ล้มเหลว"));
            }
            const link = document.createElement("a");
            link.href = failed.url || latest.html_url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "เปิด Job Logs เพื่อตรวจสาเหตุ ↗";
            row.append(link);
            failureAnalysis.append(row);
          }
          for (const limitation of analysis.limitations) failureAnalysis.append(el("p", "muted small", limitation));
        }
      }

      if (data.name.toLowerCase().includes("universe ai tests") && data.branch === "main" && data.status === "completed") {
        window.dispatchEvent(new CustomEvent("universe:ci-result", {
          detail: {
            success: data.conclusion === "success",
            summary: "GitHub Actions " + (data.conclusion || "unknown") + " · main · " + (data.sha || "commit ไม่ระบุ"),
            reference: data.url
          }
        }));
      }
      const kind = data.status !== "completed" ? "wait" : data.conclusion === "success" ? "ok" : data.conclusion === "failure" ? "bad" : "todo";
      setState(workflowLabel(data), kind);
      if (overviewLink && data.url) overviewLink.href = data.url;
      const top = document.createElement("div");
      top.className = "grid";
      const values = [
        ["Workflow", data.name],
        ["Branch", data.branch || "—"],
        ["Commit", data.sha || "—"],
        ["Run", data.id == null ? "—" : "#" + data.id]
      ];
      for (const [label, value] of values) {
        const cell = document.createElement("div");
        cell.append(el("div", "muted small", label), el("b", "", value));
        top.append(cell);
      }
      summary.replaceChildren(top);
      if (data.url) {
        const link = document.createElement("a");
        link.href = data.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "เปิด GitHub Actions run";
        summary.append(link);
      }
      if (!data.jobs.length) {
        jobs.append(el("p", "muted small", "ไม่มีรายละเอียด Job ที่อ่านได้ในขณะนี้"));
      } else {
        for (const job of data.jobs) {
          const row = document.createElement("div");
          row.className = "rowline";
          const name = el("b", "", job.name);
          const label = job.status !== "completed" ? "กำลังทำงาน" : job.conclusion === "success" ? "ผ่าน" : job.conclusion === "failure" ? "ไม่ผ่าน" : job.conclusion || "ไม่ทราบผล";
          row.append(name, el("span", "status " + (job.conclusion === "success" ? "ok" : job.conclusion === "failure" ? "bad" : "wait"), label));
          jobs.append(row);
        }
      }
      updated.textContent = "ข้อมูลจาก GitHub Actions · ตรวจสอบเมื่อ " + new Date().toLocaleString();
    } catch (error) {
      setState("อ่านสถานะไม่สำเร็จ", "bad");
      summary.replaceChildren(el("p", "muted small", error.message || "เกิดข้อผิดพลาดในการเชื่อมต่อ"));
      updated.textContent = "ข้อมูลไม่พร้อม · ลองกดรีเฟรชอีกครั้ง";
    } finally {
      refresh.disabled = false;
    }
  }
  refresh.addEventListener("click", load);
  load();
})();
