import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import {checkApprovalAuditChainReadiness} from "../approval-audit-readiness-core.js";

const migrationUrl=new URL("../migrations/0009_approval_audit_hash_chain.sql",import.meta.url);

test("approval audit chain migration seeds a deterministic genesis head",async()=>{
  const sql=await readFile(migrationUrl,"utf8");
  assert.match(sql,/approval_audit_chain_head/);
  assert.match(sql,/VALUES\s*\('global',\s*0,\s*lower\(hex\(zeroblob\(32\)\)\)\)/i);
});

test("approval audit chain migration requires sequential compare-and-append",async()=>{
  const sql=await readFile(migrationUrl,"utf8");
  assert.match(sql,/sequence\s*=\s*NEW\.sequence\s*-\s*1/i);
  assert.match(sql,/head_hash\s*=\s*NEW\.previous_hash/i);
  assert.match(sql,/RAISE\(ABORT,\s*'approval_audit_chain_head_conflict'\)/i);
  assert.match(sql,/AFTER INSERT ON approval_audit_chain_entries/i);
  assert.match(sql,/SET sequence = NEW\.sequence, head_hash = NEW\.entry_hash/i);
});

test("approval audit chain migration protects retained entries from ordinary mutation",async()=>{
  const sql=await readFile(migrationUrl,"utf8");
  assert.match(sql,/BEFORE UPDATE ON approval_audit_chain_entries/i);
  assert.match(sql,/BEFORE DELETE ON approval_audit_chain_entries/i);
  assert.match(sql,/approval_audit_chain_entries_are_append_only/);
});

test("approval audit chain migration preserves legacy audit rows and stages activation",async()=>{
  const sql=await readFile(migrationUrl,"utf8");
  assert.match(sql,/does not backfill legacy audit rows/i);
  assert.match(sql,/or activate Worker writes/i);
  assert.doesNotMatch(sql,/DROP TABLE\s+approval_audit_log/i);
});

test("approval audit chain head can only advance through a valid appended entry",async()=>{
  const sql=await readFile(new URL("../migrations/0010_protect_approval_audit_chain_head.sql",import.meta.url),"utf8");
  assert.match(sql,/BEFORE UPDATE ON approval_audit_chain_head/i);
  assert.match(sql,/sequence\s*=\s*NEW\.sequence/i);
  assert.match(sql,/sequence\s*=\s*OLD\.sequence\s*\+\s*1/i);
  assert.match(sql,/NEW\.head_hash/i);
  assert.match(sql,/previous_hash\s*=\s*OLD\.head_hash/i);
  assert.match(sql,/BEFORE DELETE ON approval_audit_chain_head/i);
  assert.match(sql,/approval_audit_chain_head_immutable/i);
});


test("approval audit chain migrations enforce append-only behavior in SQLite",async()=>{
  const migration0009=await readFile(migrationUrl,"utf8");
  const migration0010=await readFile(new URL("../migrations/0010_protect_approval_audit_chain_head.sql",import.meta.url),"utf8");
  const db=new DatabaseSync(":memory:");
  try {
    db.exec(migration0009);
    db.exec(migration0010);
    const genesis=db.prepare("SELECT sequence, head_hash FROM approval_audit_chain_head WHERE id='global'").get();
    assert.equal(genesis.sequence,0);
    const entry={
      id:"audit-entry-1",
      requestId:"request-1",
      event:"requested",
      actor:"reviewer",
      detailsJson:"{}",
      createdAt:"2026-12-20T00:00:00.000Z",
      sequence:1,
      previousHash:genesis.head_hash
    };
    const entryHash="a".repeat(64);
    db.prepare("INSERT INTO approval_audit_chain_entries (sequence,audit_id,previous_hash,entry_hash,canonical_json,created_at) VALUES (?,?,?,?,?,?)")
      .run(1,entry.id,entry.previousHash,entryHash,JSON.stringify(entry),entry.createdAt);
    const advanced=db.prepare("SELECT sequence, head_hash FROM approval_audit_chain_head WHERE id='global'").get();
    assert.equal(advanced.sequence,1);
    assert.equal(advanced.head_hash,entryHash);

    assert.throws(
      ()=>db.prepare("UPDATE approval_audit_chain_head SET sequence=9, head_hash=? WHERE id='global'").run("b".repeat(64)),
      /approval_audit_chain_head_advance_requires_entry/
    );
    assert.throws(
      ()=>db.prepare("DELETE FROM approval_audit_chain_head WHERE id='global'").run(),
      /approval_audit_chain_head_immutable/
    );
    assert.throws(
      ()=>db.prepare("UPDATE approval_audit_chain_entries SET entry_hash=? WHERE sequence=1").run("c".repeat(64)),
      /approval_audit_chain_entries_are_append_only/
    );
    assert.throws(
      ()=>db.prepare("DELETE FROM approval_audit_chain_entries WHERE sequence=1").run(),
      /approval_audit_chain_entries_are_append_only/
    );
    assert.throws(
      ()=>db.prepare("INSERT INTO approval_audit_chain_entries (sequence,audit_id,previous_hash,entry_hash,canonical_json,created_at) VALUES (?,?,?,?,?,?)")
        .run(3,"audit-entry-3",entryHash,"d".repeat(64),"{}",entry.createdAt),
      /approval_audit_chain_head_conflict/
    );
  } finally {
    db.close();
  }
});


test("approval audit chain migration rejects duplicate audit IDs",async()=>{
  const migration0009=await readFile(migrationUrl,"utf8");
  const db=new DatabaseSync(":memory:");
  try {
    db.exec(migration0009);
    const genesis=db.prepare("SELECT head_hash FROM approval_audit_chain_head WHERE id='global'").get();
    const insert=db.prepare("INSERT INTO approval_audit_chain_entries (sequence,audit_id,previous_hash,entry_hash,canonical_json,created_at) VALUES (?,?,?,?,?,?)");
    insert.run(1,"audit-entry-duplicate",genesis.head_hash,"a".repeat(64),"{}","2026-12-22T00:00:00.000Z");
    assert.throws(
      ()=>insert.run(2,"audit-entry-duplicate","a".repeat(64),"b".repeat(64),"{}","2026-12-22T00:00:01.000Z"),
      /UNIQUE constraint failed: approval_audit_chain_entries.audit_id/
    );
    const head=db.prepare("SELECT sequence, head_hash FROM approval_audit_chain_head WHERE id='global'").get();
    assert.equal(head.sequence,1);
    assert.equal(head.head_hash,"a".repeat(64));
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM approval_audit_chain_entries").get().count,1);
  } finally {
    db.close();
  }
});


test("readiness accepts trigger definitions created by the real 0009-0010 migrations",async()=>{
  const migration0007=await readFile(new URL("../migrations/0007_approval_gateway.sql",import.meta.url),"utf8");
  const migration0008=await readFile(new URL("../migrations/0008_patch_bound_approvals.sql",import.meta.url),"utf8");
  const migration0009=await readFile(migrationUrl,"utf8");
  const migration0010=await readFile(new URL("../migrations/0010_protect_approval_audit_chain_head.sql",import.meta.url),"utf8");
  const db=new DatabaseSync(":memory:");
  try {
    db.exec(migration0007);
    db.exec(migration0008);
    db.exec(migration0009);
    db.exec(migration0010);
    db.exec("CREATE TABLE d1_migrations (name TEXT NOT NULL)");
    const record=db.prepare("INSERT INTO d1_migrations (name) VALUES (?)");
    for (const name of [
      "0007_approval_gateway.sql",
      "0008_patch_bound_approvals.sql",
      "0009_approval_audit_hash_chain.sql",
      "0010_protect_approval_audit_chain_head.sql"
    ]) record.run(name);
    const d1 = {
      prepare(sql) {
        const statement=db.prepare(sql);
        return {
          first: async (...args)=>statement.get(...args) ?? null,
          all: async (...args)=>({results:statement.all(...args)})
        };
      }
    };
    const result=await checkApprovalAuditChainReadiness(d1);
    assert.equal(result.ready,true,JSON.stringify(result.checks.filter(check=>!check.passed)));
    assert.equal(result.activationAllowed,false);
    for (const name of [
      "approval_audit_chain_validate_append",
      "approval_audit_chain_advance_head",
      "approval_audit_chain_reject_update",
      "approval_audit_chain_reject_delete",
      "approval_audit_chain_head_validate_advance",
      "approval_audit_chain_head_reject_delete"
    ]) {
      assert.ok(result.checks.some(check=>check.name==="trigger:"+name && check.passed),name);
    }
  } finally {
    db.close();
  }
});
