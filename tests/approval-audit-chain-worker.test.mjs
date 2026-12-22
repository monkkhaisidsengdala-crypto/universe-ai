import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker-standalone.js";
import {prepareApprovalAuditChainAppend} from "../approval-audit-chain-store.js";
import {APPROVAL_AUDIT_CHAIN_GENESIS} from "../approval-audit-chain-core.js";

const token="r".repeat(40);
const request=(path,method="POST",body=null)=>new Request("https://example.test"+path,{
  method,headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},
  ...(body?{body:JSON.stringify(body)}:{})
});
const approvalBody={scope:"cloudflare.deploy",resource:"universe-ai",reason:"Review the requested deployment scope",expiresInHours:2};

test("approval request appends its audit row and hash-chain entry in one batch when explicitly enabled",async()=>{
  const statements=[];
  const db={
    prepare(sql){
      if(sql.startsWith("SELECT sequence"))return {first:async()=>({sequence:0,head_hash:APPROVAL_AUDIT_CHAIN_GENESIS})};
      return {bind(...values){return {sql,values};}};
    },
    async batch(items){statements.push(...items);return items.map(()=>({meta:{changes:1}}));}
  };
  const response=await worker.fetch(request("/api/approvals","POST",approvalBody),{
    DB:db,APPROVAL_REVIEW_TOKEN:token,APPROVAL_AUDIT_CHAIN_ENABLED:"true"
  });
  const body=await response.json();
  assert.equal(response.status,201);
  assert.equal(body.executionEnabled,false);
  assert.equal(body.actionExecuted,false);
  assert.equal(statements.length,3);
  assert.match(statements[1].sql,/INSERT INTO approval_audit_log .*created_at/);
  assert.match(statements[2].sql,/INSERT INTO approval_audit_chain_entries/);
  assert.match(statements[2].sql,/WHERE EXISTS \(SELECT 1 FROM approval_audit_log WHERE id=\?/);
  const auditValues=statements[1].values;
  const chainValues=statements[2].values;
  assert.equal(auditValues[0],chainValues[1]);
  assert.equal(auditValues[5],chainValues[5]);
  assert.equal(JSON.parse(chainValues[4]).id,auditValues[0]);
});

test("approval review appends the decision audit and chain entry atomically when enabled",async()=>{
  const statements=[];
  const pending={scope:"cloudflare.deploy",base_commit_sha:null,target_branch:null,patch_sha256:null,files_json:null};
  const db={
    prepare(sql){
      if(sql.startsWith("SELECT scope"))return {bind(){return {first:async()=>pending};}};
      if(sql.startsWith("SELECT sequence"))return {first:async()=>({sequence:0,head_hash:APPROVAL_AUDIT_CHAIN_GENESIS})};
      return {bind(...values){return {sql,values};}};
    },
    async batch(items){statements.push(...items);return items.map(()=>({meta:{changes:1}}));}
  };
  const response=await worker.fetch(request("/api/approvals/review","POST",{
    operation:"review",id:"approval-1",decision:"approve",reviewReason:"Reviewed deployment scope carefully"
  }),{DB:db,APPROVAL_REVIEW_TOKEN:token,APPROVAL_AUDIT_CHAIN_ENABLED:"true"});
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.status,"approved");
  assert.equal(body.executionEnabled,false);
  assert.equal(body.actionExecuted,false);
  assert.equal(statements.length,3);
  assert.match(statements[1].sql,/INSERT INTO approval_audit_log .*created_at/);
  assert.match(statements[2].sql,/approval_audit_chain_entries/);
  assert.equal(statements[1].values[0],statements[2].values[1]);
  assert.equal(statements[1].values[4],statements[2].values[5]);
});

test("approval chain activation fails closed when the D1 migration is unavailable",async()=>{
  let batches=0;
  const db={
    prepare(sql){
      if(sql.startsWith("SELECT sequence"))return {first:async()=>null};
      return {bind(){return {};},first:async()=>null};
    },
    async batch(){batches++;return [];}
  };
  const response=await worker.fetch(request("/api/approvals","POST",approvalBody),{
    DB:db,APPROVAL_REVIEW_TOKEN:token,APPROVAL_AUDIT_CHAIN_ENABLED:"true"
  });
  const body=await response.json();
  assert.equal(response.status,503);
  assert.equal(body.success,false);
  assert.equal(batches,0);
});

test("approval audit read verifies the complete chain when activation is enabled",async()=>{
  const prepared=await prepareApprovalAuditChainAppend({
    prepare(sql){
      if(sql.startsWith("SELECT sequence"))return {first:async()=>({sequence:0,head_hash:APPROVAL_AUDIT_CHAIN_GENESIS})};
      return {bind(...values){return {sql,values};}};
    }
  },{
    id:"audit-1",requestId:"request-1",event:"requested",actor:"authorized_reviewer",
    detailsJson:JSON.stringify({scope:"cloudflare.deploy"}),createdAt:"2026-12-20T12:00:00.000Z"
  });
  const entry=prepared.entry;
  const row={sequence:entry.sequence,audit_id:entry.id,previous_hash:entry.previousHash,
    entry_hash:entry.entryHash,canonical_json:entry.canonicalJson,created_at:entry.createdAt,
    linked_audit_id:entry.id,linked_request_id:entry.requestId,linked_event:entry.event,
    linked_actor:entry.actor,linked_details_json:entry.detailsJson,linked_created_at:entry.createdAt};
  const db={
    prepare(sql){
      if(sql.includes("FROM approval_audit_log"))return {all:async()=>({results:[{
        id:"audit-1",request_id:"request-1",event:"requested",actor:"authorized_reviewer",
        details_json:entry.detailsJson,created_at:entry.createdAt
      }]})};
      if(sql.includes("FROM approval_audit_chain_head"))return {first:async()=>({sequence:1,head_hash:entry.entryHash})};
      if(sql.includes("FROM approval_audit_chain_entries")){assert.match(sql,/LEFT JOIN approval_audit_log/);return {all:async()=>({results:[row]})};}
      throw new Error("unexpected_query");
    }
  };
  const response=await worker.fetch(request("/api/approvals?view=audit","GET"),{
    DB:db,APPROVAL_REVIEW_TOKEN:token,APPROVAL_AUDIT_CHAIN_ENABLED:"true"
  });
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.success,true);
  assert.equal(body.auditIntegrity,"valid");
  assert.equal(body.chainIntegrity,"valid");
  assert.equal(body.chainSequence,1);
});


test("approval audit read fails closed when the chain query is truncated",async()=>{
  const db={
    prepare(sql){
      if(sql.includes("FROM approval_audit_log"))return {all:async()=>({results:[]})};
      if(sql.includes("FROM approval_audit_chain_head"))return {first:async()=>({sequence:2,head_hash:"f".repeat(64)})};
      if(sql.includes("FROM approval_audit_chain_entries"))return {all:async()=>({results:[]})};
      throw new Error("unexpected_query");
    }
  };
  const response=await worker.fetch(request("/api/approvals?view=audit","GET"),{
    DB:db,APPROVAL_REVIEW_TOKEN:token,APPROVAL_AUDIT_CHAIN_ENABLED:"true"
  });
  const body=await response.json();
  assert.equal(response.status,503);
  assert.equal(body.success,false);
  assert.equal(body.chainIntegrity,"invalid");
  assert.equal(body.chainError,"AUDIT_CHAIN_READ_INCOMPLETE");
  assert.equal(body.chainSequence,0);
});
test("approval audit read returns 503 when the stored hash chain is invalid",async()=>{
  const db={
    prepare(sql){
      if(sql.includes("FROM approval_audit_log"))return {all:async()=>({results:[{
        id:"audit-1",request_id:"request-1",event:"requested",actor:"authorized_reviewer",
        details_json:'{"scope":"cloudflare.deploy"}',created_at:"2026-12-20T12:00:00.000Z"
      }]})};
      if(sql.includes("FROM approval_audit_chain_head"))return {first:async()=>({sequence:1,head_hash:"f".repeat(64)})};
      if(sql.includes("FROM approval_audit_chain_entries"))return {all:async()=>({results:[{
        sequence:1,audit_id:"audit-1",previous_hash:APPROVAL_AUDIT_CHAIN_GENESIS,
        entry_hash:"a".repeat(64),canonical_json:JSON.stringify({
          sequence:1,previousHash:APPROVAL_AUDIT_CHAIN_GENESIS,id:"audit-1",requestId:"request-1",
          event:"requested",actor:"authorized_reviewer",detailsJson:'{"scope":"cloudflare.deploy"}',
          createdAt:"2026-12-20T12:00:00.000Z"
        }),created_at:"2026-12-20T12:00:00.000Z",
        linked_audit_id:"audit-1",linked_request_id:"request-1",linked_event:"requested",
        linked_actor:"authorized_reviewer",linked_details_json:'{"scope":"cloudflare.deploy"}',
        linked_created_at:"2026-12-20T12:00:00.000Z"
      }]})};
      throw new Error("unexpected_query");
    }
  };
  const response=await worker.fetch(request("/api/approvals?view=audit","GET"),{
    DB:db,APPROVAL_REVIEW_TOKEN:token,APPROVAL_AUDIT_CHAIN_ENABLED:"true"
  });
  const body=await response.json();
  assert.equal(response.status,503);
  assert.equal(body.success,false);
  assert.equal(body.chainIntegrity,"invalid");
});

test("approval audit read fails closed when a chain entry disagrees with its linked legacy audit row",async()=>{
  const prepared=await prepareApprovalAuditChainAppend({
    prepare(sql){
      if(sql.startsWith("SELECT sequence"))return {first:async()=>({sequence:0,head_hash:APPROVAL_AUDIT_CHAIN_GENESIS})};
      return {bind(...values){return {sql,values};}};
    }
  },{
    id:"audit-linked-mismatch",requestId:"request-linked-mismatch",event:"requested",actor:"authorized_reviewer",
    detailsJson:JSON.stringify({scope:"cloudflare.deploy"}),createdAt:"2026-12-20T12:00:00.000Z"
  });
  const entry=prepared.entry;
  const row={sequence:entry.sequence,audit_id:entry.id,previous_hash:entry.previousHash,
    entry_hash:entry.entryHash,canonical_json:entry.canonicalJson,created_at:entry.createdAt,
    linked_audit_id:entry.id,linked_request_id:"different-request",linked_event:entry.event,
    linked_actor:entry.actor,linked_details_json:entry.detailsJson,linked_created_at:entry.createdAt};
  const db={
    prepare(sql){
      if(sql.includes("FROM approval_audit_log"))return {all:async()=>({results:[{
        id:entry.id,request_id:"different-request",event:entry.event,actor:entry.actor,
        details_json:entry.detailsJson,created_at:entry.createdAt
      }]})};
      if(sql.includes("FROM approval_audit_chain_head"))return {first:async()=>({sequence:1,head_hash:entry.entryHash})};
      if(sql.includes("FROM approval_audit_chain_entries"))return {all:async()=>({results:[row]})};
      throw new Error("unexpected_query");
    }
  };
  const response=await worker.fetch(request("/api/approvals?view=audit","GET"),{
    DB:db,APPROVAL_REVIEW_TOKEN:token,APPROVAL_AUDIT_CHAIN_ENABLED:"true"
  });
  const body=await response.json();
  assert.equal(response.status,503);
  assert.equal(body.success,false);
  assert.equal(body.chainIntegrity,"invalid");
  assert.equal(body.chainError,"APPROVAL_AUDIT_CHAIN_LEGACY_LOG_MISMATCH");
});
