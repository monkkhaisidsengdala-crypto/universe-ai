import test from "node:test";
import assert from "node:assert/strict";
import { verifyOidcJwt } from "../oidc-jwt-verifier-core.js";

const now = 1_800_000_000;
const issuer = "https://identity.example.test";
const audience = "universe-ai-test";
const encoder = new TextEncoder();
const toBase64Url = bytes => Buffer.from(bytes).toString("base64url");
const encode = value => toBase64Url(encoder.encode(JSON.stringify(value)));

let privateKey;
let jwks;
let otherPrivateKey;

test("OIDC JWT verifier", async t => {
  const pair = await crypto.subtle.generateKey({
    name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"
  }, true, ["sign", "verify"]);
  const otherPair = await crypto.subtle.generateKey({
    name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"
  }, true, ["sign", "verify"]);
  privateKey = pair.privateKey;
  otherPrivateKey = otherPair.privateKey;
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  jwks = { keys: [{ ...publicJwk, kid: "test-key", use: "sig", alg: "RS256" }] };

  async function token(claimOverrides = {}, key = privateKey, headerOverrides = {}) {
    const header = encode({ alg: "RS256", typ: "JWT", kid: "test-key", ...headerOverrides });
    const payload = encode({
      iss: issuer, aud: audience, sub: "user-123",
      iat: now - 10, exp: now + 300, ...claimOverrides
    });
    const input = header + "." + payload;
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(input));
    return input + "." + toBase64Url(signature);
  }

  await t.test("accepts a valid token and returns issuer plus subject", async () => {
    const result = await verifyOidcJwt(await token(), { issuer, audience, jwks, nowSeconds: now });
    assert.deepEqual(result, { valid: true, identity: { issuer, subject: "user-123" } });
  });
  await t.test("rejects an invalid signature", async () => {
    await assert.rejects(async () => verifyOidcJwt(await token({}, otherPrivateKey), {
      issuer, audience, jwks, nowSeconds: now
    }), /TOKEN_SIGNATURE_INVALID/);
  });
  await t.test("rejects a wrong issuer", async () => {
    await assert.rejects(async () => verifyOidcJwt(await token(), {
      issuer: "https://wrong.example.test", audience, jwks, nowSeconds: now
    }), /TOKEN_ISSUER_INVALID/);
  });
  await t.test("rejects a wrong audience", async () => {
    await assert.rejects(async () => verifyOidcJwt(await token(), {
      issuer, audience: "wrong-audience", jwks, nowSeconds: now
    }), /TOKEN_AUDIENCE_INVALID/);
  });
  await t.test("accepts an audience array containing the configured audience", async () => {
    const result = await verifyOidcJwt(await token({ aud: ["other", audience] }), {
      issuer, audience, jwks, nowSeconds: now
    });
    assert.equal(result.identity.subject, "user-123");
  });
  await t.test("rejects expired and not-yet-valid tokens", async () => {
    await assert.rejects(async () => verifyOidcJwt(await token({ exp: now - 120 }), {
      issuer, audience, jwks, nowSeconds: now
    }), /TOKEN_EXPIRED/);
    await assert.rejects(async () => verifyOidcJwt(await token({ nbf: now + 120 }), {
      issuer, audience, jwks, nowSeconds: now
    }), /TOKEN_NOT_YET_VALID/);
  });
  await t.test("rejects unsupported algorithms, critical extensions and unencoded payload mode", async () => {
    for (const headers of [
      { alg: "none" },
      { crit: [] },
      { crit: ["b64"] },
      { b64: false }
    ]) {
      await assert.rejects(async () => verifyOidcJwt(await token({}, privateKey, headers), {
        issuer, audience, jwks, nowSeconds: now
      }), /TOKEN_ALGORITHM_REJECTED/);
    }
    await assert.rejects(async () => verifyOidcJwt(await token({}, privateKey, { kid: "unknown" }), {
      issuer, audience, jwks, nowSeconds: now
    }), /SIGNING_KEY_NOT_FOUND/);
  });
  await t.test("rejects RSA signing keys with a modulus below 2048 bits", async () => {
    const weakPair = await crypto.subtle.generateKey({
      name: "RSASSA-PKCS1-v1_5", modulusLength: 1024,
      publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"
    }, true, ["sign", "verify"]);
    const weakJwk = await crypto.subtle.exportKey("jwk", weakPair.publicKey);
    const header = encode({ alg: "RS256", typ: "JWT", kid: "weak-key" });
    const payload = encode({
      iss: issuer, aud: audience, sub: "user-123",
      iat: now - 10, exp: now + 300
    });
    const input = header + "." + payload;
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", weakPair.privateKey, encoder.encode(input));
    const weakToken = input + "." + toBase64Url(signature);
    await assert.rejects(async () => verifyOidcJwt(weakToken, {
      issuer, audience,
      jwks: { keys: [{ ...weakJwk, kid: "weak-key", use: "sig", alg: "RS256" }] },
      nowSeconds: now
    }), /SIGNING_KEY_NOT_FOUND/);
  });
  await t.test("rejects malformed JWK key_ops declarations", async () => {
    const signedToken = await token();
    for (const keyOps of ["verify", [], ["sign"]]) {
      const malformedJwks = {
        keys: [{ ...jwks.keys[0], key_ops: keyOps }]
      };
      await assert.rejects(async () => verifyOidcJwt(signedToken, {
        issuer, audience, jwks: malformedJwks, nowSeconds: now
      }), /SIGNING_KEY_NOT_FOUND/);
    }
  });
  await t.test("rejects non-signing JWK use and incompatible declared algorithm", async () => {
    const signedToken = await token();
    for (const overrides of [{ use: "enc" }, { alg: "PS256" }]) {
      const invalidJwks = { keys: [{ ...jwks.keys[0], ...overrides }] };
      await assert.rejects(async () => verifyOidcJwt(signedToken, {
        issuer, audience, jwks: invalidJwks, nowSeconds: now
      }), /SIGNING_KEY_NOT_FOUND/);
    }
  });
  await t.test("rejects missing subjects and missing verifier configuration", async () => {
    await assert.rejects(async () => verifyOidcJwt(await token({ sub: "" }), {
      issuer, audience, jwks, nowSeconds: now
    }), /TOKEN_SUBJECT_INVALID/);
    await assert.rejects(async () => verifyOidcJwt(await token(), {
      issuer, jwks, nowSeconds: now
    }), /IDENTITY_CONFIG_MISSING/);
  });
});
