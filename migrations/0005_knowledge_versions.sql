-- Universe AI Knowledge Version History v1
-- Apply to the universe-ai-memory D1 database before using approval/version-history APIs.
CREATE TABLE IF NOT EXISTS knowledge_versions (
  id TEXT PRIMARY KEY,
  knowledge_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version >= 1),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  source TEXT,
  category TEXT,
  confidence REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  change_type TEXT NOT NULL DEFAULT 'approved',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(knowledge_id, version)
);
CREATE INDEX IF NOT EXISTS idx_knowledge_versions_item_version
ON knowledge_versions(knowledge_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_versions_created
ON knowledge_versions(created_at DESC);
