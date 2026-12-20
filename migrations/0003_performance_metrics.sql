-- Universe AI Historical Performance Intelligence v1
-- Apply once to the existing universe-ai-memory D1 database.
-- Deliberately stores operational timings only; never store prompts, answers, or profile IDs.
CREATE TABLE IF NOT EXISTS performance_metrics (
  request_id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  database_ms REAL NOT NULL DEFAULT 0,
  cognition_prompt_ms REAL NOT NULL DEFAULT 0,
  gemini_ms REAL NOT NULL DEFAULT 0,
  evaluation_ms REAL NOT NULL DEFAULT 0,
  total_ms REAL NOT NULL DEFAULT 0,
  dominant_phase TEXT NOT NULL DEFAULT 'unclassified'
);
CREATE INDEX IF NOT EXISTS idx_performance_metrics_created
ON performance_metrics(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_performance_metrics_version_created
ON performance_metrics(version, created_at DESC);
