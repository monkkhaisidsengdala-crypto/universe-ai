import test from "node:test";
import assert from "node:assert/strict";
import { validatePatchPath, validateUnifiedPatch, MAX_PATCH_LENGTH } from "../developer-patch-core.js";
const validPatch = `diff --git a/src/example.js b/src/example.js
index 1111111..2222222 100644
--- a/src/example.js
+++ b/src/example.js
@@ -1,1 +1,1 @@
-const value = 1;
+const value = 2;
`;
test("accepts a well-formed repository-relative unified patch", () => {
  const result = validateUnifiedPatch(validPatch);
  assert.equal(result.valid, true);
  assert.deepEqual(result.files, ["src/example.js"]);
  assert.equal(result.mode, "proposal-only");
});
test("rejects traversal, absolute paths, and environment files", () => {
  assert.equal(validatePatchPath("../secret").valid, false);
  assert.equal(validatePatchPath("/etc/passwd").valid, false);
  assert.equal(validatePatchPath(".env.production").valid, false);
});
test("rejects malformed patches, binary content, deletion and rename", () => {
  assert.equal(validateUnifiedPatch("not a patch").valid, false);
  assert.equal(validateUnifiedPatch("GIT binary patch").valid, false);
  assert.equal(validateUnifiedPatch("deleted file mode 100644").valid, false);
  assert.equal(validateUnifiedPatch("rename from a.js\nrename to b.js").valid, false);
});
test("rejects credential-like values and oversized patches", () => {
  assert.equal(validateUnifiedPatch(validPatch + '\n+const api_key = "12345678901234567890";').valid, false);
  assert.equal(validateUnifiedPatch("x".repeat(MAX_PATCH_LENGTH + 1)).valid, false);
});
test("warns on high-impact config and migration files without auto-approving them", () => {
  const patch = validPatch.replaceAll("src/example.js", "migrations/0006_test.sql");
  const result = validateUnifiedPatch(patch);
  assert.equal(result.valid, true);
  assert.equal(result.warnings.length, 1);
});

test("rejects hunk headers whose declared line counts do not match the body", () => {
  const mismatch = validPatch.replace("@@ -1,1 +1,1 @@", "@@ -1,2 +1,1 @@");
  const result = validateUnifiedPatch(mismatch);
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /จำนวนบรรทัดใน hunk ไม่ตรง/);
});
test("accepts context lines and multiple hunks with correct counts", () => {
  const patch = `diff --git a/src/example.js b/src/example.js
index 1111111..2222222 100644
--- a/src/example.js
+++ b/src/example.js
@@ -1,2 +1,2 @@
 const first = 1;
-const second = 2;
+const second = 3;
@@ -5 +5 @@
-return false;
+return true;
`;
  assert.equal(validateUnifiedPatch(patch).valid, true);
});
