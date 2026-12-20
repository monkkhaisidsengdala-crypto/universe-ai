import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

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
  assert.match(sql,/NEW\.previous_hash\s*=\s*OLD\.head_hash/i);
  assert.match(sql,/BEFORE DELETE ON approval_audit_chain_head/i);
  assert.match(sql,/approval_audit_chain_head_immutable/i);
});
