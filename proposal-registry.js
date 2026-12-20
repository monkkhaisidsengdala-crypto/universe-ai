/*
 * Universe AI Proposal Intake Registry 1.0.0
 *
 * Normalizes untrusted Skill/Plugin proposals for a human review queue.
 * This module is intentionally storage-agnostic: callers must persist the
 * returned proposal explicitly. It never executes code or grants permissions.
 */
export const PROPOSAL_REGISTRY_VERSION = "1.0.0";
export const PROPOSAL_TYPES = Object.freeze(["skill", "plugin"]);
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;
const MAX_TITLE = 120;
const MAX_DESCRIPTION = 500;
const MAX_PAYLOAD_BYTES = 24_000;

const bounded = (value, max) =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function safeSource(value) {
  if (value === undefined || value === null || value === "") return { valid: true, source: null };
  if (typeof value !== "string") return { valid: false, source: null };
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) {
      return { valid: false, source: null };
    }
    return { valid: true, source: url.toString() };
  } catch {
    return { valid: false, source: null };
  }
}

export function validateProposal(input) {
  const errors = [];
  if (!isPlainObject(input)) {
    return { valid: false, errors: ["proposal_must_be_object"], proposal: null };
  }

  if (!PROPOSAL_TYPES.includes(input.type)) errors.push("invalid_proposal_type");
  if (!ID_PATTERN.test(String(input.id ?? ""))) errors.push("invalid_proposal_id");
  if (!bounded(input.title, MAX_TITLE)) errors.push("invalid_title");
  if (!bounded(input.description, MAX_DESCRIPTION)) errors.push("invalid_description");

  const sourceResult = safeSource(input.source);
  if (!sourceResult.valid) errors.push("source_must_be_https");

  if (!isPlainObject(input.payload)) {
    errors.push("payload_must_be_object");
  } else {
    let serialized = "";
    try {
      serialized = JSON.stringify(input.payload);
    } catch {
      errors.push("payload_not_serializable");
    }
    if (serialized.length > MAX_PAYLOAD_BYTES) errors.push("payload_too_large");
    // Inspect nested JSON structures too; untrusted proposals must not smuggle
    // executable content or caller-controlled trust fields inside nested objects.
    const forbiddenFields = new Set([
      "code", "script", "executable", "trusted", "status", "permissions", "capabilities"
    ]);
    const inspect = (value, depth = 0, seen = new WeakSet()) => {
      if (depth > 12) {
        errors.push("payload_too_deep");
        return;
      }
      if (!value || typeof value !== "object") return;
      if (seen.has(value)) {
        errors.push("payload_circular_reference");
        return;
      }
      seen.add(value);
      for (const [key, child] of Object.entries(value)) {
        if (forbiddenFields.has(key.toLowerCase())) {
          errors.push("forbidden_payload_field:" + key.toLowerCase());
        }
        inspect(child, depth + 1, seen);
      }
      seen.delete(value);
    };
    inspect(input.payload);
  }

  return {
    valid: errors.length === 0,
    errors,
    proposal: errors.length === 0 ? {
      id: input.id,
      type: input.type,
      title: input.title.trim(),
      description: input.description.trim(),
      source: sourceResult.source,
      payload: JSON.parse(JSON.stringify(input.payload)),
      status: "pending_review",
      trusted: false,
      executable: false,
      permissionsGranted: false,
      requiresHumanApproval: true,
      registryVersion: PROPOSAL_REGISTRY_VERSION
    } : null
  };
}

export function createProposalIntake(input) {
  const result = validateProposal(input);
  return {
    version: PROPOSAL_REGISTRY_VERSION,
    accepted: result.valid,
    errors: result.errors,
    proposal: result.proposal,
    reviewRequired: true,
    codeExecuted: false,
    permissionsGranted: false
  };
}
