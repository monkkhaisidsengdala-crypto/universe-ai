const REQUIRED_COLUMNS = Object.freeze({
  approval_requests: [
    "id", "scope", "resource", "reason", "status", "created_at", "expires_at",
    "reviewed_at", "review_nonce", "patch_sha256", "base_commit_sha",
    "target_branch", "files_json"
  ],
  approval_audit_log: [
    "id", "request_id", "event", "actor", "details_json", "created_at"
  ],
  approval_audit_chain_head: ["id", "sequence", "head_hash"],
  approval_audit_chain_entries: [
    "sequence", "audit_id", "previous_hash", "entry_hash", "canonical_json", "created_at"
  ]
});

// Validate storage semantics for chain-critical fields, not only column names.
const REQUIRED_COLUMN_SHAPES = Object.freeze({
  approval_audit_chain_head: {
    id: { type: "TEXT", pk: 1 },
    sequence: { type: "INTEGER", notnull: 1 },
    head_hash: { type: "TEXT", notnull: 1 }
  },
  approval_audit_chain_entries: {
    sequence: { type: "INTEGER", pk: 1 },
    audit_id: { type: "TEXT", notnull: 1 },
    previous_hash: { type: "TEXT", notnull: 1 },
    entry_hash: { type: "TEXT", notnull: 1 },
    canonical_json: { type: "TEXT", notnull: 1 },
    created_at: { type: "TEXT", notnull: 1 }
  }
});

const REQUIRED_TRIGGERS = [
  "approval_audit_chain_validate_append",
  "approval_audit_chain_advance_head",
  "approval_audit_chain_reject_update",
  "approval_audit_chain_reject_delete",
  "approval_audit_chain_head_validate_advance",
  "approval_audit_chain_head_reject_delete"
];

const REQUIRED_MIGRATIONS = [
  "0007_approval_gateway.sql",
  "0008_patch_bound_approvals.sql",
  "0009_approval_audit_hash_chain.sql",
  "0010_protect_approval_audit_chain_head.sql"
];

const REQUIRED_INDEXES = Object.freeze({
  idx_approval_requests_status_created: { table: "approval_requests", columns: ["status", "created_at DESC"] },
  idx_approval_audit_request_created: { table: "approval_audit_log", columns: ["request_id", "created_at DESC"] },
  idx_approval_patch_digest: { table: "approval_requests", columns: ["patch_sha256", "base_commit_sha"] },
  idx_approval_audit_chain_audit_id: { table: "approval_audit_chain_entries", columns: ["audit_id"] }
});

const REQUIRED_TRIGGER_GUARDS = Object.freeze({
  approval_audit_chain_validate_append: [
    "BEFORE INSERT ON APPROVAL_AUDIT_CHAIN_ENTRIES",
    "WHEN NOT EXISTS (",
    "SEQUENCE = NEW.SEQUENCE - 1",
    "HEAD_HASH = NEW.PREVIOUS_HASH",
    "RAISE(ABORT"
  ],
  approval_audit_chain_advance_head: [
    "AFTER INSERT ON APPROVAL_AUDIT_CHAIN_ENTRIES",
    "SET SEQUENCE = NEW.SEQUENCE",
    "HEAD_HASH = NEW.ENTRY_HASH"
  ],
  approval_audit_chain_reject_update: [
    "BEFORE UPDATE ON APPROVAL_AUDIT_CHAIN_ENTRIES",
    "RAISE(ABORT"
  ],
  approval_audit_chain_reject_delete: [
    "BEFORE DELETE ON APPROVAL_AUDIT_CHAIN_ENTRIES",
    "RAISE(ABORT"
  ],
  approval_audit_chain_head_validate_advance: [
    "BEFORE UPDATE ON APPROVAL_AUDIT_CHAIN_HEAD",
    "WHEN NOT EXISTS (",
    "SEQUENCE = OLD.SEQUENCE + 1",
    "ENTRY_HASH = NEW.HEAD_HASH",
    "PREVIOUS_HASH = OLD.HEAD_HASH",
    "RAISE(ABORT"
  ],
  approval_audit_chain_head_reject_delete: [
    "BEFORE DELETE ON APPROVAL_AUDIT_CHAIN_HEAD",
    "RAISE(ABORT"
  ]
});

const REQUIRED_TRIGGER_TABLES = Object.freeze({
  approval_audit_chain_validate_append: "approval_audit_chain_entries",
  approval_audit_chain_advance_head: "approval_audit_chain_entries",
  approval_audit_chain_reject_update: "approval_audit_chain_entries",
  approval_audit_chain_reject_delete: "approval_audit_chain_entries",
  approval_audit_chain_head_validate_advance: "approval_audit_chain_head",
  approval_audit_chain_head_reject_delete: "approval_audit_chain_head"
});

async function readRows(db, sql) {
  const result = await db.prepare(sql).all();
  if (!result || result.success === false || !Array.isArray(result.results)) throw new Error("READINESS_QUERY_INVALID_RESULT");
  return result.results;
}

export async function checkApprovalAuditChainReadiness(db, { chainEnabled = false } = {}) {
  const checks = [];
  const add = (name, passed, detail) => checks.push({ name, passed: Boolean(passed), detail });

  if (!db || typeof db.prepare !== "function") {
    add("d1_binding", false, "D1 binding DB is unavailable");
    add("audit_chain_disabled", chainEnabled !== true, "Audit Chain must remain disabled during preflight");
    return { success: true, ready: false, activationAllowed: false, checks };
  }

  add("d1_binding", true, "D1 binding DB is available");
  add("audit_chain_disabled", chainEnabled !== true,
    chainEnabled === true ? "APPROVAL_AUDIT_CHAIN_ENABLED is true; preflight must run with it disabled" : "Audit Chain activation flag is not enabled");

  try {
    const ping = await db.prepare("SELECT 1 AS ok").first();
    if (!ping || ping.ok !== 1) {
      add("database_connectivity", false, "D1 connectivity query returned an invalid result");
      return { success: true, ready: false, activationAllowed: false, checks };
    }
    add("database_connectivity", true, "D1 answered SELECT 1 with the expected result");
  } catch {
    add("database_connectivity", false, "D1 connectivity check failed");
    return { success: true, ready: false, activationAllowed: false, checks };
  }

  let objects;
  try {
    objects = await readRows(db,
      "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type IN ('table','index','trigger')");
  } catch {
    add("schema_catalog", false, "Could not inspect SQLite schema catalog");
    return { success: true, ready: false, activationAllowed: false, checks };
  }

  if (!objects.every(item => item && typeof item.type === "string" && typeof item.name === "string" && typeof item.tbl_name === "string")) {
    add("schema_catalog", false, "SQLite schema catalog contains malformed entries");
    return { success: true, ready: false, activationAllowed: false, checks };
  }
  add("schema_catalog", true, "SQLite schema catalog is readable");

  try {
    const applied = await readRows(db,
      "SELECT name FROM d1_migrations WHERE name IN ('0007_approval_gateway.sql','0008_patch_bound_approvals.sql','0009_approval_audit_hash_chain.sql','0010_protect_approval_audit_chain_head.sql')");
    const appliedNames = new Set(applied.map(item => item.name));
    const missing = REQUIRED_MIGRATIONS.filter(name => !appliedNames.has(name));
    const duplicates = REQUIRED_MIGRATIONS.filter(name => applied.filter(item => item.name === name).length !== 1 && appliedNames.has(name));
    const passed = missing.length === 0 && duplicates.length === 0;
    const details = [];
    if (missing.length) details.push("D1 migration ledger is missing: " + missing.join(", "));
    if (duplicates.length) details.push("D1 migration ledger contains duplicate records: " + duplicates.join(", "));
    add("migration_provenance", passed,
      passed ? "D1 migration ledger records each required migration 0007-0010 exactly once" : details.join("; "));
  } catch {
    add("migration_provenance", false, "D1 migration ledger is unavailable; schema shape alone does not prove migration application");
  }

  for (const [table, required] of Object.entries(REQUIRED_COLUMNS)) {
    const exists = objects.some(item => item.type === "table" && item.name === table);
    if (!exists) {
      add("table:" + table, false, "Required table is missing; apply migrations in order");
      continue;
    }
    try {
      const columns = await readRows(db, 'PRAGMA table_info("' + table + '")');
      const available = new Map(columns.map(column => [column.name, column]));
      const missing = required.filter(column => !available.has(column));
      const malformed = Object.entries(REQUIRED_COLUMN_SHAPES[table] || {}).filter(([name, shape]) => {
        const actual = available.get(name);
        return !actual || Object.entries(shape).some(([key, value]) =>
          key === "type" ? String(actual[key] || "").toUpperCase() !== value : Number(actual[key]) !== value
        );
      }).map(([name]) => name);
      const passed = missing.length === 0 && malformed.length === 0;
      const details = [];
      if (missing.length) details.push("Missing columns: " + missing.join(", "));
      if (malformed.length) details.push("Incorrect type, nullability, or primary-key definition: " + malformed.join(", "));
      add("columns:" + table, passed,
        passed ? "All required columns and chain-critical storage constraints are valid" : details.join("; "));
    } catch {
      add("columns:" + table, false, "Could not inspect table columns");
    }
  }

  // The migration requires audit_id to be globally unique. A same-named
  // non-unique or partial index is not sufficient to prevent duplicate links.
  try {
    const indexes = await readRows(db, 'PRAGMA index_list("approval_audit_chain_entries")');
    let uniqueAuditId = false;
    for (const index of indexes) {
      if (!index || Number(index.unique) !== 1 || Number(index.partial || 0) !== 0 || typeof index.name !== "string") continue;
      const safeName = index.name.replace(/"/g, '""');
      const columns = await readRows(db, 'PRAGMA index_info("' + safeName + '")');
      if (columns.length === 1 && columns[0]?.name === "audit_id") {
        uniqueAuditId = true;
        break;
      }
    }
    add("constraint:approval_audit_chain_entries.audit_id_unique", uniqueAuditId,
      uniqueAuditId ? "audit_id has a complete single-column UNIQUE constraint" :
        "audit_id must have a non-partial single-column UNIQUE constraint");
  } catch {
    add("constraint:approval_audit_chain_entries.audit_id_unique", false,
      "Could not verify the audit_id uniqueness constraint");
  }

  for (const trigger of REQUIRED_TRIGGERS) {
    const expectedTable = REQUIRED_TRIGGER_TABLES[trigger];
    const object = objects.find(item => item.type === "trigger" && item.name === trigger && item.tbl_name === expectedTable);
    const normalizedSql = typeof object?.sql === "string" ? object.sql.toUpperCase().replace(/\s+/g, " ") : "";
    const guardsValid = REQUIRED_TRIGGER_GUARDS[trigger].every(fragment => normalizedSql.includes(fragment));
    const present = Boolean(object && guardsValid);
    add("trigger:" + trigger, present, present
      ? "Required database guard definition is attached to " + expectedTable
      : "Required database guard is missing, altered, or attached to the wrong table");
  }
  for (const [index, expected] of Object.entries(REQUIRED_INDEXES)) {
    const object = objects.find(item => item.type === "index" && item.name === index &&
      item.tbl_name === expected.table);
    const normalizedSql = typeof object?.sql === "string"
      ? object.sql.toUpperCase().replace(/["\x60\[\]]/g, "").replace(/\s+/g, " ")
      : "";
    const expectedDefinition = new RegExp(
      "ON\\s+" + expected.table.toUpperCase() + "\\s*\\(\\s*" +
      expected.columns.map(column => column.toUpperCase()).join("\\s*,\\s*") +
      "\\s*\\)"
    );
    const present = Boolean(object && expectedDefinition.test(normalizedSql));
    add("index:" + index, present, present
      ? "Required index columns and order match " + expected.table
      : "Required index is missing, altered, or has incorrect table/column order");
  }

  try {
    const head = await db.prepare("SELECT id, sequence, head_hash FROM approval_audit_chain_head WHERE id='global'").first();
    const headCount = await db.prepare("SELECT COUNT(*) AS count FROM approval_audit_chain_head").first();
    const entryCount = await db.prepare("SELECT COUNT(*) AS count FROM approval_audit_chain_entries").first();
    const genesis = "0".repeat(64);
    const valid = Boolean(
      head && head.id === "global" && Number(head.sequence) === 0 && head.head_hash === genesis &&
      headCount && Number(headCount.count) === 1 &&
      entryCount && Number(entryCount.count) === 0
    );
    add("chain_genesis", valid, valid
      ? "Exactly one global genesis head exists and the chain has no entries"
      : "Expected exactly one global genesis head at sequence 0 and zero chain entries; do not auto-repair");
  } catch {
    add("chain_genesis", false, "Could not verify the complete empty-chain genesis state");
  }

  const ready = checks.every(check => check.passed);
  return {
    success: true,
    ready,
    activationAllowed: false,
    checks,
    note: "Schema readiness is not activation authorization. Activation remains blocked pending verified migration provenance, retrievable backup evidence, Cloudflare target identity, full chain integrity verification, exact-commit CI, and independent human approval."
  };
}
