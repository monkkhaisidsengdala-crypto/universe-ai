import test from "node:test";
import assert from "node:assert/strict";
import { authenticateCloudflareAccess } from "../cloudflare-access-auth.js";

const team = "https://universe-test.cloudflareaccess.com";

test("Cloudflare Access request authentication configuration and token gates", async t => {
  await t.test("requires the signed Access assertion header", async () => {
    const result = await authenticateCloudflareAccess(new Request("https://example.test/api/memory"), {
      TEAM_DOMAIN: team, POLICY_AUD: "test-aud"
    }, async () => { throw new Error("must not fetch without token"); });
    assert.deepEqual(result, { success: false, status: 401, error: "ACCESS_TOKEN_REQUIRED" });
  });

  await t.test("fails closed when team domain or audience is missing or unsafe", async () => {
    for (const env of [
      { POLICY_AUD: "test-aud" },
      { TEAM_DOMAIN: "https://attacker.example", POLICY_AUD: "test-aud" },
      { TEAM_DOMAIN: "http://universe-test.cloudflareaccess.com", POLICY_AUD: "test-aud" },
      { TEAM_DOMAIN: team, POLICY_AUD: "" }
    ]) {
      const request = new Request("https://example.test/api/memory", {
        headers: { "cf-access-jwt-assertion": "not.a.jwt" }
      });
      const result = await authenticateCloudflareAccess(request, env, async () => {
        throw new Error("must not fetch with invalid configuration");
      });
      assert.deepEqual(result, { success: false, status: 503, error: "ACCESS_IDENTITY_NOT_CONFIGURED" });
    }
  });

  await t.test("rejects malformed token and does not follow redirects to a different JWKS host", async () => {
    let called = 0;
    const request = new Request("https://example.test/api/memory", {
      headers: { "cf-access-jwt-assertion": "bad.token.value" }
    });
    const result = await authenticateCloudflareAccess(request, {
      TEAM_DOMAIN: team, POLICY_AUD: "test-aud"
    }, async (url, options) => {
      called++;
      assert.equal(url, team + "/cdn-cgi/access/certs");
      assert.equal(options.redirect, "error");
      return new Response(JSON.stringify({ keys: [{ kty: "RSA", kid: "test" }] }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    });
    assert.equal(called, 1);
    assert.deepEqual(result, { success: false, status: 401, error: "ACCESS_TOKEN_INVALID" });
  });

  await t.test("does not share an in-flight JWKS request across different Access issuers", async () => {
    const teamA = "https://team-a.cloudflareaccess.com";
    const teamB = "https://team-b.cloudflareaccess.com";
    const calls = [];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const fetchImpl = async url => {
      calls.push(url);
      await gate;
      return new Response(JSON.stringify({ keys: [{ kty: "RSA", kid: "test" }] }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    };
    const request = () => new Request("https://example.test/api/memory", {
      headers: { "cf-access-jwt-assertion": "bad.token.value" }
    });
    const first = authenticateCloudflareAccess(request(), {
      TEAM_DOMAIN: teamA, POLICY_AUD: "aud-a"
    }, fetchImpl);
    const second = authenticateCloudflareAccess(request(), {
      TEAM_DOMAIN: teamB, POLICY_AUD: "aud-b"
    }, fetchImpl);
    await Promise.resolve();
    await Promise.resolve();
    release();
    await Promise.all([first, second]);
    assert.deepEqual(calls.sort(), [
      teamA + "/cdn-cgi/access/certs",
      teamB + "/cdn-cgi/access/certs"
    ].sort());
  });
});
