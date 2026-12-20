export const MAX_ARCHIVED_TASKS = 100;
const MAX_ACTIVE_TASKS = 200;
const clean = (v, n) => String(v ?? "").trim().slice(0, n);

export function archiveTasks(tasks, archive, ids, { reason = "deleted", at = new Date().toISOString() } = {}) {
  if (!Array.isArray(tasks) || !Array.isArray(archive) || !Array.isArray(ids)) return { valid:false, reason:"ข้อมูลรายการงานไม่ถูกต้อง" };
  const wanted = new Set(ids.slice(0, MAX_ACTIVE_TASKS));
  // Archive downstream dependents too, preventing active tasks from retaining missing dependencies.
  let changed = true;
  while (changed) {
    changed = false;
    for (const task of tasks) {
      if (wanted.has(task.id)) continue;
      if (Array.isArray(task.dependsOn) && task.dependsOn.some(dep => wanted.has(dep))) {
        wanted.add(task.id);
        changed = true;
      }
    }
  }
  const removed = tasks.filter(t => wanted.has(t.id));
  const remaining = tasks.filter(t => !wanted.has(t.id));
  if (!removed.length) return { valid:true, tasks:remaining, archive:archive.slice(-MAX_ARCHIVED_TASKS), archived:0 };
  const entries = removed.map(task => ({ task:structuredClone(task), deletedAt:clean(at,40), reason:clean(reason,40) }));
  return { valid:true, tasks:remaining, archive:[...archive,...entries].slice(-MAX_ARCHIVED_TASKS), archived:removed.length };
}

export function restoreArchivedTask(tasks, archive, id) {
  if (!Array.isArray(tasks) || !Array.isArray(archive) || typeof id !== "string") return { valid:false, reason:"ข้อมูลกู้คืนไม่ถูกต้อง" };
  const byId = new Map(archive.filter(e => e?.task?.id).map(e => [e.task.id,e.task]));
  if (!byId.has(id)) return { valid:false, reason:"ไม่พบงานในถังงานที่ลบ" };
  const active = new Set(tasks.map(t => t.id));
  if (active.has(id)) return { valid:false, reason:"งานนี้อยู่ในรายการปัจจุบันแล้ว" };
  const restoring = new Map(), visiting = new Set();
  function include(taskId) {
    if (active.has(taskId) || restoring.has(taskId)) return true;
    const task = byId.get(taskId);
    if (!task) return false;
    if (visiting.has(taskId)) return false;
    visiting.add(taskId);
    for (const dep of Array.isArray(task.dependsOn) ? task.dependsOn : []) if (!include(dep)) return false;
    visiting.delete(taskId);
    restoring.set(taskId, task);
    return true;
  }
  if (!include(id)) return { valid:false, reason:"กู้คืนไม่ได้: dependency บางรายการไม่มีในงานปัจจุบันหรือถังงานที่ลบ" };
  if (tasks.length + restoring.size > MAX_ACTIVE_TASKS) return { valid:false, reason:"กู้คืนไม่ได้: จำนวนงานจะเกิน 200 รายการ" };
  const restored = [...tasks, ...restoring.values()].map(t => ({...t}));
  const restoredIds = new Set(restoring.keys());
  return { valid:true, tasks:restored, archive:archive.filter(e => !restoredIds.has(e?.task?.id)), restored:restoring.size };
}

export function purgeArchivedTask(archive, id) {
  if (!Array.isArray(archive) || typeof id !== "string") return [];
  return archive.filter(entry => entry?.task?.id !== id);
}
