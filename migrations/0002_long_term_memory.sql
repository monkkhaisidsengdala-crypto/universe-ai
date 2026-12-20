-- Universe AI Long-term Memory v1
-- Apply once to the existing universe-ai-memory D1 database.
CREATE TABLE IF NOT EXISTS user_memories (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 1000),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_user_memories_profile_created
ON user_memories(profile_id, created_at DESC);
