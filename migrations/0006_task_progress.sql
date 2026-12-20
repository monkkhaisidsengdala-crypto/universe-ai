-- Universe AI persistent task progress v1
-- Apply to the universe-ai-memory D1 database before enabling /api/tasks/progress.
CREATE TABLE IF NOT EXISTS task_progress_snapshots (
  profile_id TEXT PRIMARY KEY,
  tasks_json TEXT NOT NULL CHECK(json_valid(tasks_json)),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_task_progress_updated
ON task_progress_snapshots(updated_at DESC);
