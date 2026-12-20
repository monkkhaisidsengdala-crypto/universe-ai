import test from "node:test";
import assert from "node:assert/strict";
import {validateStoredApprovalMetadata} from "../approval-gateway-core.js";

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
