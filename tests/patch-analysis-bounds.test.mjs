import test from "node:test";
import assert from "node:assert/strict";
import { reviewUnifiedPatch } from "../code-review-core.js";
import { analyzePatchImpact } from "../patch-impact-core.js";

function makePatch(fileCount = 9, bodyLength = 3200) {
  const body = "x".repeat(bodyLength);
  const files = ["worker-standalone.js", ...Array.from({length:fileCount-2}, (_, i) => `src/module-${i}.js`), "tests/patch-analysis-bounds.test.mjs"];
  return files.map(file => [
    `diff --git a/${file} b/${file}`,
    `index 1111111..2222222 100644`,
    `--- a/${file}`,
    `+++ b/${file}`,
    "@@ -0,0 +1,1 @@",
    `+const patchFixture = "${body}";`,
    ""
  ].join("\\n")).join("");
}

test("security review accepts bounded patches larger than the former 24 KiB limit", () => {
  const patch = makePatch();
  assert.ok(patch.length > 24 * 1024);
  const result = reviewUnifiedPatch(patch);
  assert.equal(result.validInput, true, result.errors.join("; "));
  assert.equal(result.files.length, 9);
});

test("impact analysis inspects every file in a patch beyond the former eight-file limit", () => {
  const patch = makePatch();
  const result = analyzePatchImpact(patch);
  assert.equal(result.validInput, true, result.errors.join("; "));
  assert.equal(result.files.length, 9);
  assert.ok(result.categories.some(category => category.id === "worker-api"));
  assert.ok(result.categories.some(category => category.id === "tests"));
});
