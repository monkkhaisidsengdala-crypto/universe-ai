import test from "node:test";
import assert from "node:assert/strict";
import {reviewSafeCodeProposal,formatSafeCodeProposal} from "../safe-code-agent-core.js";

const patch=`diff --git a/src/example.js b/src/example.js
--- a/src/example.js
+++ b/src/example.js
@@ -1,1 +1,1 @@
-const value = 1;
+const value = 2;
`;
test("safe code agent blocks invalid patches before engineering review",()=>{
 const result=reviewSafeCodeProposal({patch:"not a diff",sources:[]});
 assert.equal(result.valid,false);
 assert.equal(result.status,"blocked");
 assert.equal(result.executionEnabled,false);
});
test("safe code agent requires the exact original source for in-memory simulation",()=>{
 const result=reviewSafeCodeProposal({patch,sources:[{path:"src/example.js",content:"const value = 1;"}]});
 assert.equal(result.valid,true);
 assert.equal(result.status,"review_required");
 assert.deepEqual(result.proposal.files,["src/example.js"]);
 assert.equal(result.approval.required,true);
 assert.equal(result.approval.allowed,false);
 assert.equal(result.execution.testsExecuted,false);
 assert.equal(result.execution.patchApplied,false);
 assert.equal(result.execution.deployed,false);
 assert.match(formatSafeCodeProposal(result),/REVIEW REQUIRED/);
});
test("safe code agent blocks a patch when source does not match",()=>{
 const result=reviewSafeCodeProposal({patch,sources:[{path:"src/example.js",content:"const value = 9;"}]});
 assert.equal(result.valid,false);
 assert.equal(result.stage,"sandbox-validation");
 assert.equal(result.executionEnabled,false);
});
test("safe code agent does not accept oversized or missing patch",()=>{
 assert.equal(reviewSafeCodeProposal({patch:""}).error,"PATCH_REQUIRED");
 assert.equal(reviewSafeCodeProposal({patch:"x".repeat(24001)}).error,"PATCH_TOO_LARGE");
});

test("safe code agent blocks a patch when the supplied source is incomplete or mismatched",()=>{
 const result=reviewSafeCodeProposal({patch,sources:[{path:"src/example.js",content:"const value = 9;"}]});
 assert.equal(result.valid,false);
 assert.equal(result.stage,"sandbox-validation");
 assert.equal(result.sandbox.valid,false);
 assert.equal(result.executionEnabled,true===false);
});
