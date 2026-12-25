-- Attribute authenticated knowledge submissions to the server-resolved Access profile.
-- This is additive; apply only after reviewing the PR and confirming the target D1 schema.
CREATE TABLE IF NOT EXISTS knowledge_submission_audit (
  knowledge_id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  submission_type TEXT NOT NULL CHECK (
    submission_type IN ('knowledge_submission','learning_proposal','quality_reflection','feedback_correction')
  ),
  submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_knowledge_submission_audit_profile_time
ON knowledge_submission_audit(profile_id, submitted_at DESC);
