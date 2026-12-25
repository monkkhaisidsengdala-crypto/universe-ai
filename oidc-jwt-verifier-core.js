const encoder = new TextEncoder();

function decodeBase64Url(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  if (!normalized || !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) throw new Error("INVALID_TOKEN_ENCODING");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function decodeJsonSegment(segment) {
  try {
    return JSON.parse(new TextDecoder().decode(decodeBase64Url(segment)));
  } catch {
    throw new Error("INVALID_TOKEN_PAYLOAD");
  }
}

function rsaModulusBitLength(modulus) {
  if (typeof modulus !== "string" || !modulus) return 0;
  let bytes;
  try { bytes = decodeBase64Url(modulus); } catch { return 0; }
  if (!bytes.length) return 0;
  let first = bytes[0];
  let leadingBits = 0;
  while (first) { leadingBits++; first >>= 1; }
  return (bytes.length - 1) * 8 + leadingBits;
}

function audienceMatches(claim, expected) {
  const values = Array.isArray(claim) ? claim : [claim];
  return values.some(value => typeof value === "string" && value === expected);
}

/**
 * Verify an OIDC-style RS256 JWT using a caller-supplied, trusted JWKS document.
 * Fetching/caching JWKS and selecting the trusted issuer are intentionally left
 * to the integration layer; untrusted token claims never choose the key source.
 */
export async function verifyOidcJwt(token, {
  issuer,
  audience,
  jwks,
  nowSeconds = Math.floor(Date.now() / 1000),
  clockSkewSeconds = 60
} = {}) {
  if (typeof token !== "string" || token.length > 16384) throw new Error("INVALID_TOKEN");
  if (typeof issuer !== "string" || !issuer || typeof audience !== "string" || !audience) {
    throw new Error("IDENTITY_CONFIG_MISSING");
  }
  if (!jwks || !Array.isArray(jwks.keys)) throw new Error("JWKS_INVALID");
  if (!Number.isFinite(nowSeconds) || !Number.isFinite(clockSkewSeconds) || clockSkewSeconds < 0 || clockSkewSeconds > 300) {
    throw new Error("VERIFIER_TIME_CONFIG_INVALID");
  }

  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("INVALID_TOKEN");
  const header = decodeJsonSegment(parts[0]);
  const claims = decodeJsonSegment(parts[1]);
  // This verifier supports compact, base64url-encoded RS256 JWTs only.
  // Reject critical extensions and unencoded payload mode rather than
  // accepting semantics that this implementation does not process.
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid ||
      Object.hasOwn(header, "crit") || header.b64 === false) {
    throw new Error("TOKEN_ALGORITHM_REJECTED");
  }

  const key = jwks.keys.find(candidate =>
    candidate && candidate.kid === header.kid &&
    (!Object.hasOwn(candidate, "use") || candidate.use === "sig") &&
    (!Object.hasOwn(candidate, "alg") || candidate.alg === "RS256") &&
    candidate.kty === "RSA" &&
    rsaModulusBitLength(candidate.n) >= 2048 &&
    (!Object.hasOwn(candidate, "key_ops") ||
      (Array.isArray(candidate.key_ops) && candidate.key_ops.includes("verify")))
  );
  if (!key) throw new Error("SIGNING_KEY_NOT_FOUND");

  if (claims.iss !== issuer) throw new Error("TOKEN_ISSUER_INVALID");
  if (!audienceMatches(claims.aud, audience)) throw new Error("TOKEN_AUDIENCE_INVALID");
  if (!Number.isFinite(claims.exp) || claims.exp <= nowSeconds - clockSkewSeconds) {
    throw new Error("TOKEN_EXPIRED");
  }
  if (claims.nbf !== undefined &&
      (!Number.isFinite(claims.nbf) || claims.nbf > nowSeconds + clockSkewSeconds)) {
    throw new Error("TOKEN_NOT_YET_VALID");
  }
  if (claims.iat !== undefined &&
      (!Number.isFinite(claims.iat) || claims.iat > nowSeconds + clockSkewSeconds)) {
    throw new Error("TOKEN_ISSUED_IN_FUTURE");
  }
  if (typeof claims.sub !== "string" || !claims.sub.trim() || claims.sub.length > 512) {
    throw new Error("TOKEN_SUBJECT_INVALID");
  }

  let cryptoKey;
  try {
    cryptoKey = await crypto.subtle.importKey(
      "jwk",
      key,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
  } catch {
    throw new Error("SIGNING_KEY_INVALID");
  }

  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    decodeBase64Url(parts[2]),
    encoder.encode(parts[0] + "." + parts[1])
  );
  if (!valid) throw new Error("TOKEN_SIGNATURE_INVALID");

  return {
    valid: true,
    identity: { issuer, subject: claims.sub }
  };
}
