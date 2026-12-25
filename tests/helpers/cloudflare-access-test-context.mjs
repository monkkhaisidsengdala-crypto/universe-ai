import { webcrypto } from "node:crypto";

const TEAM_DOMAIN = "https://universe-test.cloudflareaccess.com";
const POLICY_AUD = "universe-ai-test-audience";
const encoder = new TextEncoder();
let keyMaterial;

async function getKeyMaterial() {
  if (!keyMaterial) {
    const pair = await webcrypto.subtle.generateKey({
      name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"
    }, true, ["sign", "verify"]);
    const publicJwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
    keyMaterial = { privateKey: pair.privateKey, jwks: { keys: [{ ...publicJwk, kid: "universe-test-key", use: "sig", alg: "RS256" }] } };
  }
  return keyMaterial;
}

const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");

export async function createAccessTestContext(db, profileId) {
  const keys = await getKeyMaterial();
  const header = encode({ alg: "RS256", typ: "JWT", kid: "universe-test-key" });
  const payload = encode({
    iss: TEAM_DOMAIN, aud: POLICY_AUD, sub: "test-user-" + profileId,
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300
  });
  const input = header + "." + payload;
  const signature = await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, encoder.encode(input));
  const token = input + "." + Buffer.from(signature).toString("base64url");

  const mappings = new Map();
  const mappedDb = {
    batch: (...statements) => db.batch(...statements),
    prepare(sql) {
      if (/INSERT OR IGNORE INTO user_identity_map/i.test(sql)) {
        return { bind(issuer, subject, proposedId) {
          return { run: async () => {
            const key = issuer + "\n" + subject;
            if (!mappings.has(key)) mappings.set(key, { profile_id: profileId || proposedId });
            return { success: true };
          } };
        } };
      }
      if (/SELECT profile_id FROM user_identity_map/i.test(sql)) {
        return { bind(issuer, subject) {
          return { first: async () => mappings.get(issuer + "\n" + subject) || null };
        } };
      }
      return db.prepare(sql);
    }
  };

  return {
    headers: { "cf-access-jwt-assertion": token },
    env: {
      DB: mappedDb,
      TEAM_DOMAIN,
      POLICY_AUD,
      ACCESS_JWKS_FETCH: async url => {
        if (url !== TEAM_DOMAIN + "/cdn-cgi/access/certs") throw new Error("unexpected JWKS URL");
        return new Response(JSON.stringify(keys.jwks), { status: 200, headers: { "content-type": "application/json" } });
      }
    }
  };
}
