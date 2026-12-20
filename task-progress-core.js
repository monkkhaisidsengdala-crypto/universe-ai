export const MAX_PROGRESS_TASKS = 200;
export const MAX_PROGRESS_TITLE = 500;
export const MAX_PROGRESS_EVIDENCE = 1000;
export const MAX_PROGRESS_EVENTS = 500;
const clean = (value, max) => String(value ?? "").trim().slice(0, max);
const STATUSES = new Set(["todo", "in_progress", "blocked", "done"]);

export function createProgressTasks(items = [], { createdAt = new Date().toISOString() } = {}) {
  if (!Array.isArray(items)) return { valid: false, reason: "รายการงานต้องเป็น array" };
  if (items.length > MAX_PROGRESS_TASKS) return { valid: false, reason: "จำนวนงานเกินขีดจำกัด" };
  const ids = new Set();
  const tasks = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index] || {};
    const id = clean(item.id || "task-" + (index + 1), 80);
    const title = clean(item.title, MAX_PROGRESS_TITLE);
    const dependsOn = Array.isArray(item.dependsOn) ? [...new Set(item.dependsOn.map(value => clean(value, 80)).filter(Boolean))].slice(0, MAX_PROGRESS_TASKS) : [];
    if (!id || !title || ids.has(id)) return { valid: false, reason: "รหัสงานซ้ำหรือไม่มีชื่อ/รหัสงาน" };
    ids.add(id);
    tasks.push({ id, title, status: "todo", dependsOn, evidence: [], history: [], blocker: null, createdAt: clean(createdAt, 40), updatedAt: clean(createdAt, 40) });
  }
  const known = new Set(tasks.map(task => task.id));
  if (tasks.some(task => task.dependsOn.includes(task.id) || task.dependsOn.some(id => !known.has(id)))) {
    return { valid: false, reason: "พบ dependency ที่ไม่มีอยู่หรืออ้างถึงตัวเอง" };
  }
  const byId = new Map(tasks.map(task => [task.id, task]));
  const visiting = new Set(), visited = new Set();
  function cyclic(id) {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dependency of byId.get(id).dependsOn) if (cyclic(dependency)) return true;
    visiting.delete(id); visited.add(id); return false;
  }
  if (tasks.some(task => cyclic(task.id))) return { valid: false, reason: "พบ dependency cycle" };
  return { valid: true, tasks };
}

export function transitionProgressTask(tasks, taskId, nextStatus, { evidence = "", reason = "", at = new Date().toISOString() } = {}) {
  if (!Array.isArray(tasks) || tasks.length > MAX_PROGRESS_TASKS) return { valid: false, reason: "รายการงานไม่ถูกต้อง" };
  const index = tasks.findIndex(task => task.id === taskId);
  if (index < 0) return { valid: false, reason: "ไม่พบงานที่ระบุ" };
  if (!STATUSES.has(nextStatus)) return { valid: false, reason: "สถานะงานไม่รองรับ" };
  const current = tasks[index];
  if (current.status === "done") return { valid: false, reason: "งานที่เสร็จแล้วต้องเปิดใหม่ผ่านการทบทวน ไม่สามารถเปลี่ยนตรงได้" };
  if (nextStatus === "done") {
    const proof = clean(evidence, MAX_PROGRESS_EVIDENCE);
    if (proof.length < 4) return { valid: false, reason: "ต้องมีหลักฐานอย่างน้อย 4 ตัวอักษรก่อนปิดงาน" };
    const pending = current.dependsOn.filter(id => tasks.find(task => task.id === id)?.status !== "done");
    if (pending.length) return { valid: false, reason: "งานที่พึ่งพายังไม่เสร็จ: " + pending.join(", ") };
  }
  if (nextStatus === "blocked" && clean(reason, 300).length < 4) return { valid: false, reason: "ต้องระบุสาเหตุที่ติดขัด" };
  if (nextStatus === "in_progress" && current.status === "blocked") return { valid: false, reason: "ต้องปลดสถานะติดขัดก่อน โดยย้ายกลับเป็นรอทำ" };
  const timestamp = clean(at, 40);
  const updated = tasks.map(task => ({ ...task }));
  const changed = { ...current, status: nextStatus, updatedAt: timestamp };
  if (nextStatus === "done") changed.evidence = [...(Array.isArray(current.evidence) ? current.evidence : []), { summary: clean(evidence, MAX_PROGRESS_EVIDENCE), recordedAt: timestamp }].slice(-10);
  changed.blocker = nextStatus === "blocked" ? clean(reason, 300) : null;
  updated[index] = changed;
  changed.history = [...(Array.isArray(current.history) ? current.history : []), { from: current.status, to: nextStatus, at: timestamp, evidence: nextStatus === "done" ? clean(evidence, MAX_PROGRESS_EVIDENCE) : "", reason: nextStatus === "blocked" ? clean(reason, 300) : "" }].slice(-MAX_PROGRESS_EVENTS);
  return { valid: true, tasks: updated };
}

export function summarizeProgress(tasks = []) {
  const safe = Array.isArray(tasks) ? tasks.slice(0, MAX_PROGRESS_TASKS) : [];
  const count = status => safe.filter(task => task.status === status).length;
  const total = safe.length, done = count("done");
  return { total, done, todo: count("todo"), inProgress: count("in_progress"), blocked: count("blocked"), progressPercent: total ? Math.round(done / total * 100) : 0, readyToClose: safe.filter(task => task.status !== "done" && task.dependsOn.every(id => safe.find(item => item.id === id)?.status === "done")).map(task => task.id) };
}

/**
 * Reverts only the most recent recorded status transition.
 * A human must explicitly confirm and provide a reason; completed dependents block rollback.
 */
export function rollbackProgressTask(tasks, taskId, { confirm = false, reason = "", at = new Date().toISOString() } = {}) {
  if (!Array.isArray(tasks) || tasks.length > MAX_PROGRESS_TASKS) return { valid:false, reason:"รายการงานไม่ถูกต้อง" };
  const index = tasks.findIndex(task => task.id === taskId);
  if (index < 0) return { valid:false, reason:"ไม่พบงานที่ระบุ" };
  if (confirm !== true) return { valid:false, reason:"ต้องยืนยันการย้อนสถานะก่อน" };
  const note = clean(reason, 300);
  if (note.length < 4) return { valid:false, reason:"ต้องระบุเหตุผลการย้อนสถานะอย่างน้อย 4 ตัวอักษร" };
  const current = tasks[index];
  const history = Array.isArray(current.history) ? current.history : [];
  const last = history[history.length - 1];
  if (!last || last.to !== current.status || !STATUSES.has(last.from)) return { valid:false, reason:"ไม่พบประวัติสถานะล่าสุดที่ย้อนกลับได้" };
  // Walk the full downstream dependency graph, not just immediate children.
  // This also protects against inconsistent imported/legacy records where an
  // intermediate task is not marked done but a later descendant is.
  const byId = new Map(tasks.filter(task => task && typeof task.id === "string").map(task => [task.id, task]));
  const descendants = new Set();
  const queue = [taskId];
  while (queue.length) {
    const parentId = queue.shift();
    for (const task of tasks) {
      if (!task || !Array.isArray(task.dependsOn) || !task.dependsOn.includes(parentId) || descendants.has(task.id)) continue;
      descendants.add(task.id);
      queue.push(task.id);
    }
  }
  const completedDependents = [...descendants].filter(id => byId.get(id)?.status === "done");
  if (completedDependents.length) return { valid:false, reason:"ย้อนสถานะไม่ได้: มีงานปลายทางที่พึ่งพางานนี้และเสร็จแล้ว (" + completedDependents.slice(0, 5).join(", ") + ")" };
  const previousBlock = last.from === "blocked"
    ? [...history].reverse().find(event => event.to === "blocked")?.reason || "ย้อนกลับสู่สถานะติดขัด"
    : null;
  const timestamp = clean(at, 40);
  const updated = tasks.map(task => ({...task}));
  const changed = {...current, status:last.from, updatedAt:timestamp, blocker:last.from === "blocked" ? previousBlock : null};
  if (current.status === "done") {
    const evidence = Array.isArray(current.evidence) ? current.evidence : [];
    changed.evidence = evidence.filter(item => item.recordedAt !== last.at || item.summary !== last.evidence);
  }
  changed.history = [...history, {from:current.status,to:last.from,at:timestamp,evidence:"",reason:"rollback: "+note}].slice(-MAX_PROGRESS_EVENTS);
  updated[index] = changed;
  return {valid:true,tasks:updated,restoredStatus:last.from};
}
