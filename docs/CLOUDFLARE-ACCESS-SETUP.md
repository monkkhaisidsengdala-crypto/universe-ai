# Cloudflare Access identity integration

## What this change does

- Reads only the `Cf-Access-Jwt-Assertion` request header.
- Verifies the RS256 signature against the configured Cloudflare Access team's published JWKS.
- Requires exact configured issuer and application audience, plus valid token time claims.
- Uses `TEAM_DOMAIN` and `POLICY_AUD`; token claims never choose the JWKS host.
- Refreshes the JWKS once when a token references an unknown signing key, supporting key rotation.
- Maps the verified `issuer + subject` pair to a server-generated UUID in `user_identity_map`.
- Ignores browser-supplied `profileId` for chat memory, memory list/insights, and task progress.
- Leaves general chat available without an Access assertion, but disables personal-memory access in that request.
- Rejects protected memory and task-progress requests when Access identity or its configuration is missing.

- Requires a verified Cloudflare Access assertion before accepting `POST /api/feedback/correction`, because that route writes proposed knowledge into the human-review queue.
- Keeps ordinary rating submission (`POST /api/feedback`) separate; it remains an anonymous rating endpoint. The public feedback summary returns aggregate counts and averages only.

## Required Cloudflare Access values

1. Create or select the Cloudflare Access self-hosted application protecting the exact hostname/path used by the Universe AI API.
2. In Cloudflare One, open **Access controls → Applications**, edit that application, and copy its **Application Audience (AUD) Tag**.
3. Set Worker environment variables:
   - `TEAM_DOMAIN`: `https://<your-team-name>.cloudflareaccess.com`
   - `POLICY_AUD`: the application's AUD tag
4. Ensure the Access application policy allows only the intended users.
5. Verify requests reach the Worker through the protected hostname so Access injects `Cf-Access-Jwt-Assertion`.

Do not copy the example placeholders literally. These values are account/application-specific and are not committed to source control.

## Database migration

Apply `migrations/0011_cloudflare_access_identity_map.sql` to a non-production D1 database first, then verify identity creation and isolation before planning any production migration.

The mapping table deliberately does not auto-link legacy browser-generated profile IDs. Existing memory rows are not assigned to an Access identity because there is no trustworthy proof of ownership. A separately reviewed account-linking process is required if legacy memory must be retained.

## Rollout safety

- No production variables, Access policies, secrets, or D1 migrations are changed by this source commit.
- Do not enable personal-memory features in production until the Access application, Worker variables, migration, and end-to-end tests are independently verified.
- If Access configuration is missing or verification fails, protected personal endpoints fail closed.
