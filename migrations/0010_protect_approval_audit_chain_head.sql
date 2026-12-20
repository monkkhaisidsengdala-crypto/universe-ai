-- Protect the singleton chain head from direct tampering.
-- The only permitted update is the exact next head produced by an inserted entry.
CREATE TRIGGER IF NOT EXISTS approval_audit_chain_head_validate_advance
BEFORE UPDATE ON approval_audit_chain_head
WHEN NOT EXISTS (
  SELECT 1 FROM approval_audit_chain_entries
  WHERE sequence = NEW.sequence
    AND sequence = OLD.sequence + 1
    AND entry_hash = NEW.head_hash
    AND previous_hash = OLD.head_hash
)
BEGIN
  SELECT RAISE(ABORT, 'approval_audit_chain_head_advance_requires_entry');
END;

CREATE TRIGGER IF NOT EXISTS approval_audit_chain_head_reject_delete
BEFORE DELETE ON approval_audit_chain_head
BEGIN
  SELECT RAISE(ABORT, 'approval_audit_chain_head_immutable');
END;
