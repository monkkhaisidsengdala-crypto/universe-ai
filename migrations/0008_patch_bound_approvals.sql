-- Bind code-change approvals to immutable patch and base revision metadata.
ALTER TABLE approval_requests ADD COLUMN patch_sha256 TEXT;
ALTER TABLE approval_requests ADD COLUMN base_commit_sha TEXT;
ALTER TABLE approval_requests ADD COLUMN target_branch TEXT;
ALTER TABLE approval_requests ADD COLUMN files_json TEXT;
CREATE INDEX IF NOT EXISTS idx_approval_patch_digest ON approval_requests(patch_sha256, base_commit_sha);
