-- Bind Cloudflare Access identities to server-generated internal profile IDs.
-- Never accept profile_id from a browser or derive it from an unverified claim.
CREATE TABLE IF NOT EXISTS user_identity_map (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  profile_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (issuer, subject)
);
CREATE INDEX IF NOT EXISTS idx_user_identity_map_profile
ON user_identity_map(profile_id);
