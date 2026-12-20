export const TASK_PROGRESS_STORAGE_KEY = "universe-ai-command-tasks-v1";
export const MAX_TASK_PROGRESS_ITEMS = 200;

export function summarizeTaskProgress(input) {
  const tasks = Array.isArray(input) ? input.slice(0, MAX_TASK_PROGRESS_ITEMS) : [];
  const counts = { total: tasks.length, todo: 0, inProgress: 0, blocked: 0, done: 0, evidenceBackedDone: 0 };
  for (const task of tasks) {
    if (!task || typeof task !== "object") continue;
    if (task.status === "in_progress") counts.inProgress++;
    else if (task.status === "blocked") counts.blocked++;
    else if (task.status === "done") {
      counts.done++;
      if (Array.isArray(task.evidence) && task.evidence.some(item => typeof item === "string" && item.trim().length >= 4)) counts.evidenceBackedDone++;
    } else counts.todo++;
  }
  counts.progressPercent = counts.total ? Math.round(counts.done / counts.total * 100) : 0;
  return counts;
}

export function formatTaskProgressSummary(summary) {
  const value = summary && typeof summary === "object" ? summary : summarizeTaskProgress([]);
  return "Task Manager: " + (Number(value.done) || 0) + "/" + (Number(value.total) || 0) +
    " เสร็จ (" + (Number(value.progressPercent) || 0) + "%) · กำลังทำ " + (Number(value.inProgress) || 0) +
    " · ติดขัด " + (Number(value.blocked) || 0) + " · รอทำ " + (Number(value.todo) || 0) +
    " · ปิดงานพร้อมหลักฐาน " + (Number(value.evidenceBackedDone) || 0);
}
