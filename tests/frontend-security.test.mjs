import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat UI uses text and DOM APIs instead of HTML string injection sinks", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /\\.innerHTML\\s*=|\\.outerHTML\\s*=|insertAdjacentHTML\\s*\\(/);
  assert.match(html, /replaceChildren\\(\\)/);
  assert.match(html, /providerStatus=data\\.mode==='internal'/);
  assert.match(html, /AI Assistant/);
});
