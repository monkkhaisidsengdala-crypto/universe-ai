import test from "node:test";
import assert from "node:assert/strict";
import { checkApprovalAuditChainReadiness } from "../approval-audit-readiness-core.js";

const columns = {
  approval_requests: ["id","scope","resource","reason","status","created_at","expires_at","reviewed_at","review_nonce","patch_sha256","base_commit_sha","target_branch","files_json"],
  approval_audit_log: ["id","request_id","event","actor","details_json","created_at"],
  approval_audit_chain_head: ["id","sequence","head_hash"],
  approval_audit_chain_entries: ["sequence","audit_id","previous_hash","entry_hash","canonical_json","created_at"]
};
const triggers = ["approval_audit_chain_validate_append","approval_audit_chain_advance_head","approval_audit_chain_reject_update","approval_audit_chain_reject_delete","approval_audit_chain_head_validate_advance","approval_audit_chain_head_reject_delete"];
const indexes = ["idx_approval_requests_status_created","idx_approval_audit_request_created","idx_approval_patch_digest","idx_approval_audit_chain_audit_id"];
const indexTables = {
  idx_approval_requests_status_created: "approval_requests",
  idx_approval_audit_request_created: "approval_audit_log",
  idx_approval_patch_digest: "approval_requests",
  idx_approval_audit_chain_audit_id: "approval_audit_chain_entries"
};
const indexSql = {
  idx_approval_requests_status_created: "CREATE INDEX idx_approval_requests_status_created ON approval_requests(status, created_at DESC)",
  idx_approval_audit_request_created: "CREATE INDEX idx_approval_audit_request_created ON approval_audit_log(request_id, created_at DESC)",
  idx_approval_patch_digest: "CREATE INDEX idx_approval_patch_digest ON approval_requests(patch_sha256, base_commit_sha)",
  idx_approval_audit_chain_audit_id: "CREATE INDEX idx_approval_audit_chain_audit_id ON approval_audit_chain_entries(audit_id)"
};
const columnShapes = {
  approval_audit_chain_head: {
    id: { type: "TEXT", notnull: 0, pk: 1 },
    sequence: { type: "INTEGER", notnull: 1, pk: 0 },
    head_hash: { type: "TEXT", notnull: 1, pk: 0 }
  },
  approval_audit_chain_entries: {
    sequence: { type: "INTEGER", notnull: 0, pk: 1 },
    audit_id: { type: "TEXT", notnull: 1, pk: 0 },
    previous_hash: { type: "TEXT", notnull: 1, pk: 0 },
    entry_hash: { type: "TEXT", notnull: 1, pk: 0 },
    canonical_json: { type: "TEXT", notnull: 1, pk: 0 },
    created_at: { type: "TEXT", notnull: 1, pk: 0 }
  }
};
const triggerSql = {
  approval_audit_chain_validate_append: "BEFORE INSERT ON approval_audit_chain_entries WHEN NOT EXISTS (SELECT 1 FROM approval_audit_chain_head WHERE sequence = NEW.sequence - 1 AND head_hash = NEW.previous_hash) BEGIN SELECT RAISE(ABORT, 'conflict'); END",
  approval_audit_chain_advance_head: "AFTER INSERT ON approval_audit_chain_entries BEGIN UPDATE approval_audit_chain_head SET sequence = NEW.sequence, head_hash = NEW.entry_hash; END",
  approval_audit_chain_reject_update: "BEFORE UPDATE ON approval_audit_chain_entries BEGIN SELECT RAISE(ABORT, 'append only'); END",
  approval_audit_chain_reject_delete: "BEFORE DELETE ON approval_audit_chain_entries BEGIN SELECT RAISE(ABORT, 'append only'); END",
  approval_audit_chain_head_validate_advance: "BEFORE UPDATE ON approval_audit_chain_head WHEN NOT EXISTS (SELECT 1 FROM approval_audit_chain_entries WHERE sequence = NEW.sequence AND sequence = OLD.sequence + 1 AND entry_hash = NEW.head_hash AND previous_hash = OLD.head_hash) BEGIN SELECT RAISE(ABORT, 'invalid advance'); END",
  approval_audit_chain_head_reject_delete: "BEFORE DELETE ON approval_audit_chain_head BEGIN SELECT RAISE(ABORT, 'immutable'); END"
};
const triggerTables = {
  approval_audit_chain_validate_append: "approval_audit_chain_entries",
  approval_audit_chain_advance_head: "approval_audit_chain_entries",
  approval_audit_chain_reject_update: "approval_audit_chain_entries",
  approval_audit_chain_reject_delete: "approval_audit_chain_entries",
  approval_audit_chain_head_validate_advance: "approval_audit_chain_head",
  approval_audit_chain_head_reject_delete: "approval_audit_chain_head"
};

function makeDb({ missing = [], sequence = 0, headHash = "0".repeat(64), offline = false, pingResult = { ok: 1 }, headCount = 1, entryCount = 0, duplicateMigration = null, uniqueAuditId = true } = {}) {
  return {
    prepare(sql) {
      if (offline) throw new Error("offline");
      if (sql === "SELECT 1 AS ok") return { first: async () => pingResult };
      if (sql.includes("sqlite_master")) {
        const rows = [];
        for (const table of [...Object.keys(columns), "d1_migrations"]) if (!missing.includes("table:" + table)) rows.push({type:"table",name:table,tbl_name:table});
        for (const name of triggers) if (!missing.includes("trigger:" + name)) rows.push({type:"trigger",name,tbl_name:triggerTables[name],sql:triggerSql[name]});
        for (const name of indexes) if (!missing.includes("index:" + name)) rows.push({type:"index",name,tbl_name:indexTables[name],sql:indexSql[name]});
        return { all: async () => ({ results: rows }) };
      }
      if (sql === 'PRAGMA index_list("approval_audit_chain_entries")') {
        return { all: async () => ({ results: uniqueAuditId ? [{ name: "sqlite_autoindex_approval_audit_chain_entries_2", unique: 1, partial: 0 }] : [{ name: "idx_approval_audit_chain_audit_id", unique: 0, partial: 0 }] }) };
      }
      if (sql.startsWith("PRAGMA index_info(")) {
        return { all: async () => ({ results: [{ seqno: 0, cid: 1, name: "audit_id" }] }) };
      }
      if (sql.startsWith("PRAGMA table_info")) {
        const table = sql.match(/"([^"]+)"/)?.[1];
        const values = (columns[table] || []).filter(name => !missing.includes("column:" + table + ":" + name));
        return { all: async () => ({ results: values.map(name => ({
          name,
          ...(columnShapes[table]?.[name] || { type: "TEXT", notnull: 0, pk: 0 })
        })) }) };
      }
      if (sql.includes("FROM d1_migrations")) {
        if (missing.includes("table:d1_migrations")) throw new Error("migration ledger missing");
        return { all: async () => {
          const names = ["0007_approval_gateway.sql","0008_patch_bound_approvals.sql","0009_approval_audit_hash_chain.sql","0010_protect_approval_audit_chain_head.sql"].filter(name => !missing.includes("migration:" + name));
          if (duplicateMigration && names.includes(duplicateMigration)) names.push(duplicateMigration);
          return { results: names.map(name => ({name})) };
        } };
      }
      if (sql.includes("COUNT(*) AS count FROM approval_audit_chain_head")) {
        return { first: async () => ({count:headCount}) };
      }
      if (sql.includes("COUNT(*) AS count FROM approval_audit_chain_entries")) {
        return { first: async () => ({count:entryCount}) };
      }
      if (sql.includes("approval_audit_chain_head")) {
        return { first: async () => missing.includes("chain:head") ? null : ({id:"global",sequence,head_hash:headHash}) };
      }
      throw new Error("unexpected query: " + sql);
    }
  };
}


test("readiness rejects a required index with altered column order", async () => {
  const db = makeDb();
  const originalPrepare = db.prepare.bind(db);
  db.prepare = sql => {
    const statement = originalPrepare(sql);
    if (!sql.includes("sqlite_master")) return statement;
    return {
      all: async () => {
        const result = await statement.all();
        return { results: result.results.map(item =>
          item.type === "index" && item.name === "idx_approval_patch_digest"
            ? { ...item, sql: "CREATE INDEX idx_approval_patch_digest ON approval_requests(base_commit_sha, patch_sha256)" }
            : item
        ) };
      }
    };
  };
  const result = await checkApprovalAuditChainReadiness(db);
  assert.equal(result.ready, false);
  assert.equal(result.activationAllowed, false);
  assert.ok(result.checks.some(check => check.name === "index:idx_approval_patch_digest" && !check.passed));
});

test("readiness passes only when migrations 0007-0010 schema and genesis guards exist", async () => {
  const result = await checkApprovalAuditChainReadiness(makeDb());
  assert.equal(result.ready, true);
  assert.equal(result.activationAllowed, false);
  assert.ok(result.checks.every(check => check.passed));
});



test("readiness rejects inverted fail-closed trigger predicates", async () => {
  for (const [triggerName, checkName] of [
    ["approval_audit_chain_validate_append", "trigger:approval_audit_chain_validate_append"],
    ["approval_audit_chain_head_validate_advance", "trigger:approval_audit_chain_head_validate_advance"]
  ]) {
    const db = makeDb();
    const originalPrepare = db.prepare.bind(db);
    db.prepare = sql => {
      const statement = originalPrepare(sql);
      if (!sql.includes("sqlite_master")) return statement;
      return {
        all: async () => {
          const result = await statement.all();
          return { results: result.results.map(item =>
            item.type === "trigger" && item.name === triggerName
              ? { ...item, sql: item.sql.replace("WHEN NOT EXISTS", "WHEN EXISTS") }
              : item
          ) };
        }
      };
    };
    const result = await checkApprovalAuditChainReadiness(db);
    assert.equal(result.ready, false);
    assert.equal(result.activationAllowed, false);
    assert.ok(result.checks.some(check => check.name === checkName && !check.passed));
  }
});

test("readiness rejects a required trigger whose SQL guard has been altered", async () => {
  const db = makeDb();
  const originalPrepare = db.prepare.bind(db);
  db.prepare = sql => {
    const statement = originalPrepare(sql);
    if (!sql.includes("sqlite_master")) return statement;
    return {
      all: async () => {
        const result = await statement.all();
        return { results: result.results.map(item =>
          item.type === "trigger" && item.name === "approval_audit_chain_reject_delete"
            ? { ...item, sql: "CREATE TRIGGER approval_audit_chain_reject_delete AFTER DELETE ON approval_audit_chain_entries BEGIN SELECT 1; END" }
            : item
        ) };
      }
    };
  };
  const result = await checkApprovalAuditChainReadiness(db);
  assert.equal(result.ready, false);
  assert.equal(result.activationAllowed, false);
  assert.ok(result.checks.some(check =>
    check.name === "trigger:approval_audit_chain_reject_delete" && !check.passed
  ));
});

test("readiness rejects a missing or non-unique audit_id constraint", async () => {
  const result = await checkApprovalAuditChainReadiness(makeDb({ uniqueAuditId: false }));
  assert.equal(result.ready, false);
  assert.equal(result.activationAllowed, false);
  assert.ok(result.checks.some(check =>
    check.name === "constraint:approval_audit_chain_entries.audit_id_unique" && !check.passed
  ));
});

test("readiness fails closed when D1 binding is missing", async () => {
  const result = await checkApprovalAuditChainReadiness(null);
  assert.equal(result.ready, false);
  assert.equal(result.activationAllowed, false);
  assert.ok(result.checks.some(check => check.name === "d1_binding" && !check.passed));
});

test("readiness fails closed when activation flag is already enabled", async () => {
  const result = await checkApprovalAuditChainReadiness(makeDb(), {chainEnabled:true});
  assert.equal(result.ready, false);
  assert.ok(result.checks.some(check => check.name === "audit_chain_disabled" && !check.passed));
});

test("readiness detects missing migration 0008 columns and 0009 triggers", async () => {
  const result = await checkApprovalAuditChainReadiness(makeDb({
    missing:["column:approval_requests:patch_sha256","trigger:approval_audit_chain_reject_delete"]
  }));
  assert.equal(result.ready, false);
  assert.ok(result.checks.some(check => check.name === "columns:approval_requests" && !check.passed));
  assert.ok(result.checks.some(check => check.name === "trigger:approval_audit_chain_reject_delete" && !check.passed));
});

test("readiness rejects missing chain tables, indexes and malformed genesis", async () => {
  const missing = await checkApprovalAuditChainReadiness(makeDb({missing:["table:approval_audit_chain_entries","index:idx_approval_patch_digest"]}));
  assert.equal(missing.ready, false);
  const badHead = await checkApprovalAuditChainReadiness(makeDb({sequence:2,headHash:"a".repeat(64)}));
  assert.equal(badHead.ready, false);
  assert.ok(badHead.checks.some(check => check.name === "chain_genesis" && !check.passed));
});

test("readiness fails closed when migration provenance is missing", async () => {
  const result = await checkApprovalAuditChainReadiness(makeDb({missing:["migration:0008_patch_bound_approvals.sql"]}));
  assert.equal(result.ready, false);
  assert.ok(result.checks.some(check => check.name === "migration_provenance" && !check.passed));
});

test("readiness fails closed when the D1 migration ledger table is absent", async () => {
  const result = await checkApprovalAuditChainReadiness(makeDb({missing:["table:d1_migrations"]}));
  assert.equal(result.ready, false);
  assert.ok(result.checks.some(check => check.name === "migration_provenance" && !check.passed));
  assert.equal(result.activationAllowed, false);
});

test("readiness fails closed when D1 is unreachable", async () => {
  const result = await checkApprovalAuditChainReadiness(makeDb({offline:true}));
  assert.equal(result.ready, false);
  assert.ok(result.checks.some(check => check.name === "database_connectivity" && !check.passed));
});


test("readiness is strictly read-only and issues only SELECT or PRAGMA statements", async () => {
  const statements = [];
  const db = makeDb();
  const observedDb = {
    prepare(sql) {
      statements.push(sql);
      return db.prepare(sql);
    }
  };
  const result = await checkApprovalAuditChainReadiness(observedDb);
  assert.equal(result.ready, true);
  assert.ok(statements.length > 0);
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\b/i.test(sql.trim())), statements.join("\\n"));
});


test("readiness rejects unsuccessful D1 query results even when rows are returned", async () => {
  for (const [sqlMatch, checkName] of [
    ["sqlite_master", "schema_catalog"],
    ["FROM d1_migrations", "migration_provenance"]
  ]) {
    const base = makeDb();
    const originalPrepare = base.prepare.bind(base);
    base.prepare = sql => {
      const statement = originalPrepare(sql);
      if (!sql.includes(sqlMatch) || typeof statement.all !== "function") return statement;
      return {
        all: async () => {
          const result = await statement.all();
          return { ...result, success: false };
        }
      };
    };
    const result = await checkApprovalAuditChainReadiness(base);
    assert.equal(result.ready, false);
    assert.equal(result.activationAllowed, false);
    assert.ok(result.checks.some(check => check.name === checkName && !check.passed));
  }
});

test("readiness fails closed when the global genesis head is absent", async () => {
  const result = await checkApprovalAuditChainReadiness(makeDb({missing:["chain:head"]}));
  assert.equal(result.ready, false);
  assert.ok(result.checks.some(check => check.name === "chain_genesis" && !check.passed));
});

test("readiness fails closed when schema catalog result is malformed", async () => {
  for (const results of [null, [null], [{type:"table"}]]) {
    const db = {
      prepare(sql) {
        if (sql === "SELECT 1 AS ok") return {first:async()=>({ok:1})};
        if (sql.includes("sqlite_master")) return {all:async()=>({results})};
        throw new Error("unexpected query: " + sql);
      }
    };
    const result = await checkApprovalAuditChainReadiness(db);
    assert.equal(result.ready, false);
    assert.ok(result.checks.some(check => check.name === "schema_catalog" && !check.passed));
    assert.equal(result.activationAllowed, false);
  }
});


test("readiness fails closed when D1 connectivity query returns no row or an unexpected value", async () => {
  for (const pingResult of [null, {}, { ok: 0 }, { ok: "1" }]) {
    const result = await checkApprovalAuditChainReadiness(makeDb({ pingResult }));
    assert.equal(result.ready, false);
    assert.equal(result.activationAllowed, false);
    assert.ok(result.checks.some(check => check.name === "database_connectivity" && !check.passed));
  }
});


test("readiness rejects duplicate chain heads and non-empty entries at genesis", async () => {
  for (const options of [{headCount:2},{entryCount:1}]) {
    const result = await checkApprovalAuditChainReadiness(makeDb(options));
    assert.equal(result.ready, false);
    assert.equal(result.activationAllowed, false);
    assert.ok(result.checks.some(check => check.name === "chain_genesis" && !check.passed));
  }
});


test("readiness rejects required indexes or triggers attached to the wrong table", async () => {
  for (const [objectName, objectType, checkName] of [
    ["idx_approval_audit_chain_audit_id", "index", "index:idx_approval_audit_chain_audit_id"],
    ["approval_audit_chain_head_validate_advance", "trigger", "trigger:approval_audit_chain_head_validate_advance"]
  ]) {
    const db = makeDb();
    const originalPrepare = db.prepare.bind(db);
    db.prepare = sql => {
      const statement = originalPrepare(sql);
      if (!sql.includes("sqlite_master")) return statement;
      return {
        all: async () => {
          const result = await statement.all();
          return { results: result.results.map(item =>
            item.type === objectType && item.name === objectName
              ? { ...item, tbl_name: "approval_requests" }
              : item
          ) };
        }
      };
    };
    const result = await checkApprovalAuditChainReadiness(db);
    assert.equal(result.ready, false);
    assert.ok(result.checks.some(check => check.name === checkName && !check.passed));
  }
});

test("readiness does not accept a same-named table as a required index", async () => {
  const db = makeDb();
  const originalPrepare = db.prepare.bind(db);
  db.prepare = sql => {
    const statement = originalPrepare(sql);
    if (!sql.includes("sqlite_master")) return statement;
    return {
      all: async () => {
        const result = await statement.all();
        return { results: result.results.map(item =>
          item.type === "index" && item.name === "idx_approval_patch_digest"
            ? { type: "table", name: item.name, tbl_name: "approval_requests" }
            : item
        ) };
      }
    };
  };
  const result = await checkApprovalAuditChainReadiness(db);
  assert.equal(result.ready, false);
  assert.ok(result.checks.some(check => check.name === "index:idx_approval_patch_digest" && !check.passed));
});


test("readiness rejects incorrect chain-critical column types and primary keys", async () => {
  const db = makeDb();
  const originalPrepare = db.prepare.bind(db);
  db.prepare = sql => {
    const statement = originalPrepare(sql);
    if (sql !== 'PRAGMA table_info("approval_audit_chain_head")') return statement;
    return {
      all: async () => {
        const result = await statement.all();
        return { results: result.results.map(column =>
          column.name === "sequence" ? { ...column, type: "TEXT" } : column
        ) };
      }
    };
  };
  const result = await checkApprovalAuditChainReadiness(db);
  assert.equal(result.ready, false);
  assert.equal(result.activationAllowed, false);
  assert.ok(result.checks.some(check => check.name === "columns:approval_audit_chain_head" && !check.passed));
});


test("readiness rejects duplicate records for a required migration", async () => {
  const result = await checkApprovalAuditChainReadiness(makeDb({
    duplicateMigration: "0009_approval_audit_hash_chain.sql"
  }));
  assert.equal(result.ready, false);
  assert.equal(result.activationAllowed, false);
  assert.ok(result.checks.some(check =>
    check.name === "migration_provenance" && !check.passed &&
    check.detail.includes("duplicate")
  ));
});
