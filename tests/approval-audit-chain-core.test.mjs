import test from "node:test";
import assert from "node:assert/strict";
import {calculateApprovalAuditHash,verifyApprovalAuditChain,APPROVAL_AUDIT_CHAIN_GENESIS,MAX_APPROVAL_AUDIT_CHAIN_VERIFY_ENTRIES} from "../approval-audit-chain-core.js";

const makeEntry=(sequence,previousHash,overrides={})=>({
  sequence,previousHash,id:"audit-"+sequence,requestId:"request-1",
  event:sequence===1?"requested":"approved",actor:"reviewer",
  detailsJson:JSON.stringify({scope:"github.repository.write",sequence}),
  createdAt:"2026-12-20T00:00:00.000Z",...overrides
});
async function chain() {
  const first=makeEntry(1,APPROVAL_AUDIT_CHAIN_GENESIS);
  first.entryHash=await calculateApprovalAuditHash(first);
  const second=makeEntry(2,first.entryHash);
  second.entryHash=await calculateApprovalAuditHash(second);
  return [first,second];
}

test("approval audit chain verifies sequential entries and the expected head",async()=>{
  const entries=await chain();
  const result=await verifyApprovalAuditChain(entries,{expectedSequence:2,expectedHead:entries[1].entryHash});
  assert.equal(result.success,true);
  assert.equal(result.checked,2);
});

test("approval audit chain detects changed event content",async()=>{
  const entries=await chain();
  entries[0].actor="attacker";
  const result=await verifyApprovalAuditChain(entries);
  assert.equal(result.error,"AUDIT_ENTRY_HASH_MISMATCH");
  assert.equal(result.failedSequence,1);
});

test("approval audit chain detects deleted, reordered, and forked entries",async()=>{
  const entries=await chain();
  for(const candidate of [[entries[1]],[entries[1],entries[0]],[entries[0],{...entries[1],previousHash:"f".repeat(64)}]]) {
    const result=await verifyApprovalAuditChain(candidate);
    assert.equal(result.valid,false);
  }
});

test("approval audit chain checks retained head and sequence against truncation",async()=>{
  const entries=await chain();
  const result=await verifyApprovalAuditChain(entries.slice(0,1),{expectedSequence:2,expectedHead:entries[1].entryHash});
  assert.equal(result.error,"AUDIT_CHAIN_SEQUENCE_MISMATCH");
});

test("approval audit chain rejects malformed metadata and non-object details",async()=>{
  for(const entry of [
    makeEntry(1,APPROVAL_AUDIT_CHAIN_GENESIS,{detailsJson:"not-json"}),
    makeEntry(1,APPROVAL_AUDIT_CHAIN_GENESIS,{detailsJson:"[]"}),
    makeEntry(0,APPROVAL_AUDIT_CHAIN_GENESIS),
    makeEntry(1,"bad")
  ]) {
    await assert.rejects(()=>calculateApprovalAuditHash(entry));
  }
});

test("empty chain verifies only against the genesis head and zero sequence",async()=>{
  const result=await verifyApprovalAuditChain([],{expectedSequence:0,expectedHead:APPROVAL_AUDIT_CHAIN_GENESIS});
  assert.equal(result.success,true);
});

test("core verifier rejects oversized histories before hashing entries",async()=>{
  const entries=new Array(MAX_APPROVAL_AUDIT_CHAIN_VERIFY_ENTRIES+1);
  const result=await verifyApprovalAuditChain(entries);
  assert.equal(result.valid,false);
  assert.equal(result.error,"AUDIT_CHAIN_VERIFY_LIMIT_EXCEEDED");
  assert.equal(result.checked,0);
  assert.equal(result.limit,MAX_APPROVAL_AUDIT_CHAIN_VERIFY_ENTRIES);
});
