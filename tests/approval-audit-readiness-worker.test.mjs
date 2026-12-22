import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker-standalone.js";

const columns = {
  approval_requests: ["id","scope","resource","reason","status","created_at","expires_at","reviewed_at","review_nonce","patch_sha256","base_commit_sha","target_branch","files_json"],
  approval_audit_log: ["id","request_id","event","actor","details_json","created_at"],
  approval_audit_chain_head: ["id","sequence","head_hash"],
  approval_audit_chain_entries: ["sequence","audit_id","previous_hash","entry_hash","canonical_json","created_at"]
};
const triggers = ["approval_audit_chain_validate_append","approval_audit_chain_advance_head","approval_audit_chain_reject_update","approval_audit_chain_reject_delete","approval_audit_chain_head_validate_advance","approval_audit_chain_head_reject_delete"];
const indexes = ["idx_approval_requests_status_created","idx_approval_audit_request_created","idx_approval_patch_digest","idx_approval_audit_chain_audit_id"];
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

function database({ headCount = 1, entryCount = 0 } = {}) {
  return {
    prepare(sql) {
      if (sql === "SELECT 1 AS ok") return { first: async () => ({ ok: 1 }) };
      if (sql.includes("sqlite_master")) return { all: async () => ({ results: [
        ...Object.keys(columns).map(name => ({ type: "table", name, tbl_name: name })),
        { type: "table", name: "d1_migrations", tbl_name: "d1_migrations" },
        ...triggers.map(name => ({ type: "trigger", name, tbl_name: triggerTables[name], sql: triggerSql[name] })),
        ...indexes.map(name => ({ type: "index", name, tbl_name: indexTables[name], sql: indexSql[name] }))
      ] }) };
      if (sql.startsWith("PRAGMA index_list")) return { all: async () => ({ results: [
        { seq: 0, name: "sqlite_autoindex_approval_audit_chain_entries_2", unique: 1, origin: "u", partial: 0 }
      ] }) };
      if (sql.startsWith("PRAGMA index_info")) return { all: async () => ({ results: [
        { seqno: 0, cid: 1, name: "audit_id" }
      ] }) };
      if (sql.startsWith("PRAGMA table_info")) {
        const table = sql.match(/"([^"]+)"/)?.[1];
        return { all: async () => ({ results: (columns[table] || []).map(name => ({
          name,
          ...(columnShapes[table]?.[name] || { type: "TEXT", notnull: 0, pk: 0 })
        })) }) };
      }
      if (sql.includes("FROM d1_migrations")) return { all: async () => ({ results:
        ["0007_approval_gateway.sql", "0008_patch_bound_approvals.sql", "0009_approval_audit_hash_chain.sql", "0010_protect_approval_audit_chain_head.sql"].map(name => ({ name }))
      }) };
      if (sql.includes("COUNT(*) AS count FROM approval_audit_chain_head")) {
        return { first: async () => ({ count: headCount }) };
      }
      if (sql.includes("COUNT(*) AS count FROM approval_audit_chain_entries")) {
        return { first: async () => ({ count: entryCount }) };
      }
      if (sql.includes("FROM approval_audit_chain_head WHERE id='global'")) {
        return { first: async () => ({ id: "global", sequence: 0, head_hash: "0".repeat(64) }) };
      }
      throw new Error("unexpected query " + sql);
    }
  };
}

test("GET readiness endpoint requires an authorized reviewer", async () => {
  const response = await worker.fetch(new Request("https://unit.test/api/approvals/readiness"), { DB: database(), APPROVAL_REVIEW_TOKEN: "test-review-token-0123456789-abcdef0123456789" });
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.json()).error, "UNAUTHORIZED");
});

test("GET readiness endpoint fails closed when reviewer token is not configured", async () => {
  const response = await worker.fetch(new Request("https://unit.test/api/approvals/readiness"), { DB: database() });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.json()).error, "APPROVAL_TOKEN_NOT_CONFIGURED");
});

test("GET readiness endpoint rejects a configured token below the minimum length", async () => {
  const response = await worker.fetch(new Request("https://unit.test/api/approvals/readiness", {
    headers: { Authorization: "Bearer short-token" }
  }), { DB: database(), APPROVAL_REVIEW_TOKEN: "short-token" });
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.json()).error, "UNAUTHORIZED");
});

test("GET readiness endpoint fails closed when the D1 binding is unavailable", async () => {
  const token = "test-review-token-0123456789-abcdef0123456789";
  const response = await worker.fetch(new Request("https://unit.test/api/approvals/readiness", {
    headers: { Authorization: "Bearer " + token }
  }), { APPROVAL_REVIEW_TOKEN: token });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(body.ready, false);
  assert.equal(body.activationAllowed, false);
  assert.ok(body.checks.some(check => check.name === "d1_binding" && !check.passed));
});

test("GET readiness endpoint returns ready without enabling the chain", async () => {
  const response = await worker.fetch(new Request("https://unit.test/api/approvals/readiness", { headers: { Authorization: "Bearer test-review-token-0123456789-abcdef0123456789" } }), { DB: database(), APPROVAL_REVIEW_TOKEN: "test-review-token-0123456789-abcdef0123456789" });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(body.ready, true);
  assert.equal(body.activationAllowed, false);
  assert.ok(body.checks.every(check => check.passed));
});

test("GET readiness endpoint returns 503 when the activation flag is enabled", async () => {
  const response = await worker.fetch(new Request("https://unit.test/api/approvals/readiness", { headers: { Authorization: "Bearer test-review-token-0123456789-abcdef0123456789" } }), {
    DB: database(), APPROVAL_REVIEW_TOKEN: "test-review-token-0123456789-abcdef0123456789", APPROVAL_AUDIT_CHAIN_ENABLED: "true"
  });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.ready, false);
  assert.ok(body.checks.some(check => check.name === "audit_chain_disabled" && !check.passed));
});

test("GET readiness endpoint fails closed when genesis has duplicate heads", async () => {
  const response = await worker.fetch(new Request("https://unit.test/api/approvals/readiness", { headers: { Authorization: "Bearer test-review-token-0123456789-abcdef0123456789" } }), {
    DB: database({ headCount: 2 }), APPROVAL_REVIEW_TOKEN: "test-review-token-0123456789-abcdef0123456789"
  });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.ready, false);
  assert.ok(body.checks.some(check => check.name === "chain_genesis" && !check.passed));
});

test("GET readiness endpoint fails closed when genesis already has chain entries", async () => {
  const response = await worker.fetch(new Request("https://unit.test/api/approvals/readiness", { headers: { Authorization: "Bearer test-review-token-0123456789-abcdef0123456789" } }), {
    DB: database({ entryCount: 1 }), APPROVAL_REVIEW_TOKEN: "test-review-token-0123456789-abcdef0123456789"
  });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.ready, false);
  assert.ok(body.checks.some(check => check.name === "chain_genesis" && !check.passed));
});
