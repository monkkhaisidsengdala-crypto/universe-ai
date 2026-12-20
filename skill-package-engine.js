/*
 * Universe AI Skill Package Intake 1.0.0
 * Accepts portable instruction packages as untrusted review proposals.
 * It does not execute scripts, load dependencies, or grant tool permissions.
 */

export const SKILL_PACKAGE_VERSION = "1.0.0";
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;
const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const MAX_INSTRUCTION_CHARS = 12_000;
const MAX_DESCRIPTION_CHARS = 500;

const bounded = (value, max) =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;

export function validateSkillPackage(pkg) {
  const errors = [];
  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) {
    return { valid: false, errors: ["package_must_be_object"], skill: null };
  }
  if (!ID_PATTERN.test(String(pkg.id ?? ""))) errors.push("invalid_skill_id");
  if (!bounded(pkg.name, 120)) errors.push("invalid_skill_name");
  if (!SEMVER_PATTERN.test(String(pkg.version ?? ""))) errors.push("invalid_semver");
  if (!bounded(pkg.description, MAX_DESCRIPTION_CHARS)) errors.push("invalid_description");
  if (!bounded(pkg.instructions, MAX_INSTRUCTION_CHARS)) errors.push("invalid_instructions");
  if (!bounded(pkg.license, 80)) errors.push("license_required");

  let source = null;
  if (pkg.source !== undefined && pkg.source !== null && pkg.source !== "") {
    try {
      const url = new URL(pkg.source);
      if (url.protocol !== "https:" || url.username || url.password) errors.push("source_must_be_https");
      else source = url.toString();
    } catch {
      errors.push("invalid_source_url");
    }
  }

  const capabilities = pkg.capabilities ?? [];
  if (!Array.isArray(capabilities) || capabilities.length > 8) {
    errors.push("invalid_capabilities");
  } else if (capabilities.length) {
    errors.push("skills_cannot_grant_tool_capabilities");
  }

  return {
    valid: errors.length === 0,
    errors,
    skill: errors.length === 0 ? {
      id: pkg.id,
      name: pkg.name.trim(),
      version: pkg.version,
      description: pkg.description.trim(),
      license: pkg.license.trim(),
      source,
      instructions: pkg.instructions.trim(),
      status: "pending_review",
      trusted: false,
      executable: false,
      grantsPermissions: false
    } : null
  };
}

export function createSkillPackageProposal(pkg) {
  const result = validateSkillPackage(pkg);
  return {
    version: SKILL_PACKAGE_VERSION,
    accepted: result.valid,
    errors: result.errors,
    proposal: result.skill,
    requiresHumanReview: true,
    instructionsAreUntrusted: true,
    scriptsExecuted: false
  };
}
