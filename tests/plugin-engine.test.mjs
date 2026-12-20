import test from "node:test";
import assert from "node:assert/strict";
import {
  PLUGIN_REGISTRY_VERSION,
  ALLOWED_PLUGIN_PERMISSIONS,
  validatePluginManifest,
  createPluginRegistry,
  assessPluginPermissions
} from "../plugin-engine.js";

const validManifest = overrides => ({
  id: "github-helper",
  name: "GitHub Helper",
  version: "1.2.0",
  description: "Read repository metadata and propose changes.",
  source: "https://github.com/example/github-helper",
  license: "MIT",
  integrity: { sha256: "a".repeat(64) },
  permissions: ["github.read"],
  entrypoint: "dist/index.js",
  ...overrides
});

test("plugin registry validates a declarative manifest without enabling execution", () => {
  const result = validatePluginManifest(validManifest());
  assert.equal(result.valid, true);
  assert.equal(result.plugin.status, "pending_review");
  assert.equal(result.plugin.executable, false);
  assert.deepEqual(result.plugin.permissions, ["github.read"]);
  assert.equal(PLUGIN_REGISTRY_VERSION, "1.0.0");
});

test("plugin manifests reject unsafe sources, missing integrity, and unknown permissions", () => {
  const result = validatePluginManifest(validManifest({
    source: "http://untrusted.example/plugin",
    integrity: {},
    permissions: ["filesystem.root", "github.write"]
  }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("source_must_be_https_without_credentials"));
  assert.ok(result.errors.includes("sha256_integrity_required"));
  assert.ok(result.errors.includes("permission_not_allowlisted:filesystem.root"));
  assert.equal(result.plugin, null);
});

test("plugin manifests reject duplicate permissions and path traversal entrypoints", () => {
  const result = validatePluginManifest(validManifest({
    permissions: ["github.read", "github.read"],
    entrypoint: "../run.js"
  }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("duplicate_permissions"));
  assert.ok(result.errors.includes("invalid_entrypoint"));
});

test("registry rejects duplicate plugin IDs and keeps all plugins non-executable", () => {
  const registry = createPluginRegistry([validManifest(), validManifest({ name: "Duplicate" })]);
  assert.equal(registry.plugins.length, 1);
  assert.equal(registry.rejected.length, 1);
  assert.deepEqual(registry.rejected[0].errors, ["duplicate_plugin_id"]);
  assert.equal(registry.executablePlugins, 0);
  assert.equal(registry.requiresHumanApproval, true);
});

test("permission assessment denies unknown scopes and enforces allowlist", () => {
  const result = assessPluginPermissions(["github.read", "ai.generate", "admin.root"]);
  assert.equal(result.valid, false);
  assert.deepEqual(result.allowed, ["github.read", "ai.generate"]);
  assert.deepEqual(result.denied, ["admin.root"]);
  assert.ok(ALLOWED_PLUGIN_PERMISSIONS.includes("files.read"));
});

test("plugin registry safely handles invalid registry input", () => {
  const registry = createPluginRegistry("not-an-array");
  assert.deepEqual(registry.plugins, []);
  assert.equal(registry.executablePlugins, 0);
});
