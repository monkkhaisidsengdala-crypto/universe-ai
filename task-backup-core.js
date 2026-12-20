export const TASK_BACKUP_VERSION = 1;
export const MAX_TASK_BACKUP_ITEMS = 200;
export const MAX_TASK_BACKUP_BYTES = 1024 * 1024;
const STATUSES = new Set(["todo", "in_progress", "blocked", "done"]);
const clean = (value, max) => String(value ?? "").trim().slice(0, max);

export function exportTaskBackup(tasks, { exportedAt = new Date().toISOString() } = {}) {
  const safe = Array.isArray(tasks) ? tasks.slice(0, MAX_TASK_BACKUP_ITEMS) : [];
  return { format: "universe-ai-task-backup", version: TASK_BACKUP_VERSION, exportedAt: clean(exportedAt, 40),
    tasks: safe.map(task => ({
      id: clean(task?.id, 80), title: clean(task?.title, 500),
      status: STATUSES.has(task?.status) ? task.status : "todo",
      source: clean(task?.source || "manual", 40),
      dependsOn: Array.isArray(task?.dependsOn) ? [...new Set(task.dependsOn.slice(0, 200).map(id => clean(id, 80)))] : [],
      evidence: Array.isArray(task?.evidence) ? task.evidence.slice(-10).map(item => typeof item === "string" ? clean(item, 1000) : ({ summary: clean(item?.summary, 1000), recordedAt: clean(item?.recordedAt, 40) })) : [],
      history: Array.isArray(task?.history) ? task.history.slice(-500).map(item => ({ from: STATUSES.has(item?.from) ? item.from : "todo", to: STATUSES.has(item?.to) ? item.to : "todo", at: clean(item?.at, 40), evidence: clean(item?.evidence, 1000), reason: clean(item?.reason, 300) })) : [],
      blocker: task?.blocker ? clean(task.blocker, 300) : null,
      createdAt: clean(task?.createdAt, 40), updatedAt: clean(task?.updatedAt, 40)
    }))
  };
}

export function importTaskBackup(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { valid: false, reason: "รูปแบบไฟล์สำรองไม่ถูกต้อง" };
  if (input.format !== "universe-ai-task-backup" || input.version !== TASK_BACKUP_VERSION) return { valid: false, reason: "รูปแบบหรือเวอร์ชันไฟล์สำรองไม่รองรับ" };
  if (!Array.isArray(input.tasks) || input.tasks.length > MAX_TASK_BACKUP_ITEMS) return { valid: false, reason: "จำนวนงานเกินขีดจำกัดหรือไม่มีรายการงาน" };
  const ids = new Set(), tasks = [];
  for (const item of input.tasks) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { valid: false, reason: "พบรายการงานที่ไม่ถูกต้อง" };
    const id = clean(item.id, 80), title = clean(item.title, 500);
    if (!id || !title || ids.has(id) || !STATUSES.has(item.status)) return { valid: false, reason: "พบรหัสซ้ำ ชื่อว่าง หรือสถานะไม่ถูกต้อง" };
    ids.add(id);
    tasks.push({ id, title, status: item.status, source: clean(item.source || "manual", 40),
      dependsOn: Array.isArray(item.dependsOn) ? [...new Set(item.dependsOn.slice(0, 200).map(v => clean(v, 80)))] : [],
      evidence: Array.isArray(item.evidence) ? item.evidence.slice(-10).map(e => typeof e === "string" ? clean(e, 1000) : ({ summary: clean(e?.summary, 1000), recordedAt: clean(e?.recordedAt, 40) })) : [],
      history: Array.isArray(item.history) ? item.history.slice(-500).map(e => ({ from: STATUSES.has(e?.from) ? e.from : "todo", to: STATUSES.has(e?.to) ? e.to : "todo", at: clean(e?.at, 40), evidence: clean(e?.evidence, 1000), reason: clean(e?.reason, 300) })) : [],
      blocker: item.blocker ? clean(item.blocker, 300) : null, createdAt: clean(item.createdAt, 40), updatedAt: clean(item.updatedAt, 40) });
  }
  if (tasks.some(t => t.dependsOn.includes(t.id) || t.dependsOn.some(id => !ids.has(id)))) return { valid: false, reason: "พบ dependency ที่ไม่มีอยู่หรืออ้างถึงตัวเอง" };
  const byId = new Map(tasks.map(t => [t.id, t])), visiting = new Set(), visited = new Set();
  function cycle(id) { if (visiting.has(id)) return true; if (visited.has(id)) return false; visiting.add(id); for (const dep of byId.get(id).dependsOn) if (cycle(dep)) return true; visiting.delete(id); visited.add(id); return false; }
  if (tasks.some(t => cycle(t.id))) return { valid: false, reason: "พบ dependency cycle ในไฟล์สำรอง" };
  return { valid: true, tasks };
}

export function mergeTaskBackup(importedTasks, existingTasks, { conflict = "keep-existing" } = {}) {
  if (!Array.isArray(importedTasks) || !Array.isArray(existingTasks) || !["keep-existing", "use-import"].includes(conflict)) return { valid: false, reason: "ตัวเลือกผสานข้อมูลไม่ถูกต้อง" };
  const result = existingTasks.slice(0, MAX_TASK_BACKUP_ITEMS).map(t => ({ ...t }));
  const byId = new Map(result.map((t, i) => [t.id, i]));
  let added = 0, kept = 0, replaced = 0;
  for (const incoming of importedTasks) {
    if (!byId.has(incoming.id)) {
      if (result.length >= MAX_TASK_BACKUP_ITEMS) return { valid: false, reason: "ผสานไม่ได้: จำนวนงานจะเกิน 200 รายการ" };
      byId.set(incoming.id, result.length); result.push({ ...incoming }); added++;
    } else {
      const index = byId.get(incoming.id);
      const current = result[index];
      if (JSON.stringify(current) === JSON.stringify(incoming)) { kept++; continue; }
      if (conflict === "use-import") { result[index] = { ...incoming }; replaced++; }
      else kept++;
    }
  }
  return { valid: true, tasks: result, added, kept, replaced, conflicts: importedTasks.length - added - kept - replaced };
}
