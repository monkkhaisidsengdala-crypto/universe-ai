/*
 * Universe AI Plugin Registry 1.0.0
 *
 * Validates declarative plugin manifests. It never downloads, imports, evaluates,
 * or executes third-party code. Runtime adapters must be implemented separately,
 * reviewed, and explicitly enabled by an administrator.
 */

export const PLUGIN_REGISTRY_VERSION = "1.0.0";

export const ALLOWED_PLUGIN_PERMISSIONS = Object.freeze([
  "ai.generate",
  "knowledge.read",
  "knowledge.propose",
  "memory.read",
  "memory.write",
  "files.read",
  "web.search",
  "github.read",
  "github.write",
  "cloudflare.read",
  "cloudflare.write"
]);

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const MAX_MANIFEST_BYTES = 16_384;
const MAX_PERMISSIONS = 12;

function boundedString(value, max) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;
}

export function validatePluginManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { valid: false, errors: ["manifest_must_be_object"] };
  }

  const serialized = JSON.stringify(manifest);
  if (serialized.length > MAX_MANIFEST_BYTES) errors.push("manifest_too_large");
  if (!ID_PATTERN.test(String(manifest.id ?? ""))) errors.push("invalid_plugin_id");
  if (!boundedString(manifest.name, 120)) errors.push("invalid_plugin_name");
  if (!VERSION_PATTERN.test(String(manifest.version ?? ""))) errors.push("invalid_semver");
  if (!boundedString(manifest.description, 500)) errors.push("invalid_description");

  if (typeof manifest.source !== "string") {
    errors.push("source_required");
  } else {
    try {
      const url = new URL(manifest.source);
      if (url.protocol !== "https:" || !url.hostname || url.username || url.password) {
        errors.push("source_must_be_https_without_credentials");
      }
    } catch {
      errors.push("invalid_source_url");
    }
  }

  if (!boundedString(manifest.license, 80)) errors.push("license_required");
  if (!SHA256_PATTERN.test(String(manifest.integrity?.sha256 ?? ""))) errors.push("sha256_integrity_required");

  if (!Array.isArray(manifest.permissions) || manifest.permissions.length > MAX_PERMISSIONS) {
    errors.push("invalid_permissions");
  } else {
    if (new Set(manifest.permissions).size !== manifest.permissions.length) errors.push("duplicate_permissions");
    for (const permission of manifest.permissions) {
      if (!ALLOWED_PLUGIN_PERMISSIONS.includes(permission)) errors.push("permission_not_allowlisted:" + String(permission).slice(0, 80));
    }
  }

  if (manifest.entrypoint !== undefined) {
    if (!boundedString(manifest.entrypoint, 160) || manifest.entrypoint.includes("..") || manifest.entrypoint.startsWith("/")) {
      errors.push("invalid_entrypoint");
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    plugin: errors.length === 0 ? {
      id: manifest.id,
      name: manifest.name.trim(),
      version: manifest.version,
      description: manifest.description.trim(),
      source: manifest.source,
      license: manifest.license.trim(),
      integrity: { sha256: manifest.integrity.sha256.toLowerCase() },
      permissions: [...manifest.permissions],
      entrypoint: manifest.entrypoint ?? null,
      status: "pending_review",
      executable: false
    } : null
  };
}

export function createPluginRegistry(manifests = []) {
  const entries = new Map();
  const rejected = [];

  for (const manifest of Array.isArray(manifests) ? manifests.slice(0, 100) : []) {
    const result = validatePluginManifest(manifest);
    if (!result.valid) {
      rejected.push({ id: String(manifest?.id ?? "unknown").slice(0, 64), errors: result.errors });
      continue;
    }
    if (entries.has(result.plugin.id)) {
      rejected.push({ id: result.plugin.id, errors: ["duplicate_plugin_id"] });
      continue;
    }
    entries.set(result.plugin.id, result.plugin);
  }

  return {
    version: PLUGIN_REGISTRY_VERSION,
    plugins: [...entries.values()].map(plugin => ({ ...plugin, permissions: [...plugin.permissions] })),
    rejected,
    executablePlugins: 0,
    requiresHumanApproval: true
  };
}

export function assessPluginPermissions(requested = []) {
  if (!Array.isArray(requested)) return { valid: false, allowed: [], denied: ["permissions_must_be_array"] };
  const unique = [...new Set(requested)];
  const allowed = unique.filter(permission => ALLOWED_PLUGIN_PERMISSIONS.includes(permission));
  const denied = unique.filter(permission => !ALLOWED_PLUGIN_PERMISSIONS.includes(permission));
  return { valid: denied.length === 0 && requested.length <= MAX_PERMISSIONS, allowed, denied };
}
