export const TASK_PROGRESS_STORAGE_KEY = "universe-ai-command-tasks-v1";
export const MAX_TASK_PROGRESS_ITEMS = 200;

function hasEvidence(task) {
  if (!Array.isArray(task?.evidence)) return false;
  return task.evidence.some(item => {
    if (typeof item === "string") return item.trim().length >= 4; // legacy records
    if (!item || typeof item !== "object") return false;
    const summary = typeof item.summary === "string" ? item.summary.trim() : "";
    const recordedAt = typeof item.recordedAt === "string" ? item.recordedAt.trim() : "";
    return summary.length >= 4 && recordedAt.length > 0;
  });
}

export function summarizeTaskProgress(input) {
  const tasks = Array.isArray(input) ? input.slice(0, MAX_TASK_PROGRESS_ITEMS) : [];
  const counts = { total: tasks.length, todo: 0, inProgress: 0, blocked: 0, done: 0, evidenceBackedDone: 0 };
  for (const task of tasks) {
    if (!task || typeof task !== "object") continue;
    if (task.status === "in_progress") counts.inProgress++;
    else if (task.status === "blocked") counts.blocked++;
    else if (task.status === "done") {
      counts.done++;
      if (hasEvidence(task)) counts.evidenceBackedDone++;
    } else counts.todo++;
  }
  counts.progressPercent = counts.total ? Math.round(counts.done / counts.total * 100) : 0;
  const audit = auditTaskDependencies(tasks);
  const byId = new Map(tasks.filter(task => task && typeof task.id === "string").map(task => [task.id, task]));
  counts.dependencyAudit = audit;
  counts.readyTaskIds = [];
  counts.waitingTaskIds = [];
  if (audit.valid) {
    for (const task of tasks) {
      if (!task || task.status !== "todo" || typeof task.id !== "string") continue;
      const ready = (Array.isArray(task.dependsOn) ? task.dependsOn : []).every(id => byId.get(id)?.status === "done");
      (ready ? counts.readyTaskIds : counts.waitingTaskIds).push(task.id);
    }
  }
  return counts;
}

export function formatTaskProgressSummary(summary) {
  const value = summary && typeof summary === "object" ? summary : summarizeTaskProgress([]);
  return "Task Manager: " + (Number(value.done) || 0) + "/" + (Number(value.total) || 0) +
    " เสร็จ (" + (Number(value.progressPercent) || 0) + "%) · กำลังทำ " + (Number(value.inProgress) || 0) +
    " · ติดขัด " + (Number(value.blocked) || 0) + " · รอทำ " + (Number(value.todo) || 0) +
    " · ปิดงานพร้อมหลักฐาน " + (Number(value.evidenceBackedDone) || 0) +
    " · พร้อมเริ่ม " + (Array.isArray(value.readyTaskIds) ? value.readyTaskIds.length : 0) +
    " · รอ dependency " + (Array.isArray(value.waitingTaskIds) ? value.waitingTaskIds.length : 0) +
    (value.dependencyAudit && !value.dependencyAudit.valid
      ? " · ตรวจ dependency พบข้อผิดพลาด " + (value.dependencyAudit.missing.length + value.dependencyAudit.cycles.length + value.dependencyAudit.duplicateIds.length)
      : " · dependency ปกติ");
}

/** Audit task dependency references and cycles without changing task data. */
export function auditTaskDependencies(input) {
  if (!Array.isArray(input) || input.length > MAX_TASK_PROGRESS_ITEMS) {
    return { valid:false, reason:"รายการงานไม่ถูกต้องหรือเกินขีดจำกัด", missing:[], cycles:[], duplicateIds:[] };
  }
  const ids = new Set(), duplicateIds = new Set(), missing = [];
  for (const task of input) {
    if (!task || typeof task.id !== "string" || !task.id.trim()) continue;
    if (ids.has(task.id)) duplicateIds.add(task.id);
    ids.add(task.id);
  }
  for (const task of input) {
    if (!task || typeof task.id !== "string") continue;
    for (const dependency of Array.isArray(task.dependsOn) ? task.dependsOn : []) {
      if (!ids.has(dependency)) missing.push({ taskId:task.id, dependencyId:dependency });
    }
  }
  const byId = new Map(input.filter(t => t && typeof t.id === "string").map(t => [t.id,t]));
  const visiting = new Set(), visited = new Set(), cycles = new Set();
  function visit(id, path = []) {
    if (visiting.has(id)) {
      const start = path.indexOf(id);
      for (const member of path.slice(start < 0 ? 0 : start)) cycles.add(member);
      cycles.add(id);
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    const task = byId.get(id);
    for (const dep of Array.isArray(task?.dependsOn) ? task.dependsOn : []) {
      if (byId.has(dep)) visit(dep,[...path,id]);
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of byId.keys()) visit(id);
  const cycleIds = [...cycles].sort();
  const duplicates = [...duplicateIds].sort();
  return { valid:missing.length===0 && cycleIds.length===0 && duplicates.length===0, missing, cycles:cycleIds, duplicateIds:duplicates };
}
