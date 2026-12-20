import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDeveloperPrompt,
  validateDeveloperFilePath,
  MAX_DEVELOPER_SOURCE_LENGTH,
  redactSensitiveSource
} from "../developer-agent-core.js";

test("developer agent accepts a repository-relative source path", () => {
  assert.deepEqual(validateDeveloperFilePath("worker-standalone.js"), {
    valid: true,
    path: "worker-standalone.js"
  });
});

test("developer agent rejects paths outside the repository", () => {
  assert.equal(validateDeveloperFilePath("../secrets.txt").valid, false);
  assert.equal(validateDeveloperFilePath("/etc/passwd").valid, false);
  assert.equal(validateDeveloperFilePath("src\\private.js").valid, false);
});

test("developer agent prompt includes read-only boundaries and source", () => {
  const prompt = buildDeveloperPrompt({
    goal: "ตรวจสอบการจัดการข้อผิดพลาด",
    filePath: "worker-standalone.js",
    source: "export function example() { return true; }"
  });
  assert.match(prompt, /ห้ามอ้างว่าแก้ไฟล์ commit deploy/);
  assert.match(prompt, /SOURCE BEGIN/);
  assert.match(prompt, /code fence เดียวที่ขึ้นต้นด้วย/);
  assert.match(prompt, /export function example/);
});

test("developer agent rejects missing goals and empty source", () => {
  assert.throws(() => buildDeveloperPrompt({ goal: "", filePath: "index.js", source: "const x=1" }), /เป้าหมาย/);
  assert.throws(() => buildDeveloperPrompt({ goal: "review", filePath: "index.js", source: " " }), /โหลดไฟล์/);
});

test("developer agent bounds source size before sending it to the API", () => {
  assert.throws(() => buildDeveloperPrompt({
    goal: "review",
    filePath: "index.js",
    source: "x".repeat(MAX_DEVELOPER_SOURCE_LENGTH + 1)
  }), /6,000/);
});


test("developer agent redacts common literal secrets before sending source", () => {
  const source = 'const API_KEY = "AIzaSyExampleSecretValue123456";\\nconst password = supersecretpassword123;';
  const redacted = redactSensitiveSource(source);
  assert.doesNotMatch(redacted, /AIzaSyExampleSecretValue123456/);
  assert.doesNotMatch(redacted, /supersecretpassword123/);
  assert.match(redacted, /REDACTED/);
});

test("developer prompt contains redacted source rather than literal credentials", () => {
  const prompt = buildDeveloperPrompt({
    goal: "review",
    filePath: "src/config.js",
    source: 'const access_token = "ghp_1234567890abcdefghijkl";'
  });
  assert.doesNotMatch(prompt, /ghp_1234567890abcdefghijkl/);
  assert.match(prompt, /REDACTED/);
});
