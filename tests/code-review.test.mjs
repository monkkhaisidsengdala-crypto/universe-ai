import test from "node:test";
import assert from "node:assert/strict";
import { reviewUnifiedPatch } from "../code-review-core.js";

const patch = (path, body, oldPath = path) =>
  `diff --git a/${oldPath} b/${path}
--- a/${oldPath}
+++ b/${path}
@@ -1,1 +1,1 @@
-${"const oldValue = 1;"}
+${body}
`;

test("flags dynamic execution in added lines", () => {
  const result = reviewUnifiedPatch(patch("src/run.js", "const output = eval(userInput);"));
  assert.equal(result.verdict, "block");
  assert.ok(result.findings.some(item => item.id === "dynamic-code" && item.severity === "high"));
});
test("flags unsafe HTML and credential patterns", () => {
  const html = reviewUnifiedPatch(patch("src/view.js", "node.innerHTML = userInput;"));
  assert.ok(html.findings.some(item => item.id === "unsafe-html"));
  const secretValue = ["gh", "p_123456789012345678901234567890123456"].join("");
  const secret = reviewUnifiedPatch(patch("src/key.js", "const key = '" + secretValue + "';"));
  assert.ok(secret.findings.some(item => item.id === "secret-literal"));
});
test("ignores removed lines and unchanged context", () => {
  const diff = `diff --git a/src/safe.js b/src/safe.js
--- a/src/safe.js
+++ b/src/safe.js
@@ -1,2 +1,2 @@
-eval(oldInput);
 const oldValue = 1;
+const newValue = 2;
`;
  const result = reviewUnifiedPatch(diff);
  assert.equal(result.findings.some(item => item.id === "dynamic-code"), false);
});
test("warns when source changes omit tests", () => {
  const result = reviewUnifiedPatch(patch("src/feature.js", "export const enabled = true;"));
  assert.ok(result.findings.some(item => item.id === "missing-tests"));
});
test("recognizes test files in the same patch", () => {
  const diff = patch("src/feature.js", "export const enabled = true;") + "\n" +
    patch("tests/feature.test.mjs", "assert.equal(true, true);");
  const result = reviewUnifiedPatch(diff);
  assert.equal(result.findings.some(item => item.id === "missing-tests"), false);
});
test("flags workflow privilege and sensitive configuration", () => {
  const workflow = reviewUnifiedPatch(patch(".github/workflows/build.yml", "permissions: write-all"));
  assert.ok(workflow.findings.some(item => item.id === "workflow-broad-permissions"));
  assert.ok(workflow.findings.some(item => item.id === "sensitive-config"));
});
test("accepts normal patches above the former 24k limit and rejects extreme input", () => {
  assert.equal(reviewUnifiedPatch("").validInput, false);
  assert.equal(reviewUnifiedPatch("x".repeat(24001)).validInput, false, "malformed input still fails validation");
  const largeValidPatch = Array.from({ length: 12 }, (_, index) =>
    patch(`src/module-${index}.js`, `export const value${index} = ${index};\n${"// context ".repeat(240)}`)
  ).join("\\n");
  const result = reviewUnifiedPatch(largeValidPatch);
  assert.equal(result.validInput, true);
  assert.equal(result.files.length, 12, "all changed files must be reviewed, not only the first eight");
  assert.equal(result.findings.some(item => item.id === "missing-tests"), true);
  assert.equal(reviewUnifiedPatch("x".repeat(1_000_001)).validInput, false);
});
test("bounds review findings and exposes counts", () => {
  const result = reviewUnifiedPatch(patch("src/a.js", "const n = Math.random();"));
  assert.equal(result.mode, "heuristic-read-only");
  assert.equal(result.counts.medium, 2);
});
