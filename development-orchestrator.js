import { createDevelopmentWorkflow, completeDevelopmentStage, summarizeDevelopmentWorkflow, applyAutomatedWorkflowEvidence, prioritizeDevelopmentTasks, analyzeWorkflowBlockers, recordWorkflowGateFailure, summarizeGateHistory } from "./development-orchestrator-core.js";

(() => {
  "use strict";
  const KEY = "universe-ai-development-workflow-v1";
  const goal = document.getElementById("orchestratorGoal");
  const evidence = document.getElementById("orchestratorEvidence");
  const status = document.getElementById("orchestratorStatus");
  const progress = document.getElementById("orchestratorProgress");
  const stagesNode = document.getElementById("orchestratorStages");
  const createButton = document.getElementById("orchestratorCreate");
  const completeButton = document.getElementById("orchestratorComplete");
  const addTasksButton = document.getElementById("orchestratorAddTasks");
  const summaryNode = document.getElementById("orchestratorSummary");
  const priorityNode = document.getElementById("orchestratorPriorities");\n  const historyNode = document.getElementById("orchestratorHistory");
  if (!goal || !evidence || !status || !progress || !stagesNode || !createButton || !completeButton || !addTasksButton || !summaryNode || !priorityNode || !historyNode) return;
  let workflow = load();
  let selectedStage = null;
  function load() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || "null");
      return value && Array.isArray(value.stages) && value.stages.length === 8 ? value : null;
    } catch { return null; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(workflow)); return true; }
    catch { setStatus("บันทึก Workflow ไม่สำเร็จ · พื้นที่ Local Storage อาจเต็ม", "bad"); return false; }
  }
  function setStatus(message, kind = "idle") {
    status.textContent = message;
    status.className = "status " + (kind === "bad" ? "bad" : kind === "ok" ? "ok" : kind === "wait" ? "wait" : "todo");
  }
  function button(label, action, disabled = false) {
    const node = document.createElement("button");
    node.type = "button"; node.className = "btn"; node.textContent = label; node.disabled = disabled;
    node.addEventListener("click", action); return node;
  }
  function render() {
    stagesNode.replaceChildren();
    if (!workflow) {
      summaryNode.textContent = "ยังไม่มี Workflow · เริ่มจากเป้าหมายหรือแผนที่สร้างใน AI Command Center";
      progress.textContent = "0%";
      completeButton.disabled = true; addTasksButton.disabled = true;
      return;
    }
    const summary = summarizeDevelopmentWorkflow(workflow);
    const health = analyzeWorkflowBlockers(workflow);
    summaryNode.textContent = summary.completed + "/" + summary.total + " ขั้นตอน · ขั้นถัดไป: " + summary.nextTitle + (health.blockers.length ? " · มี " + health.blockers.length + " จุดติดขัด" : " · ไม่พบ blocker ที่บันทึกไว้");
    priorityNode.replaceChildren();
    const prioritized = prioritizeDevelopmentTasks(workflow.planSteps);
    prioritized.forEach((task, index) => {
      const line = document.createElement("p"); line.className = "small muted";
      line.textContent = (index + 1) + ". [" + task.priority.toUpperCase() + "] " + task.title + " · " + task.reason;
      priorityNode.append(line);
    });
    const gateHistory = summarizeGateHistory(workflow);\n    historyNode.replaceChildren();\n    const historySummary = document.createElement("p"); historySummary.className = "small muted";\n    historySummary.textContent = "ตรวจผ่าน " + gateHistory.verified + " · แก้ปัญหาแล้ว " + gateHistory.resolved + " · ยังเปิดอยู่ " + gateHistory.open;\n    historyNode.append(historySummary);\n    gateHistory.recurringPatterns.forEach(pattern => { const line = document.createElement("p"); line.className = "small"; line.textContent = "พบรูปแบบซ้ำ: " + pattern; historyNode.append(line); });\n    gateHistory.recent.forEach(item => { const line = document.createElement("p"); line.className = "small muted"; line.textContent = item.status + " · " + item.stage + " · " + item.summary + (item.resolution ? " → " + item.resolution : ""); historyNode.append(line); });\n    health.blockers.forEach(blocker => {
      const line = document.createElement("p"); line.className = "small";
      line.textContent = "ติดขัด: " + blocker.summary + " · " + blocker.recommendation;
      priorityNode.append(line);
    });
    progress.textContent = summary.progressPercent + "%";
    completeButton.disabled = !summary.nextStage;
    addTasksButton.disabled = !workflow.planSteps.length;
    workflow.stages.forEach(stage => {
      const item = document.createElement("div"); item.className = "orchestrator-stage";
      const select = button((stage.status === "done" ? "✓ " : stage.status === "ready" ? "○ " : "· ") + stage.title + " · " + stage.status, () => {
        selectedStage = stage.id; evidence.placeholder = "หลักฐานสำหรับ " + stage.title; render();
      }, stage.status !== "ready");
      if (selectedStage === stage.id) select.classList.add("primary");
      item.append(select);
      if (stage.evidence) {
        const proof = document.createElement("p"); proof.className = "muted small"; proof.textContent = "หลักฐาน: " + stage.evidence; item.append(proof);
      }
      stagesNode.append(item);
    });
    if (!selectedStage || !workflow.stages.some(stage => stage.id === selectedStage && stage.status === "ready")) {
      selectedStage = summary.nextStage;
    }
    completeButton.disabled = !selectedStage || !summary.nextStage;
  }
  createButton.addEventListener("click", () => {
    const result = createDevelopmentWorkflow({ goal: goal.value });
    if (!result.valid) { setStatus(result.reason, "bad"); return; }
    workflow = result.workflow; selectedStage = "planning";
    if (!save()) return;
    setStatus("สร้าง Workflow แล้ว · ทุกขั้นตอนต้องมีหลักฐาน", "ok"); render();
  });
  completeButton.addEventListener("click", () => {
    if (!workflow || !selectedStage) return;
    const result = completeDevelopmentStage(workflow, selectedStage, evidence.value);
    if (!result.valid) { setStatus(result.reason, "bad"); return; }
    workflow = result.workflow; evidence.value = ""; selectedStage = null;
    if (!save()) return;
    setStatus("บันทึกหลักฐานและเลื่อนไปขั้นตอนถัดไปแล้ว", "ok"); render();
  });
  addTasksButton.addEventListener("click", () => {
    if (!workflow || !workflow.planSteps.length) return;
    window.dispatchEvent(new CustomEvent("universe:plan-ready", {
      detail: { message: workflow.goal, steps: prioritizeDevelopmentTasks(workflow.planSteps).map(item => item.title) }
    }));
    setStatus("ส่งแผนไป Task Manager แล้ว · ตรวจรายการก่อนเพิ่มงาน", "wait");
  });
  function handleAutomatedEvidence(type, event) {
    if (!workflow) return;
    const detail = event.detail || {};
    const result = applyAutomatedWorkflowEvidence(workflow, {
      type,
      success: detail.success === true,
      summary: detail.summary || "",
      reference: detail.reference || ""
    });
    if (!result.valid) {
      if (detail.success === false) setStatus(result.reason, "bad");
      return;
    }
    workflow = result.workflow;
    selectedStage = null;
    save(); render();
    setStatus("ได้รับหลักฐานอัตโนมัติจาก " + type + " และอัปเดต Workflow แล้ว", "ok");
  }
  window.addEventListener("universe:patch-validated", event => handleAutomatedEvidence("patch-validation", event));
  window.addEventListener("universe:code-reviewed", event => handleAutomatedEvidence("code-review", event));
  window.addEventListener("universe:ci-result", event => handleAutomatedEvidence("regression-tests", event));
  window.addEventListener("universe:plan-ready", event => {
    const detail = event.detail || {};
    const steps = Array.isArray(detail.steps) ? prioritizeDevelopmentTasks(detail.steps).map(item => item.title).slice(0, 12) : [];
    if (!steps.length) return;
    if (!workflow) {
      const result = createDevelopmentWorkflow({ goal: detail.message || "งานจาก AI Command Center", planSteps: steps });
      if (!result.valid) return;
      workflow = result.workflow;
    } else {
      workflow = { ...workflow, planSteps: steps, updatedAt: new Date().toISOString() };
    }
    goal.value = workflow.goal;
    selectedStage = "planning";
    save(); render();
    setStatus("รับแผนจาก AI Command Center แล้ว · กดสร้างหรือทบทวน Workflow", "wait");
  });
  render();
})();
