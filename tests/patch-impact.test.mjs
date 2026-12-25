import test from "node:test";
import assert from "node:assert/strict";
import { analyzePatchImpact } from "../patch-impact-core.js";

const makePatch = (path, added = "const value = 1;", removed = "const value = 0;") =>
  `diff --git a/${path} b/${path}
--- a/${path}
+++ b/${path}
@@ -1,1 +1,1 @@
-${removed}
+${added}
`;

test("classifies ordinary UI change as low impact", () => {
  const result = analyzePatchImpact(makePatch("ui/button.js"));
  assert.equal(result.validInput, true);
  assert.equal(result.level, "low");
  assert.equal(result.score, 0);
});

test("raises impact for database migrations and destructive SQL", () => {
  const result = analyzePatchImpact(makePatch("migrations/0006_cleanup.sql", "DROP TABLE sessions;"));
  assert.equal(result.level, "high");
  assert.ok(result.signals.some(item => item.id === "destructive-sql"));
  assert.ok(result.recommendations.some(item => item.includes("สำรองข้อมูล")));
});

test("identifies workflow, runtime configuration and dependency changes", () => {
  const patch = makePatch(".github/workflows/deploy.yml") + "\n" +
    makePatch("wrangler.jsonc") + "\n" + makePatch("package.json");
  const result = analyzePatchImpact(patch);
  assert.equal(result.level, "critical");
  assert.deepEqual(result.categories.map(item => item.id), ["workflow-security", "runtime-config", "dependency-manifest"]);
});

test("detects access control changes and recommends authorization tests", () => {
  const result = analyzePatchImpact(makePatch("src/access.js", "if (user.role === 'admin') authorize();"));
  assert.ok(result.signals.some(item => item.id === "access-control-change"));
  assert.ok(result.recommendations.some(item => item.includes("privilege escalation")));
});

test("recommends regression tests when source changes omit tests", () => {
  const result = analyzePatchImpact(makePatch("src/core.js"));
  assert.ok(result.recommendations.some(item => item.includes("regression tests")));
});

test("accepts complete patches above legacy limits and rejects extreme inputs", () => {
  assert.equal(analyzePatchImpact("").validInput, false);
  const large = Array.from({ length: 12 }, (_, i) =>
    makePatch(`src/${i}.js`, `const value${i} = 1;\n${"// context ".repeat(250)}`)
  ).join("\n");
  assert.ok(large.length > 24000);
  const reviewed = analyzePatchImpact(large);
  assert.equal(reviewed.validInput, true);
  assert.equal(reviewed.files.length, 12);
  assert.equal(analyzePatchImpact("x".repeat(1_000_001)).validInput, false);
  assert.equal(analyzePatchImpact(makePatch("src/a.js") + "\n" + makePatch("src/a.js")).validInput, false);
  const tooMany = Array.from({ length: 101 }, (_, i) => makePatch(`src/${i}.js`)).join("\n");
  assert.equal(analyzePatchImpact(tooMany).validInput, false);
});
