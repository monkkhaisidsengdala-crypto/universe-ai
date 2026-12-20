import test from "node:test";
import assert from "node:assert/strict";
import { boundHistoryContext } from "../worker-standalone.js";

test("bounds history by total characters and preserves the newest content", () => {
  const history = [
    { role: "user", content: "a".repeat(2000) },
    { role: "assistant", content: "b".repeat(2000) },
    { role: "user", content: "c".repeat(2000) }
  ];
  const result = boundHistoryContext(history, 2500);
  assert.equal(result.reduce((sum, item) => sum + item.content.length, 0), 2500);
  assert.equal(result.at(-1).content, "c".repeat(2000));
  assert.equal(result[0].content, "b".repeat(500));
});

test("keeps chronological order, normalizes roles, and ignores empty messages", () => {
  const result = boundHistoryContext([
    { role: "assistant", content: "first" },
    { role: "system", content: "second" },
    { role: "user", content: "   " },
    { role: "assistant", message: "third" }
  ], 100);
  assert.deepEqual(result, [
    { role: "assistant", content: "first" },
    { role: "user", content: "second" },
    { role: "assistant", content: "third" }
  ]);
});

test("caps history to eight messages and the safe maximum", () => {
  const history = Array.from({ length: 12 }, (_, i) => ({
    role: "user",
    content: String(i).repeat(1000)
  }));
  const result = boundHistoryContext(history, 50000);
  assert.equal(result.length, 8);
  assert.ok(result.reduce((sum, item) => sum + item.content.length, 0) <= 12000);
  assert.ok(result.at(-1).content.endsWith("11"));
});
