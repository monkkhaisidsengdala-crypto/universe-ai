import test from "node:test";
import assert from "node:assert/strict";
import { resolveCloudflareAccessProfile } from "../cloudflare-access-profile-core.js";

function fakeDb() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      return {
        values: [],
        bind(...values) { this.values = values; return this; },
        async run() {
          if (!sql.startsWith("INSERT OR IGNORE")) throw new Error("unexpected SQL");
          const [issuer, subject, profileId] = this.values;
          const key = issuer + "\n" + subject;
          if (!rows.has(key)) rows.set(key, { profile_id: profileId });
          return { success: true };
        },
        async first() {
          if (!sql.startsWith("SELECT profile_id")) throw new Error("unexpected SQL");
          const [issuer, subject] = this.values;
          return rows.get(issuer + "\n" + subject) || null;
        }
      };
    }
  };
}

test("Cloudflare Access profile mapping", async t => {
  await t.test("creates a stable server-owned profile for a verified identity", async () => {
    const db = fakeDb();
    const ids = [
      "123e4567-e89b-42d3-a456-426614174000",
      "123e4567-e89b-42d3-a456-426614174001"
    ];
    const identity = { issuer: "https://team.cloudflareaccess.com", subject: "user-1" };
    const first = await resolveCloudflareAccessProfile(db, identity, () => ids[0]);
    const second = await resolveCloudflareAccessProfile(db, identity, () => ids[1]);
    assert.deepEqual(first, { success: true, profileId: ids[0] });
    assert.deepEqual(second, first);
    assert.equal(db.rows.size, 1);
  });

  await t.test("keeps different subjects isolated", async () => {
    const db = fakeDb();
    const firstId = "123e4567-e89b-42d3-a456-426614174010";
    const secondId = "123e4567-e89b-42d3-a456-426614174011";
    const first = await resolveCloudflareAccessProfile(db, {
      issuer: "https://team.cloudflareaccess.com", subject: "user-1"
    }, () => firstId);
    const second = await resolveCloudflareAccessProfile(db, {
      issuer: "https://team.cloudflareaccess.com", subject: "user-2"
    }, () => secondId);
    assert.equal(first.profileId, firstId);
    assert.equal(second.profileId, secondId);
    assert.notEqual(first.profileId, second.profileId);
  });

  await t.test("rejects unverified or malformed identity input and invalid generated IDs", async () => {
    const db = fakeDb();
    assert.equal((await resolveCloudflareAccessProfile(db, null)).error, "ACCESS_IDENTITY_INVALID");
    assert.equal((await resolveCloudflareAccessProfile(db, {
      issuer: "https://team.cloudflareaccess.com", subject: ""
    })).error, "ACCESS_IDENTITY_INVALID");
    assert.equal((await resolveCloudflareAccessProfile(db, {
      issuer: "https://team.cloudflareaccess.com", subject: "user-3"
    }, () => "browser-controlled-id")).error, "PROFILE_ID_GENERATION_FAILED");
  });

  await t.test("fails closed when server-side profile ID generation throws", async () => {
    const db = fakeDb();
    const result = await resolveCloudflareAccessProfile(db, {
      issuer: "https://team.cloudflareaccess.com", subject: "user-id-generation-failure"
    }, () => { throw new Error("random source unavailable"); });
    assert.deepEqual(result, {
      success: false, status: 503, error: "PROFILE_ID_GENERATION_FAILED"
    });
    assert.equal(db.rows.size, 0, "D1 must not be touched when ID generation fails");
  });

  await t.test("treats the same subject from different issuers as different identities", async () => {
    const db = fakeDb();
    const subject = "shared-subject";
    const first = await resolveCloudflareAccessProfile(db, {
      issuer: "https://team-a.cloudflareaccess.com", subject
    }, () => "123e4567-e89b-42d3-a456-426614174020");
    const second = await resolveCloudflareAccessProfile(db, {
      issuer: "https://team-b.cloudflareaccess.com", subject
    }, () => "123e4567-e89b-42d3-a456-426614174021");
    assert.equal(first.success, true);
    assert.equal(second.success, true);
    assert.notEqual(first.profileId, second.profileId);
    assert.equal(db.rows.size, 2);
  });

  await t.test("fails closed when D1 cannot persist or retrieve the identity mapping", async () => {
    const failingDb = {
      prepare() {
        return { bind() { return {
          run: async () => { throw new Error("database unavailable"); },
          first: async () => null
        }; } };
      }
    };
    const result = await resolveCloudflareAccessProfile(failingDb, {
      issuer: "https://team.cloudflareaccess.com", subject: "user-db-failure"
    });
    assert.deepEqual(result, {
      success: false, status: 503, error: "IDENTITY_MAPPING_UNAVAILABLE"
    });
  });

  await t.test("concurrent first requests converge on one stable profile", async () => {
    const db = fakeDb();
    const identity = { issuer: "https://team.cloudflareaccess.com", subject: "simultaneous-first-login" };
    const ids = [
      "123e4567-e89b-42d3-a456-426614174030",
      "123e4567-e89b-42d3-a456-426614174031"
    ];
    const results = await Promise.all(ids.map(id =>
      resolveCloudflareAccessProfile(db, identity, () => id)
    ));
    assert.equal(results.every(result => result.success), true);
    assert.equal(results[0].profileId, results[1].profileId);
    assert.ok(ids.includes(results[0].profileId));
    assert.equal(db.rows.size, 1);
  });

});
