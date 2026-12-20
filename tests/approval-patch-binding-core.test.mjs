import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {verifyApprovalPatchBinding} from "../approval-patch-binding-core.js";

const patch=`diff --git a/src/example.js b/src/example.js
--- a/src/example.js
+++ b/src/example.js
@@ -1,1 +1,1 @@
-const value = 1;
+const value = 2;
`;
const digest=value=>createHash("sha256").update(value).digest("hex");

test("approval binding accepts only the exact patch digest and file inventory",async()=>{
 const result=await verifyApprovalPatchBinding({patch,patchSha256:digest(patch),files:["src/example.js"]});
 assert.equal(result.success,true);
 assert.deepEqual(result.files,["src/example.js"]);
 assert.equal(result.patchSha256,digest(patch));
});

test("approval binding rejects altered patch content",async()=>{
 const result=await verifyApprovalPatchBinding({patch:patch+"// changed",patchSha256:digest(patch),files:["src/example.js"]});
 assert.equal(result.error,"APPROVAL_PATCH_DIGEST_MISMATCH");
});

test("approval binding rejects mismatched file inventory and unsafe paths",async()=>{
 const digestValue=digest(patch);
 const mismatch=await verifyApprovalPatchBinding({patch,patchSha256:digestValue,files:["src/other.js"]});
 assert.equal(mismatch.error,"APPROVAL_PATCH_FILES_MISMATCH");
 const unsafe=patch.replaceAll("src/example.js","../example.js");
 const rejected=await verifyApprovalPatchBinding({patch:unsafe,patchSha256:digest(unsafe),files:["../example.js"]});
 assert.equal(rejected.error,"APPROVAL_PATCH_PATH_INVALID");
});


test("approval binding rejects malformed unified diff structure",async()=>{
 const cases=[
  patch.replace("@@ -1,1 +1,1 @@", "@@ -1,2 +1,1 @@"),
  patch.replace("--- a/src/example.js\n",""),
  patch.replace("+const value = 2;\n",""),
  patch.replace("+const value = 2;", "not-a-diff-line"),
  patch.replace("@@ -1,1 +1,1 @@", "@@@ -1,1 +1,1 @@@")
 ];
 for(const malformed of cases) {
  const result=await verifyApprovalPatchBinding({patch:malformed,patchSha256:digest(malformed),files:["src/example.js"]});
  assert.equal(result.success,false,malformed);
  assert.equal(result.error,"APPROVAL_PATCH_FORMAT_INVALID",malformed);
 }
});

test("approval binding accepts multiple well-formed file hunks",async()=>{
 const multi=patch+patch.replaceAll("src/example.js","src/second.js");
 const result=await verifyApprovalPatchBinding({patch:multi,patchSha256:digest(multi),files:["src/second.js","src/example.js"]});
 assert.equal(result.success,true);
 assert.deepEqual(result.files,["src/example.js","src/second.js"]);
});

test("approval binding rejects duplicate file blocks and unsupported Git metadata",async()=>{
 const duplicate=patch+patch;
 const metadata=patch.replace("--- a/src/example.js","index 1111111..2222222 100644\n--- a/src/example.js");
 for(const malformed of [duplicate,metadata]) {
  const result=await verifyApprovalPatchBinding({patch:malformed,patchSha256:digest(malformed),files:["src/example.js"]});
  assert.equal(result.success,false,malformed);
  assert.equal(result.error,"APPROVAL_PATCH_FORMAT_INVALID",malformed);
 }
});

test("approval binding handles CRLF and rejects malformed no-newline markers",async()=>{
 const crlf=patch.replaceAll("\n","\r\n");
 const accepted=await verifyApprovalPatchBinding({patch:crlf,patchSha256:digest(crlf),files:["src/example.js"]});
 assert.equal(accepted.success,true);
 const malformed=patch.replace("+const value = 2;","+const value = 2;\n\\ No newline at end of file extra");
 const rejected=await verifyApprovalPatchBinding({patch:malformed,patchSha256:digest(malformed),files:["src/example.js"]});
 assert.equal(rejected.success,false);
 assert.equal(rejected.error,"APPROVAL_PATCH_FORMAT_INVALID");
});
