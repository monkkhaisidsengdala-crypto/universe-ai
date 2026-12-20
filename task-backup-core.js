export const TASK_BACKUP_VERSION = 1;
export const MAX_TASK_BACKUP_ITEMS = 200;
export const MAX_TASK_BACKUP_BYTES = 1024 * 1024;
const STATUSES = new Set(["todo", "in_progress", "blocked", "done"]);
const clean = (value, max) => String(value ?? "").trim().slice(0, max);

export function exportTaskBackup(tasks, { exportedAt = new Date().toISOString() } = {}) {
  const safe = Array.isArray(tasks) ? tasks.slice(0, MAX_TASK_BACKUP_ITEMS) : [];
  return {
    format: "universe-ai-task-backup",
    version: TASK_BACKUP_VERSION,
    exportedAt: clean(exportedAt, 40),
    tasks: safe.map(task => ({
      id: clean(task?.id, 80),
      title: clean(task?.title, 500),
      status: STATUSES.has(task?.status) ? task.status : "todo",
      source: clean(task?.source || "manual", 40),
      dependsOn: Array.isArray(task?.dependsOn) ? task.dependsOn.slice(0, MAX_TASK_BACKUP_ITEMS).map(id => clean(id, 80)) : [],
      evidence: Array.isArray(task?.evidence) ? task.evidence.slice(-10).map(item => typeof item === "string" ? clean(item, 1000) : ({ summary: clean(item?.summary, 1000), recordedAt: clean(item?.recordedAt, 40) })) : [],
      history: Array.isArray(task?.history) ? task.history.slice(-500).map(item => ({
        from: STATUSES.has(item?.from) ? item.from : "todo",
        to: STATUSES.has(item?.to) ? item.to : "todo",
        at: clean(item?.at, 40),
        evidence: clean(item?.evidence, 1000),
        reason: clean(item?.reason, 300)
      })) : [],
      blocker: task?.blocker ? clean(task.blocker, 300) : null,
      createdAt: clean(task?.createdAt, 40),
      updatedAt: clean(task?.updatedAt, 40)
    }))
  };
}

export function importTaskBackup(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { valid: false, reason: "รูปแบบไฟล์สำรองไม่ถูกต้อง" };
  if (input.format !== "universe-ai-task-backup" || input.version !== TASK_BACKUP_VERSION) return { valid: false, reason: "รูปแบบหรือเวอร์ชันไฟล์สำรองไม่รองรับ" };
  if (!Array.isArray(input.tasks) || input.tasks.length > MAX_TASK_BACKUP_ITEMS) return { valid: false, reason: "จำนวนงานเกินขีดจำกัดหรือไม่มีรายการงาน" };
  const ids = new Set();
  const tasks = [];
  for (const item of input.tasks) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { valid: false, reason: "พบรายการงานที่ไม่ถูกต้อง" };
    const id = clean(item.id, 80), title = clean(item.title, 500);
    if (!id || !title || ids.has(id) || !STATUSES.has(item.status)) return { valid: false, reason: "พบรหัสซ้ำ ชื่อว่าง หรือสถานะไม่ถูกต้อง" };
    ids.add(id);
    tasks.push({
      id, title, status: item.status,
      source: clean(item.source || "manual", 40),
      dependsOn: Array.isArray(item.dependsOn) ? item.dependsOn.slice(0, MAX_TASK_BACKUP_ITEMS).map(value => clean(value, 80)) : [],
      evidence: Array.isArray(item.evidence) ? item.evidence.slice(-10).map(entry => typeof entry === "string" ? clean(entry, 1000) : ({ summary: clean(entry?.summary, 1000), recordedAt: clean(entry?.recordedAt, 40) })) : [],
      history: Array.isArray(item.history) ? item.history.slice(-500).map(entry => ({
        from: STATUSES.has(entry?.from) ? entry.from : "todo",
        to: STATUSES.has(entry?.to) ? entry.to : "todo",
        at: clean(entry?.at, 40), evidence: clean(entry?.evidence, 1000), reason: clean(entry?.reason, 300)
      })) : [],
      blocker: item.blocker ? clean(item.blocker, 300) : null,
      createdAt: clean(item.createdAt, 40),
      updatedAt: clean(item.updatedAt, 40)
    });
  }
  if (tasks.some(task => task.dependsOn.includes(task.id) || task.dependsOn.some(id => !ids.has(id)))) return { valid: false, reason: "พบ dependency ที่ไม่มีอยู่หรืออ้างถึงตัวเอง" };
  const byId = new Map(tasks.map(task => [task.id, task]));
  const visiting = new Set(), visited = new Set();
  function hasCycle(id) {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dep of byId.get(id).dependsOn) if (hasCycle(dep)) return true;
    visiting.delete(id); visited.add(id); return false;
  }
  if (tasks.some(task => hasCycle(task.id))) return { valid: false, reason: "พบ dependency cycle ในไฟล์สำรอง" };
  return { valid: true, tasks };
}
