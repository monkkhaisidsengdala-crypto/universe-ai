-- Universe AI approval gateway v1
-- Apply to the universe-ai-memory D1 database before enabling /api/approvals.
CREATE TABLE IF NOT EXISTS approval_requests (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK(scope IN (
    'github.repository.write',
    'github.pull_request.create',
    'github.pull_request.merge',
    'cloudflare.deploy'
  )),
  resource TEXT NOT NULL CHECK(length(resource) BETWEEN 1 AND 300),
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 10 AND 1000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  review_nonce TEXT
);
CREATE INDEX IF NOT EXISTS idx_approval_requests_status_created
ON approval_requests(status, created_at DESC);
CREATE TABLE IF NOT EXISTS approval_audit_log (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  event TEXT NOT NULL CHECK(event IN ('requested','approved','rejected')),
  actor TEXT NOT NULL,
  details_json TEXT NOT NULL CHECK(json_valid(details_json)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_approval_audit_request_created
ON approval_audit_log(request_id, created_at DESC);
