import test from "node:test";
import assert from "node:assert/strict";
import { normalizeGithubActionsEvidence } from "../github-actions-evidence-core.js";
const sha = "a".repeat(40);
const make = () => ({ run: { id: 123, run_attempt: 1, head_sha: sha, path: ".github/workflows/test.yml",
  html_url: "https://github.com/owner/repo/actions/runs/123", event: "push", status: "completed",
  conclusion: "success", repository: { full_name: "owner/repo" } },
  jobs: [22,24].map(version => ({ id: version, name: `Node.js ${version} quality and regression`,
    status: "completed", conclusion: "success", html_url: `https://github.com/owner/repo/actions/runs/123/job/${version}` })) });
test("verifies exact-commit successful Node 22 and 24 workflow jobs", () => {
 const input=make(); const r=normalizeGithubActionsEvidence({...input,expectedCommitSha:sha,repository:"owner/repo"});
 assert.equal(r.status,"verified-success"); assert.equal(r.verified,true); assert.equal(r.approvalAllowed,false); assert.equal(r.jobs.length,2);
});
test("rejects stale commit evidence",()=>{const input=make();input.run.head_sha="b".repeat(40);const r=normalizeGithubActionsEvidence({...input,expectedCommitSha:sha});assert.ok(r.errors.includes("commit-sha-mismatch"));});
test("rejects workflow, repository and event mismatch",()=>{const input=make();input.run.path="other.yml";input.run.event="workflow_dispatch";const r=normalizeGithubActionsEvidence({...input,expectedCommitSha:sha,repository:"else/repo"});assert.ok(r.errors.includes("workflow-path-mismatch"));assert.ok(r.errors.includes("unexpected-event"));assert.ok(r.errors.includes("repository-mismatch"));});
test("rejects a failed matrix job",()=>{const input=make();input.jobs[0].conclusion="failure";const r=normalizeGithubActionsEvidence({...input,expectedCommitSha:sha});assert.ok(r.errors.includes("job-not-successful-node-22"));});
test("rejects missing and duplicate matrix jobs",()=>{const input=make();input.jobs.pop();input.jobs.push({...input.jobs[0],id:99});const r=normalizeGithubActionsEvidence({...input,expectedCommitSha:sha});assert.ok(r.errors.includes("duplicate-job-node-22"));assert.ok(r.errors.includes("missing-job-node-24"));});
test("rejects cancelled workflow runs",()=>{const input=make();input.run.conclusion="cancelled";const r=normalizeGithubActionsEvidence({...input,expectedCommitSha:sha});assert.equal(r.verified,false);assert.ok(r.errors.includes("run-not-successful"));});
test("rejects unsafe URLs and incomplete evidence",()=>{const input=make();input.run.html_url="javascript:alert(1)";input.jobs[0].html_url="https://evil.example/job";const r=normalizeGithubActionsEvidence({...input,expectedCommitSha:sha});assert.ok(r.errors.includes("invalid-run-url"));assert.ok(r.errors.includes("invalid-job-url-node-22"));assert.equal(normalizeGithubActionsEvidence({}).verified,false);});
