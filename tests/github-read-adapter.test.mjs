import test from "node:test";
import assert from "node:assert/strict";
import { verifyGitHubBranchBase } from "../github-read-adapter.js";

const sha="a".repeat(40);
const branch="agent/reviewed-change";
const response=(payload,status=200)=>new Response(JSON.stringify(payload),{status,headers:{"Content-Type":"application/json"}});
test("accepts only an exact GitHub branch and base commit match",async()=>{
  const result=await verifyGitHubBranchBase(branch,sha,{fetchImpl:async(url)=>response({name:branch,commit:{sha}})});
  assert.equal(result.success,true);
  assert.equal(result.branch,branch);
  assert.equal(result.baseCommitSha,sha);
  assert.equal(result.readOnly,true);
  assert.equal(result.mutationsPerformed,false);
});
test("rejects a branch whose head has advanced",async()=>{
  const result=await verifyGitHubBranchBase(branch,sha,{fetchImpl:async()=>response({name:branch,commit:{sha:"b".repeat(40)}})});
  assert.equal(result.success,false);
  assert.equal(result.error,"GITHUB_BRANCH_BASE_MISMATCH");
});
test("rejects a response for a different branch",async()=>{
  const result=await verifyGitHubBranchBase(branch,sha,{fetchImpl:async()=>response({name:"other",commit:{sha}})});
  assert.equal(result.error,"GITHUB_BRANCH_BASE_MISMATCH");
});
test("fails closed when GitHub reports a missing branch",async()=>{
  const result=await verifyGitHubBranchBase(branch,sha,{fetchImpl:async()=>response({},404)});
  assert.equal(result.success,false);
  assert.equal(result.error,"GITHUB_BRANCH_NOT_FOUND");
});
test("fails closed on GitHub access or rate-limit errors",async()=>{
  for(const status of [403,429]){
    const result=await verifyGitHubBranchBase(branch,sha,{fetchImpl:async()=>response({},status)});
    assert.equal(result.success,false);
    assert.equal(result.error,"GITHUB_RATE_LIMIT_OR_ACCESS");
  }
});
test("fails closed on malformed inputs and network errors",async()=>{
  assert.equal((await verifyGitHubBranchBase(branch,"bad")).error,"INVALID_BRANCH_BASE");
  const result=await verifyGitHubBranchBase(branch,sha,{fetchImpl:async()=>{throw new Error("network");}});
  assert.equal(result.success,false);
  assert.equal(result.error,"GITHUB_API_REQUEST_FAILED");
});
