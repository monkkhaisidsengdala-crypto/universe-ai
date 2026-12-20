import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker-standalone.js";

test("skill catalogue endpoint exposes safe metadata only", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/skills"), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.version, "5.5.0");
  assert.equal(body.skillEngineVersion, "1.0.0");
  assert.ok(body.count >= 5);
  assert.equal(body.executableCodeLoaded, false);
  assert.ok(body.skills.every(skill =>
    typeof skill.id === "string" &&
    typeof skill.name === "string" &&
    typeof skill.description === "string" &&
    !Object.hasOwn(skill, "instruction")
  ));
});

test("skill matching endpoint returns deterministic relevant metadata", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/skills/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "ช่วย debug API ใน GitHub และตรวจโค้ด" })
  }), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.matching, "keyword_trigger_heuristic");
  assert.ok(body.skills.some(skill => skill.id === "software-engineering"));
  assert.equal(body.executableCodeLoaded, false);
});

test("skill matching endpoint validates malformed, empty, and oversized requests", async () => {
  const malformed = await worker.fetch(new Request("https://example.test/api/skills/match", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{"
  }), {});
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error, "INVALID_JSON");

  const empty = await worker.fetch(new Request("https://example.test/api/skills/match", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: " " })
  }), {});
  assert.equal(empty.status, 400);
  assert.equal((await empty.json()).error, "EMPTY_MESSAGE");

  const oversized = await worker.fetch(new Request("https://example.test/api/skills/match", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "x".repeat(12001) })
  }), {});
  assert.equal(oversized.status, 413);
  assert.equal((await oversized.json()).error, "MESSAGE_TOO_LONG");
});

test("skill matching clamps requested result count", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/skills/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "research source code debug knowledge memory", limit: 99 })
  }), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.ok(body.count <= 5);
});
