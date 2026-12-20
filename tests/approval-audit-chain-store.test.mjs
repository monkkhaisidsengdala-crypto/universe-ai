import test from "node:test";
import assert from "node:assert/strict";
import {prepareApprovalAuditChainAppend,verifyApprovalAuditChainRows} from "../approval-audit-chain-store.js";
import {APPROVAL_AUDIT_CHAIN_GENESIS} from "../approval-audit-chain-core.js";

function makeDb(sequence=0,headHash=APPROVAL_AUDIT_CHAIN_GENESIS) {
  const state={sequence,head_hash:headHash};
  return {
    state,
    prepare(sql) {
      if(sql.startsWith("SELECT sequence"))return {first:async()=>({sequence:state.sequence,head_hash:state.head_hash})};
      return {bind(...values){return {sql,values};}};
    }
  };
}
const record=(id,event="requested")=>({
  id,requestId:"request-1",event,actor:"authorized_reviewer",
  detailsJson:JSON.stringify({scope:"github.repository.write",reason:"reviewed"}),
  createdAt:"2026-12-20T12:00:00.000Z"
});

test("D1 audit append prepares a canonical entry against the current head",async()=>{
  const db=makeDb();
  const result=await prepareApprovalAuditChainAppend(db,record("audit-1"));
  assert.equal(result.entry.sequence,1);
  assert.equal(result.entry.previousHash,APPROVAL_AUDIT_CHAIN_GENESIS);
  assert.match(result.entry.entryHash,/^[a-f0-9]{64}$/);
  assert.match(result.statement.sql,/INSERT INTO approval_audit_chain_entries/);
  assert.equal(result.statement.values[0],1);
  assert.equal(result.statement.values[1],"audit-1");
  assert.equal(JSON.parse(result.statement.values[4]).id,"audit-1");
});

test("D1 audit append advances sequentially when the caller supplies the committed head",async()=>{
  const db=makeDb();
  const first=await prepareApprovalAuditChainAppend(db,record("audit-1"));
  db.state.sequence=1;
  db.state.head_hash=first.entry.entryHash;
  const second=await prepareApprovalAuditChainAppend(db,record("audit-2","approved"));
  assert.equal(second.entry.sequence,2);
  assert.equal(second.entry.previousHash,first.entry.entryHash);
});

test("D1 audit append rejects missing or malformed chain heads",async()=>{
  const missing={prepare(){return {first:async()=>null};}};
  await assert.rejects(()=>prepareApprovalAuditChainAppend(missing,record("audit-1")),/HEAD_MISSING/);
  const malformed={prepare(){return {first:async()=>({sequence:0,head_hash:"bad"})};}};
  await assert.rejects(()=>prepareApprovalAuditChainAppend(malformed,record("audit-1")),/HEAD_INVALID/);
});

test("D1 audit append rejects malformed audit records before writing",async()=>{
  const db=makeDb();
  await assert.rejects(()=>prepareApprovalAuditChainAppend(db,{...record("audit-1"),detailsJson:"not-json"}),/INVALID_AUDIT_DETAILS/);
});

test("D1 chain row verification checks row bindings and the retained head",async()=>{
  const first=await prepareApprovalAuditChainAppend(makeDb(),record("audit-1"));
  const second=await prepareApprovalAuditChainAppend(makeDb(1,first.entry.entryHash),record("audit-2","approved"));
  const rows=[first,second].map(({entry})=>({
    sequence:entry.sequence,audit_id:entry.id,previous_hash:entry.previousHash,
    entry_hash:entry.entryHash,canonical_json:entry.canonicalJson,created_at:entry.createdAt,
    linked_audit_id:entry.id,linked_request_id:entry.requestId,linked_event:entry.event,
    linked_actor:entry.actor,linked_details_json:entry.detailsJson,linked_created_at:entry.createdAt
  }));
  const verified=await verifyApprovalAuditChainRows(rows,{sequence:2,head_hash:second.entry.entryHash});
  assert.equal(verified.success,true);
  assert.equal(verified.checked,2);
  const tampered=await verifyApprovalAuditChainRows(rows,{sequence:2,head_hash:"f".repeat(64)});
  assert.equal(tampered.valid,false);
  assert.equal(tampered.error,"AUDIT_CHAIN_HEAD_MISMATCH");
});

test("D1 chain row verification detects edits to the legacy audit log",async()=>{
  const entry=await prepareApprovalAuditChainAppend(makeDb(),record("audit-1"));
  const row={sequence:1,audit_id:entry.entry.id,previous_hash:entry.entry.previousHash,
    entry_hash:entry.entry.entryHash,canonical_json:entry.entry.canonicalJson,created_at:entry.entry.createdAt,
    linked_audit_id:entry.entry.id,linked_request_id:entry.entry.requestId,linked_event:"rejected",
    linked_actor:entry.entry.actor,linked_details_json:entry.entry.detailsJson,linked_created_at:entry.entry.createdAt};
  const result=await verifyApprovalAuditChainRows([row],{sequence:1,head_hash:entry.entry.entryHash});
  assert.equal(result.valid,false);
  assert.equal(result.error,"AUDIT_CHAIN_LEGACY_LOG_MISMATCH");
});

test("D1 chain row verification fails closed on mismatched stored columns",async()=>{
  const entry=await prepareApprovalAuditChainAppend(makeDb(),record("audit-1"));
  const row={sequence:1,audit_id:"different-id",previous_hash:entry.entry.previousHash,
    entry_hash:entry.entry.entryHash,canonical_json:entry.entry.canonicalJson,created_at:entry.entry.createdAt,
    linked_audit_id:entry.entry.id,linked_request_id:entry.entry.requestId,linked_event:entry.entry.event,
    linked_actor:entry.entry.actor,linked_details_json:entry.entry.detailsJson,linked_created_at:entry.entry.createdAt};
  const result=await verifyApprovalAuditChainRows([row],{sequence:1,head_hash:entry.entry.entryHash});
  assert.equal(result.valid,false);
  assert.equal(result.error,"AUDIT_CHAIN_ROW_MISMATCH");
});


test("D1 chain verification fails closed when the full history exceeds its bounded verification limit",async()=>{
  const result=await verifyApprovalAuditChainRows([],{sequence:10001,head_hash:"a".repeat(64)});
  assert.equal(result.valid,false);
  assert.equal(result.error,"APPROVAL_AUDIT_CHAIN_VERIFY_LIMIT_EXCEEDED");
  assert.equal(result.limit,10000);
});

test("D1 chain verification rejects missing retained entries before hashing",async()=>{
  const result=await verifyApprovalAuditChainRows([],{sequence:1,head_hash:"a".repeat(64)});
  assert.equal(result.valid,false);
  assert.equal(result.error,"APPROVAL_AUDIT_CHAIN_ENTRY_COUNT_MISMATCH");
});

test("D1 audit append rejects sequence overflow",async()=>{
  const db=makeDb(Number.MAX_SAFE_INTEGER,"a".repeat(64));
  await assert.rejects(()=>prepareApprovalAuditChainAppend(db,record("audit-overflow")),/SEQUENCE_EXHAUSTED/);
});
