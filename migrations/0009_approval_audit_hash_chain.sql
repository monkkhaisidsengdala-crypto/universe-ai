-- Universe AI approval audit hash-chain storage v1.
-- Apply only after reviewing the D1 backup and deployment plan.
-- This migration creates storage and SQLite guards; it does not backfill legacy audit rows
-- or activate Worker writes. Legacy approval_audit_log remains unchanged.

CREATE TABLE IF NOT EXISTS approval_audit_chain_head (
  id TEXT PRIMARY KEY CHECK (id = 'global'),
  sequence INTEGER NOT NULL CHECK (sequence >= 0),
  head_hash TEXT NOT NULL CHECK (length(head_hash) = 64)
);

INSERT OR IGNORE INTO approval_audit_chain_head (id, sequence, head_hash)
VALUES ('global', 0, lower(hex(zeroblob(32))));

CREATE TABLE IF NOT EXISTS approval_audit_chain_entries (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_id TEXT NOT NULL UNIQUE,
  previous_hash TEXT NOT NULL CHECK (length(previous_hash) = 64),
  entry_hash TEXT NOT NULL CHECK (length(entry_hash) = 64),
  canonical_json TEXT NOT NULL CHECK (json_valid(canonical_json)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_approval_audit_chain_audit_id
ON approval_audit_chain_entries(audit_id);

-- Serialize appends at the database boundary: each entry must extend the current head.
CREATE TRIGGER IF NOT EXISTS approval_audit_chain_validate_append
BEFORE INSERT ON approval_audit_chain_entries
WHEN NOT EXISTS (
  SELECT 1 FROM approval_audit_chain_head
  WHERE id = 'global'
    AND sequence = NEW.sequence - 1
    AND head_hash = NEW.previous_hash
)
BEGIN
  SELECT RAISE(ABORT, 'approval_audit_chain_head_conflict');
END;

-- Advance the singleton head in the same SQLite statement/transaction as the append.
CREATE TRIGGER IF NOT EXISTS approval_audit_chain_advance_head
AFTER INSERT ON approval_audit_chain_entries
BEGIN
  UPDATE approval_audit_chain_head
  SET sequence = NEW.sequence, head_hash = NEW.entry_hash
  WHERE id = 'global'
    AND sequence = NEW.sequence - 1
    AND head_hash = NEW.previous_hash;
END;

-- Prevent ordinary UPDATE/DELETE operations from rewriting retained chain entries.
CREATE TRIGGER IF NOT EXISTS approval_audit_chain_reject_update
BEFORE UPDATE ON approval_audit_chain_entries
BEGIN
  SELECT RAISE(ABORT, 'approval_audit_chain_entries_are_append_only');
END;

CREATE TRIGGER IF NOT EXISTS approval_audit_chain_reject_delete
BEFORE DELETE ON approval_audit_chain_entries
BEGIN
  SELECT RAISE(ABORT, 'approval_audit_chain_entries_are_append_only');
END;
