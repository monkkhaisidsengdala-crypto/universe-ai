import test from "node:test";
import assert from "node:assert/strict";
import {validateApprovalRequest,validateStoredApprovalMetadata} from "../approval-gateway-core.js";

const validPatchMetadata={
  scope:"github.repository.write",
  patch_sha256:"a".repeat(64),
  base_commit_sha:"b".repeat(40),
  target_branch:"main",
  files_json:JSON.stringify(["src/a.js","src/b.js"])
};

test("stored patch metadata accepts complete canonical metadata",()=>{
  const result=validateStoredApprovalMetadata(validPatchMetadata);
  assert.equal(result.success,true);
  assert.deepEqual(result.files,["src/a.js","src/b.js"]);
});

test("stored patch metadata rejects malformed JSON and non-array values",()=>{
  assert.equal(validateStoredApprovalMetadata({...validPatchMetadata,files_json:"not-json"}).success,false);
  assert.equal(validateStoredApprovalMetadata({...validPatchMetadata,files_json:JSON.stringify({file:"src/a.js"})}).success,false);
});

test("stored patch metadata rejects unsafe, duplicate, and non-canonical paths",()=>{
  for(const files of [
    ["../secret.txt"],
    ["/etc/passwd"],
    ["src\\\\secret.js"],
    ["src/a.js","src/a.js"],
    ["src/z.js","src/a.js"],
    ["src/./a.js"],
    ["src//a.js"]
  ]) {
    const result=validateStoredApprovalMetadata({...validPatchMetadata,files_json:JSON.stringify(files)});
    assert.equal(result.success,false,JSON.stringify(files));
  }
});

test("stored patch metadata requires digest, base commit, branch, and files",()=>{
  for(const patch of [
    {...validPatchMetadata,patch_sha256:null},
    {...validPatchMetadata,base_commit_sha:"short"},
    {...validPatchMetadata,target_branch:"../main"},
    {...validPatchMetadata,files_json:"[]"}
  ]) assert.equal(validateStoredApprovalMetadata(patch).success,false);
});

test("non-patch approval scopes allow absent patch metadata",()=>{
  const result=validateStoredApprovalMetadata({scope:"cloudflare.deploy",files_json:null});
  assert.equal(result.success,true);
  assert.deepEqual(result.files,[]);
});

test("stored patch metadata rejects Git-invalid branch ref forms",()=>{
  for(const target_branch of [
    "-main","main/","main//release","main.","main.lock",".hidden/main",
    "main@{1}","main?draft","main name","main\\\u0000"
  ]) {
    const result=validateStoredApprovalMetadata({...validPatchMetadata,target_branch});
    assert.equal(result.success,false,JSON.stringify(target_branch));
  }
});

test("stored patch metadata rejects Git administrative paths",()=>{
  for(const files of [
    [".git/config"],
    ["src/.git/hooks/pre-commit"],
    ["src/file.js\\u007f"]
  ]) {
    const result=validateStoredApprovalMetadata({...validPatchMetadata,files_json:JSON.stringify(files)});
    assert.equal(result.success,false,JSON.stringify(files));
  }
});

const validRequest={
  scope:"github.repository.write",
  resource:"universe-ai repository patch",
  reason:"Apply reviewed and tested source changes",
  patchSha256:"a".repeat(64),
  baseCommitSha:"b".repeat(40),
  branch:"main",
  files:["src/a.js","src/b.js"]
};

test("approval requests reject duplicate paths instead of silently normalizing them",()=>{
  const result=validateApprovalRequest({...validRequest,files:["src/a.js","src/a.js"]});
  assert.equal(result.success,false);
  assert.equal(result.error,"INVALID_PATCH_FILES");
});

test("approval requests reject non-string path values",()=>{
  for(const value of [null,7,{},["src/a.js"]]) {
    const result=validateApprovalRequest({...validRequest,files:["src/a.js",value]});
    assert.equal(result.success,false);
    assert.equal(result.error,"INVALID_PATCH_FILES");
  }
});

test("approval requests accept and canonically sort unique safe paths",()=>{
  const result=validateApprovalRequest({...validRequest,files:["src/z.js","src/a.js"]});
  assert.equal(result.success,true);
  assert.deepEqual(result.request.files,["src/a.js","src/z.js"]);
});

test("approval requests reject Git-invalid refs and administrative paths",()=>{
  for(const branch of ["-main","main.lock","main@{1}","main//release"]) {
    const result=validateApprovalRequest({...validRequest,branch});
    assert.equal(result.success,false,branch);
  }
  for(const file of [".git/config","src/.git/hooks/x","src\\\\x.js"]) {
    const result=validateApprovalRequest({...validRequest,files:[file]});
    assert.equal(result.success,false,file);
  }
});


test("approval requests reject non-string core fields and non-object input",()=>{
  for(const input of [
    null,[], "request",
    {...validRequest,scope:{}},
    {...validRequest,resource:7},
    {...validRequest,reason:null}
  ]) {
    const result=validateApprovalRequest(input);
    assert.equal(result.success,false);
    assert.equal(result.error,"INVALID_APPROVAL_REQUEST");
  }
});

test("approval requests require a numeric integer expiry without coercion",()=>{
  for(const expiresInHours of ["12",12.5,null,{},0,25]) {
    const result=validateApprovalRequest({...validRequest,expiresInHours});
    assert.equal(result.success,false,String(expiresInHours));
  }
  assert.equal(validateApprovalRequest({...validRequest,expiresInHours:12}).success,true);
});

test("approval requests reject non-string patch metadata and padded paths",()=>{
  for(const patch of [
    {...validRequest,patchSha256:7},
    {...validRequest,baseCommitSha:{}},
    {...validRequest,branch:["main"]},
    {...validRequest,files:[" src/a.js"]},
    {...validRequest,files:["src/a.js "]}
  ]) {
    const result=validateApprovalRequest(patch);
    assert.equal(result.success,false);
  }
});
