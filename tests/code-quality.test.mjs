import test from "node:test";
import assert from "node:assert/strict";
import { scanSource } from "../scripts/quality-check.mjs";

test("quality scanner reports high-confidence credential patterns with line numbers", () => {
  const findings = scanSource("const safe = true;\nconst key = \"AIza12345678901234567890123456789012345\";");
  assert.equal(findings.length, 1);
  assert.equal(findings[0].id, "google-api-key");
  assert.equal(findings[0].line, 2);
});

test("quality scanner ignores ordinary placeholders", () => {
  assert.deepEqual(scanSource('const key = "test-key";\nconst token = "replace-me";'), []);
});
