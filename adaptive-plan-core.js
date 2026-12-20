import { auditTaskDependencies, MAX_TASK_PROGRESS_ITEMS } from "./task-orchestrator-bridge-core.js";

const FAILURE_CATEGORIES = new Set(["transient", "dependency", "configuration", "unknown"]);
const MAX_REASON_LENGTH = 240;

function cleanReason(value) {
  return String(value || "").replace(/[\\u0000-\\u001f\\u007f]/g, " ").replace(/\\s+/g, " ").trim().slice(0, MAX_REASON_LENGTH);
}

/**
 * Read-only failure impact analysis. It proposes recovery options but never
 * changes task status, dependency edges, or persisted task data.
 */
export function analyzeAdaptivePlan(input) {
  const tasks = input?.tasks;
  const failedTaskId = typeof input?.failedTaskId === "string" ? input.failedTaskId.trim() : "";
  const failureCategory = FAILURE_CATEGORIES.has(input?.failureCategory) ? input.failureCategory : "unknown";
  const reason = cleanReason(input?.reason);
  const invalid = message => ({
    valid: false, reason: message, failedTaskId, failureCategory, failureReason: reason,
    directImpactTaskIds: [], indirectImpactTaskIds: [], independentReadyTaskIds: [],
    retryRecommended: false, approvalRequired: true, actions: []
  });
  if (!Array.isArray(tasks) || tasks.length > MAX_TASK_PROGRESS_ITEMS) return invalid("รายการงานไม่ถูกต้องหรือเกินขีดจำกัด");
  const audit = auditTaskDependencies(tasks);
  if (!audit.valid) return invalid("โครงสร้าง dependency ไม่ถูกต้อง ต้องแก้ก่อนวิเคราะห์แผนใหม่");
  if (!failedTaskId) return invalid("ต้องระบุรหัสงานที่ล้มเหลว");
  const byId = new Map(tasks.map(task => [task.id, task]));
  const failed = byId.get(failedTaskId);
  if (!failed) return invalid("ไม่พบงานที่ระบุ");
  const children = new Map(tasks.map(task => [task.id, []]));
  for (const task of tasks) {
    for (const dependencyId of task.dependsOn || []) children.get(dependencyId).push(task.id);
  }
  const directImpactTaskIds = (children.get(failedTaskId) || []).filter(id => byId.get(id)?.status !== "done");
  const impacted = new Set(directImpactTaskIds);
  const queue = [...directImpactTaskIds];
  const indirectImpactTaskIds = [];
  while (queue.length) {
    const current = queue.shift();
    for (const childId of children.get(current) || []) {
      if (impacted.has(childId) || byId.get(childId)?.status === "done") continue;
      impacted.add(childId);
      indirectImpactTaskIds.push(childId);
      queue.push(childId);
    }
  }
  const independentReadyTaskIds = tasks
    .filter(task => task.status === "todo" && task.id !== failedTaskId && !impacted.has(task.id)
      && (task.dependsOn || []).every(id => byId.get(id)?.status === "done"))
    .map(task => task.id);
  const retryRecommended = failureCategory === "transient";
  const actions = [];
  if (retryRecommended) actions.push({ type: "retry_failed_task", taskId: failedTaskId, rationale: "ลักษณะปัญหาอาจเกิดชั่วคราว ควรตรวจสาเหตุก่อนลองใหม่" });
  else actions.push({ type: "diagnose_failed_task", taskId: failedTaskId, rationale: "ควรวิเคราะห์และแก้สาเหตุก่อนเริ่มงานเดิมใหม่" });
  if (independentReadyTaskIds.length) actions.push({ type: "continue_independent_work", taskIds: independentReadyTaskIds, rationale: "งานเหล่านี้ไม่ขึ้นกับงานที่ล้มเหลวและสามารถพิจารณาดำเนินต่อได้" });
  if (impacted.size) actions.push({ type: "review_dependent_work", taskIds: [...directImpactTaskIds, ...indirectImpactTaskIds], rationale: "งานปลายทางต้องรอการแก้ไขต้นเหตุหรือการอนุมัติแผนใหม่" });
  return {
    valid: true, failedTaskId, failedTaskTitle: String(failed.title || "").slice(0, 500),
    failureCategory, failureReason: reason, directImpactTaskIds, indirectImpactTaskIds,
    independentReadyTaskIds, retryRecommended, approvalRequired: true, actions,
    stateChanged: false, dependencyAudit: audit
  };
}
