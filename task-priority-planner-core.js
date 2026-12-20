import { auditTaskDependencies, MAX_TASK_PROGRESS_ITEMS } from "./task-orchestrator-bridge-core.js";
const PRIORITY = Object.freeze({ critical: 4, high: 3, medium: 2, low: 1 });
function priorityValue(value) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(1, Math.min(4, value));
  return PRIORITY[String(value || "medium").toLowerCase()] || 2;
}
function ageBonus(createdAt, now) {
  const created = Date.parse(createdAt || "");
  if (!Number.isFinite(created) || !Number.isFinite(now)) return 0;
  return Math.min(30, Math.max(0, Math.floor((now - created) / 86400000)));
}
/** Deterministic, read-only ranking of todo tasks whose dependencies are complete. */
export function planNextTasks(input, options = {}) {
  if (!Array.isArray(input) || input.length > MAX_TASK_PROGRESS_ITEMS) {
    return { valid:false, reason:"รายการงานไม่ถูกต้องหรือเกินขีดจำกัด", recommendations:[], readyTaskIds:[], waitingTaskIds:[], blockedTaskIds:[], executionWaves:[], dependencyAudit:null };
  }
  const dependencyAudit = auditTaskDependencies(input);
  if (!dependencyAudit.valid) {
    return { valid:false, reason:"ไม่สามารถจัดอันดับได้จนกว่าจะแก้ dependency ที่ผิดปกติ", recommendations:[], readyTaskIds:[], waitingTaskIds:[], blockedTaskIds:[], executionWaves:[], dependencyAudit };
  }
  const byId = new Map(input.filter(task => task && typeof task.id === "string").map(task => [task.id, task]));
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const candidates = [], readyTaskIds = [], waitingTaskIds = [], blockedTaskIds = [];
  const todoTasks = [];
  input.forEach((task, index) => {
    if (!task || typeof task.id !== "string" || !task.id.trim()) return;
    if (task.status === "blocked") { blockedTaskIds.push(task.id); return; }
    if (task.status !== "todo") return;
    todoTasks.push({ task, index });
    const dependencies = Array.isArray(task.dependsOn) ? task.dependsOn : [];
    if (!dependencies.every(id => byId.get(id)?.status === "done")) { waitingTaskIds.push(task.id); return; }
    readyTaskIds.push(task.id);
    const priority = priorityValue(task.priority), age = ageBonus(task.createdAt, now);
    const score = priority * 100 + age;
    const priorityLabel = ["", "ต่ำ", "ปานกลาง", "สูง", "เร่งด่วน"][Math.round(priority)] || "ปานกลาง";
    const reasons = ["ความสำคัญ" + priorityLabel];
    if (age > 0) reasons.push("รอมา " + age + " วัน");
    if (dependencies.length) reasons.push("dependency ครบแล้ว");
    candidates.push({ id:task.id, title:String(task.title || "").slice(0,500), priority:task.priority || "medium", score, reason:reasons.join(" · "), _index:index });
  });
  const sortTasks = (a,b) => {
    const aPriority = priorityValue(a.task.priority), bPriority = priorityValue(b.task.priority);
    const aScore = aPriority * 100 + ageBonus(a.task.createdAt, now);
    const bScore = bPriority * 100 + ageBonus(b.task.createdAt, now);
    return bScore-aScore || a.index-b.index;
  };
  // Build deterministic topological waves. Only tasks in earlier waves can
  // satisfy dependencies; active/blocked and cyclic descendants stay waiting.
  const remaining = new Map(todoTasks.map(item => [item.task.id, item]));
  const completed = new Set(input.filter(task => task?.status === "done").map(task => task.id));
  const executionWaves = [];
  while (remaining.size) {
    const wave = [...remaining.values()]
      .filter(({task}) => (Array.isArray(task.dependsOn) ? task.dependsOn : []).every(id => completed.has(id)))
      .sort(sortTasks);
    if (!wave.length) break;
    const taskIds = wave.map(({task}) => task.id);
    executionWaves.push({ wave: executionWaves.length + 1, taskIds });
    for (const {task} of wave) { completed.add(task.id); remaining.delete(task.id); }
  }
  candidates.sort((a,b) => b.score-a.score || a._index-b._index);
  const limit = Number.isInteger(options.limit) ? Math.max(0,Math.min(10,options.limit)) : 3;
  return { valid:true, reason:"", recommendations:candidates.slice(0,limit).map(({_index,...item},rank)=>({...item,rank:rank+1})), readyTaskIds, waitingTaskIds, blockedTaskIds, executionWaves, unschedulableTaskIds:[...remaining.keys()], dependencyAudit };
}
