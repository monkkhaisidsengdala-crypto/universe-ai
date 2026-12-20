import test from "node:test";
import assert from "node:assert/strict";
import { analyzeTestRootCause } from "../test-root-cause-core.js";

test("classifies assertion failures and captures bounded evidence", () => {
  const result = analyzeTestRootCause({ fullResult: { status: 1, stdout: "not ok 4 - rejects invalid input\\n  AssertionError: expected false to equal true" }, changedFiles: ["src/api.js"] });
  assert.equal(result.status, "failure-evidence-analyzed");
  assert.ok(result.likelyClasses.includes("assertion"));
  assert.ok(result.failures[0].excerpts.some(line => line.includes("AssertionError")));
});

test("redacts credential-like log content", () => {
  const result = analyzeTestRootCause({ fullResult: { status: 1, stderr: "Error: token=supersecretvalue" } });
  assert.ok(!JSON.stringify(result).includes("supersecretvalue"));
  assert.ok(JSON.stringify(result).includes("[REDACTED]"));
});

test("distinguishes timeout and network errors", () => {
  const timeout = analyzeTestRootCause({ fullResult: { status: 1, stderr: "Error: test timed out" } });
  const network = analyzeTestRootCause({ fullResult: { status: 1, stderr: "TypeError: fetch failed ECONNREFUSED" } });
  assert.ok(timeout.likelyClasses.includes("timeout"));
  assert.ok(network.likelyClasses.includes("network-or-service"));
});

test("does not invent a cause when there is no failure evidence", () => {
  const result = analyzeTestRootCause({ selectedResult: { status: 0 }, fullResult: { status: 0 } });
  assert.equal(result.status, "no-failure-evidence");
  assert.deepEqual(result.likelyClasses, []);
});

test("bounds related paths and log excerpts", () => {
  const result = analyzeTestRootCause({ fullResult: { status: 1, stdout: Array(100).fill("not ok - failing assertion").join("\\n") }, changedFiles: Array.from({length:100},(_,i)=>"src/"+i+".js") });
  assert.ok(result.relatedFiles.length <= 50);
  assert.ok(result.failures[0].excerpts.length <= 5);
});
