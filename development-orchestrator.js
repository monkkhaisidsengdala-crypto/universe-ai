import { createDevelopmentWorkflow, completeDevelopmentStage, summarizeDevelopmentWorkflow, applyAutomatedWorkflowEvidence, prioritizeDevelopmentTasks, analyzeWorkflowBlockers, recordWorkflowGateFailure, summarizeGateHistory, recordAdaptivePlanAnalysis, summarizeAdaptivePlanHistory, reviewAdaptivePlanAnalysis, prioritizeDevelopmentTasksWithAdaptiveHistory, buildDevelopmentDecisionReport, recordAdaptiveRecoveryAssessment, reviewAdaptiveRecoveryAssessment } from "./development-orchestrator-core.js";
import { createDevelopmentMemory, proposeDevelopmentLesson, reviewDevelopmentLesson, searchApprovedDevelopmentLessons, summarizeDevelopmentMemory } from "./development-memory-core.js";
import { summarizeTaskProgress, formatTaskProgressSummary, TASK_PROGRESS_STORAGE_KEY } from "./task-orchestrator-bridge-core.js";

(() => {
  "use strict";
  const KEY = "universe-ai-development-workflow-v1";
  const MEMORY_KEY = "universe-ai-development-memory-v1";
  const goal = document.getElementById("orchestratorGoal");
  const evidence = document.getElementById("orchestratorEvidence");
  const status = document.getElementById("orchestratorStatus");
  const progress = document.getElementById("orchestratorProgress");
  const stagesNode = document.getElementById("orchestratorStages");
  const createButton = document.getElementById("orchestratorCreate");
  const completeButton = document.getElementById("orchestratorComplete");
  const addTasksButton = document.getElementById("orchestratorAddTasks");
  const summaryNode = document.getElementById("orchestratorSummary");
  const priorityNode = document.getElementById("orchestratorPriorities");
  const historyNode = document.getElementById("orchestratorHistory");
  const memoryTitle = document.getElementById("developmentMemoryTitle");
  const memoryLesson = document.getElementById("developmentMemoryLesson");
  const memoryStage = document.getElementById("developmentMemoryStage");
  const memoryPropose = document.getElementById("developmentMemoryPropose");
  const memoryPending = document.getElementById("developmentMemoryPending");
  const memorySuggestions = document.getElementById("developmentMemorySuggestions");
  const memorySummary = document.getElementById("developmentMemorySummary");
  if (!goal || !evidence || !status || !progress || !stagesNode || !createButton || !completeButton || !addTasksButton || !summaryNode || !priorityNode || !historyNode) return;
  let workflow = load();
  let memory = loadMemory();
  let selectedStage = null;
  function load() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || "null");
      return value && Array.isArray(value.stages) && value.stages.length === 8 ? value : null;
    } catch { return null; }
  }
  function loadMemory() { try { return createDevelopmentMemory(JSON.parse(localStorage.getItem(MEMORY_KEY) || "null")); } catch { return createDevelopmentMemory(); } }
  function saveMemory() { try { localStorage.setItem(MEMORY_KEY, JSON.stringify(memory)); return true; } catch { setStatus("บันทึก Development Memory ไม่สำเร็จ · Local Storage อาจเต็ม", "bad"); return false; } }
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
  function readTaskProgress() {
    try { return summarizeTaskProgress(JSON.parse(localStorage.getItem(TASK_PROGRESS_STORAGE_KEY) || "[]")); }
    catch { return summarizeTaskProgress([]); }
  }
  function render() {
    stagesNode.replaceChildren();
    if (!workflow) {
      summaryNode.textContent = "ยังไม่มี Workflow · เริ่มจากเป้าหมายหรือแผนที่สร้างใน AI Command Center" + " · " + formatTaskProgressSummary(readTaskProgress());
      progress.textContent = "0%";
      completeButton.disabled = true; addTasksButton.disabled = true;
      return;
    }
    const summary = summarizeDevelopmentWorkflow(workflow);
    const health = analyzeWorkflowBlockers(workflow);
    summaryNode.textContent = summary.completed + "/" + summary.total + " ขั้นตอน · ขั้นถัดไป: " + summary.nextTitle + (health.blockers.length ? " · มี " + health.blockers.length + " จุดติดขัด" : " · ไม่พบ blocker ที่บันทึกไว้") + " · " + formatTaskProgressSummary(readTaskProgress());
    renderMemory();
    priorityNode.replaceChildren();
    const decisionReport = buildDevelopmentDecisionReport(workflow.planSteps, workflow, memory);
    const decisionSummary = document.createElement("p"); decisionSummary.className = "small muted";
    decisionSummary.textContent = "สมองตัดสินใจ: เร่งด่วน " + decisionReport.summary.prioritize + " · ตรวจสอบก่อน " + decisionReport.summary.verifyFirst + " · ทบทวนก่อนทำ " + decisionReport.summary.reviewBeforeAction + " · ปกติ " + decisionReport.summary.normal + " · ไม่มีการสั่งงานอัตโนมัติ";
    priorityNode.append(decisionSummary);
    decisionReport.items.forEach((task, index) => {
      const line = document.createElement("p"); line.className = "small muted";
      line.textContent = (index + 1) + ". [" + task.priority.toUpperCase() + "] " + task.title + " · คำแนะนำ: " + task.recommendation + " · " + task.decisionReasons.join(" | ") + " · สัญญาณ: " + task.signalStrength;
      priorityNode.append(line);
    });
    const gateHistory = summarizeGateHistory(workflow);
    historyNode.replaceChildren();
    const historySummary = document.createElement("p"); historySummary.className = "small muted";
    historySummary.textContent = "ตรวจผ่าน " + gateHistory.verified + " · แก้ปัญหาแล้ว " + gateHistory.resolved + " · ยังเปิดอยู่ " + gateHistory.open;
    historyNode.append(historySummary);
    gateHistory.recurringPatterns.forEach(pattern => { const line = document.createElement("p"); line.className = "small"; line.textContent = "พบรูปแบบซ้ำ: " + pattern; historyNode.append(line); });
    gateHistory.recent.forEach(item => { const line = document.createElement("p"); line.className = "small muted"; line.textContent = item.status + " · " + item.stage + " · " + item.summary + (item.resolution ? " → " + item.resolution : ""); historyNode.append(line); });
    const adaptiveHistory = summarizeAdaptivePlanHistory(workflow);
    const adaptiveSummary = document.createElement("p"); adaptiveSummary.className = "small muted";
    adaptiveSummary.textContent = "วิเคราะห์ความล้มเหลว " + adaptiveHistory.total + " ครั้ง · ชั่วคราว " + adaptiveHistory.categories.transient + " · dependency " + adaptiveHistory.categories.dependency + " · ตั้งค่า " + adaptiveHistory.categories.configuration + " · ไม่ทราบ " + adaptiveHistory.categories.unknown;
    historyNode.append(adaptiveSummary);
    const adaptiveEntries = (workflow.adaptivePlanHistory || []).slice(-20);
    adaptiveEntries.forEach((entry, index) => {
      const card = document.createElement("div"); card.className = "orchestrator-stage";
      const line = document.createElement("p"); line.className = "small muted";
      const reviewStatus = entry.reviewStatus || "pending";
      line.textContent = "Adaptive · " + String(entry.failedTaskTitle || "").slice(0, 160) + " · " + entry.failureCategory + " · " + (reviewStatus === "approved" ? "อนุมัติแล้ว" : reviewStatus === "rejected" ? "ปฏิเสธแล้ว" : "รอตรวจสอบ");
      card.append(line);
      const recovery = entry.recoveryAssessment;
      if (reviewStatus === "approved" && (!recovery || recovery.reviewStatus === "rejected")) {
        card.append(button("บันทึกผลหลังแก้ไข", () => {
          const outcome = window.prompt("ผลประเมิน: recovered / persistent / uncertain", "uncertain");
          if (outcome === null) return;
          const proof = window.prompt("หลักฐานผลตรวจ (อย่างน้อย 8 ตัวอักษร)", "");
          if (proof === null) return;
          const sha = window.prompt("Commit SHA 40 ตัว (ไม่บังคับ)", "") || "";
          const assessed = recordAdaptiveRecoveryAssessment(workflow, (workflow.adaptivePlanHistory || []).length - adaptiveEntries.length + index, { outcome: outcome.trim(), evidence: proof, commitSha: sha });
          if (!assessed.valid) { setStatus(assessed.reason, "bad"); return; }
          workflow = assessed.workflow; if (!save()) return; render();
          setStatus("บันทึกผลหลังแก้ไขแล้ว · รอผู้ตรวจอนุมัติ ยังไม่ถือเป็นบทเรียนที่ยืนยันแล้ว", "wait");
        }));
      }
      if (recovery) {
        const recoveryLine = document.createElement("p"); recoveryLine.className = "small muted";
        recoveryLine.textContent = "ผลหลังแก้ไข: " + recovery.outcome + " · " + recovery.reviewStatus + (recovery.commitSha ? " · commit " + recovery.commitSha.slice(0, 8) : "");
        card.append(recoveryLine);
        const proofLine = document.createElement("p"); proofLine.className = "small"; proofLine.textContent = "หลักฐานผู้ประเมิน: " + recovery.evidence;
        card.append(proofLine);
        if (recovery.reviewStatus === "pending") {
          card.append(button("อนุมัติผลประเมิน", () => {
            const reviewed = reviewAdaptiveRecoveryAssessment(workflow, (workflow.adaptivePlanHistory || []).length - adaptiveEntries.length + index, "approve");
            if (!reviewed.valid) { setStatus(reviewed.reason, "bad"); return; }
            workflow = reviewed.workflow; if (!save()) return; render();
            setStatus("อนุมัติผลประเมินแล้ว · เป็นการทบทวนโดยมนุษย์ ไม่ใช่การตรวจ CI อัตโนมัติ", "ok");
          }));
          card.append(button("ปฏิเสธผลประเมิน", () => {
            const reviewed = reviewAdaptiveRecoveryAssessment(workflow, (workflow.adaptivePlanHistory || []).length - adaptiveEntries.length + index, "reject");
            if (!reviewed.valid) { setStatus(reviewed.reason, "bad"); return; }
            workflow = reviewed.workflow; if (!save()) return; render();
            setStatus("ปฏิเสธผลประเมินแล้ว · จะไม่ใช้เป็นบทเรียนที่อนุมัติ", "wait");
          }));
        }
      }
      if (reviewStatus === "pending") {
        card.append(button("อนุมัติให้ใช้เป็นสัญญาณจัดลำดับ", () => {
          const reviewed = reviewAdaptivePlanAnalysis(workflow, (workflow.adaptivePlanHistory || []).length - adaptiveEntries.length + index, "approve");
          if (!reviewed.valid) { setStatus(reviewed.reason, "bad"); return; }
          workflow = reviewed.workflow; if (!save()) return; render();
          setStatus("อนุมัติประวัติแล้ว · จะมีผลเฉพาะการจัดลำดับงานที่ตรงชื่อกัน", "ok");
        }));
        card.append(button("ปฏิเสธการนำไปใช้", () => {
          const reviewed = reviewAdaptivePlanAnalysis(workflow, (workflow.adaptivePlanHistory || []).length - adaptiveEntries.length + index, "reject");
          if (!reviewed.valid) { setStatus(reviewed.reason, "bad"); return; }
          workflow = reviewed.workflow; if (!save()) return; render();
          setStatus("ปฏิเสธประวัติแล้ว · จะไม่ใช้จัดลำดับงาน", "wait");
        }));
      }
      historyNode.append(card);
    });
    health.blockers.forEach(blocker => {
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
  function renderMemory() {
    if (!memoryPending || !memorySuggestions || !memorySummary) return;
    const c=summarizeDevelopmentMemory(memory);
    memorySummary.textContent="ทั้งหมด "+c.total+" · รออนุมัติ "+c.pending+" · อนุมัติแล้ว "+c.approved+" · ปฏิเสธ "+c.rejected;
    memoryPending.replaceChildren();
    memory.lessons.filter(x=>x.status==="pending").slice().reverse().forEach(entry=>{
      const card=document.createElement("div");card.className="orchestrator-stage";
      const title=document.createElement("p");title.textContent=entry.title+" · "+entry.stage;card.append(title);
      const detail=document.createElement("p");detail.className="small muted";detail.textContent=entry.lesson;card.append(detail);
      card.append(button("อนุมัติบทเรียน",()=>{const r=reviewDevelopmentLesson(memory,entry.id,"approve");if(!r.valid){setStatus(r.reason,"bad");return;}memory=r.memory;saveMemory();renderMemory();setStatus("อนุมัติแล้ว · นำไปค้นแนะนำใน Workflow ได้","ok");}));
      card.append(button("ปฏิเสธ",()=>{const r=reviewDevelopmentLesson(memory,entry.id,"reject");if(!r.valid){setStatus(r.reason,"bad");return;}memory=r.memory;saveMemory();renderMemory();setStatus("ปฏิเสธบทเรียนแล้ว","wait");}));
      memoryPending.append(card);
    });
    memorySuggestions.replaceChildren();
    const blockerContext=analyzeWorkflowBlockers(workflow).blockers.map(item=>item.stage+" "+item.summary).join(" ");
    const nextStage=workflow?.stages?.find(item=>item.status==="ready")?.id||"";
    const matches=searchApprovedDevelopmentLessons(memory,[workflow?.goal||goal.value,nextStage,blockerContext].join(" "),5);
    if(!matches.length){const p=document.createElement("p");p.className="small muted";p.textContent="ยังไม่มีบทเรียนที่อนุมัติและตรงกับเป้าหมายนี้";memorySuggestions.append(p);}
    matches.forEach(x=>{const p=document.createElement("p");p.className="small";p.textContent=x.title+" · "+x.lesson;memorySuggestions.append(p);});
  }
  memoryPropose?.addEventListener("click",()=>{
    const r=proposeDevelopmentLesson(memory,{id:"lesson-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8),title:memoryTitle.value,lesson:memoryLesson.value,stage:memoryStage.value,tags:[memoryStage.value]});
    if(!r.valid){setStatus(r.reason,"bad");return;}memory=r.memory;if(!saveMemory())return;memoryTitle.value="";memoryLesson.value="";renderMemory();setStatus("เพิ่มบทเรียนในรายการรออนุมัติแล้ว · ยังไม่ถูกนำไปใช้จนกว่าจะอนุมัติ","wait");
  });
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
      if (detail.success === false) {
        const failed = recordWorkflowGateFailure(workflow, {
          type,
          summary: detail.summary || result.reason,
          reference: detail.reference || ""
        });
        if (failed.valid) {
          workflow = failed.workflow;
          save(); render();
          setStatus("บันทึก Blocker จาก " + type + " แล้ว · ตรวจบทเรียนที่อนุมัติใน Development Memory", "bad");
        } else {
          setStatus(failed.reason || result.reason, "bad");
        }
      }
      return;
    }
    workflow = result.workflow;
    selectedStage = null;
    save(); render();
    setStatus("ได้รับหลักฐานอัตโนมัติจาก " + type + " และอัปเดต Workflow แล้ว", "ok");
  }
  window.addEventListener("universe:adaptive-plan", event => {
    if (!workflow) {
      setStatus("วิเคราะห์แล้ว แต่ยังไม่มี Development Workflow สำหรับบันทึกประวัติ", "wait");
      return;
    }
    const recorded = recordAdaptivePlanAnalysis(workflow, event.detail);
    if (!recorded.valid) {
      setStatus(recorded.reason, "bad");
      return;
    }
    workflow = recorded.workflow;
    if (!save()) return;
    render();
    setStatus("บันทึกผล Adaptive Plan ในประวัติแล้ว · ไม่มีการเปลี่ยนสถานะงานหรือสั่งดำเนินการ", "ok");
  });
  window.addEventListener("universe:task-progress", () => { render(); });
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
  renderMemory();
})();
