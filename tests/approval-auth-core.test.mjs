import test from "node:test";
import assert from "node:assert/strict";
import {isAuthorizedApprovalReviewer} from "../approval-auth-core.js";

const token="a".repeat(64);

test("reviewer auth accepts only exact bearer token with sufficient length",()=>{
 assert.equal(isAuthorizedApprovalReviewer("Bearer "+token,token),true);
 assert.equal(isAuthorizedApprovalReviewer("bearer "+token,token),false);
 assert.equal(isAuthorizedApprovalReviewer(token,token),false);
 assert.equal(isAuthorizedApprovalReviewer("Bearer "+token.slice(1)+"b",token),false);
});

test("reviewer auth fails closed for missing and short configured tokens",()=>{
 assert.equal(isAuthorizedApprovalReviewer("Bearer "+token,""),false);
 assert.equal(isAuthorizedApprovalReviewer("Bearer "+token,"a".repeat(24)),false);
 assert.equal(isAuthorizedApprovalReviewer("Bearer "+token,undefined),false);
 assert.equal(isAuthorizedApprovalReviewer(undefined,token),false);
});
