const PROFILE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Resolve a verified issuer/subject pair to a stable, server-generated profile.
 * The caller must pass an identity returned by a cryptographic token verifier.
 */
export async function resolveCloudflareAccessProfile(db, identity, createId = () => crypto.randomUUID()) {
  if (!db || typeof db.prepare !== "function") {
    return { success: false, status: 503, error: "DATABASE_UNAVAILABLE" };
  }
  const issuer = typeof identity?.issuer === "string" ? identity.issuer : "";
  const subject = typeof identity?.subject === "string" ? identity.subject : "";
  if (!issuer || !subject || issuer.length > 512 || subject.length > 512) {
    return { success: false, status: 401, error: "ACCESS_IDENTITY_INVALID" };
  }
  try {
    let proposedProfileId;
    try {
      proposedProfileId = createId();
    } catch {
      return { success: false, status: 503, error: "PROFILE_ID_GENERATION_FAILED" };
    }
    if (typeof proposedProfileId !== "string" || !PROFILE_ID_PATTERN.test(proposedProfileId)) {
      return { success: false, status: 503, error: "PROFILE_ID_GENERATION_FAILED" };
    }
    await db.prepare(
      "INSERT OR IGNORE INTO user_identity_map (issuer, subject, profile_id) VALUES (?, ?, ?)"
    ).bind(issuer, subject, proposedProfileId).run();
    const row = await db.prepare(
      "SELECT profile_id FROM user_identity_map WHERE issuer = ? AND subject = ? LIMIT 1"
    ).bind(issuer, subject).first();
    if (!PROFILE_ID_PATTERN.test(String(row?.profile_id || ""))) {
      return { success: false, status: 503, error: "IDENTITY_MAPPING_UNAVAILABLE" };
    }
    return { success: true, profileId: row.profile_id };
  } catch {
    return { success: false, status: 503, error: "IDENTITY_MAPPING_UNAVAILABLE" };
  }
}
