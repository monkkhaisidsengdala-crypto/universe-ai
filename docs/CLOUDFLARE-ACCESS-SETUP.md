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

## Chat API rate limiting

The Worker supports an optional Cloudflare Workers Rate Limiting binding named `CHAT_RATE_LIMIT`. When configured, it is checked after request validation and Access identity verification but before GitHub evidence lookup, D1 chat work, or the Gemini request.

- Authenticated requests use the server-derived Access profile ID as the key.
- Anonymous requests use Cloudflare's `CF-Connecting-IP` header; browser-supplied profile IDs are never used as rate-limit identities.
- A rejected request returns HTTP 429 with `Retry-After: 60`.
- If the binding exists but its service call fails, chat fails closed with HTTP 503.
- If the binding is absent, chat remains backward-compatible but is **not rate limited**. Do not claim abuse protection until the binding is configured and verified.

Add a `ratelimits` entry to `wrangler.jsonc` using binding name `CHAT_RATE_LIMIT`, a positive integer `namespace_id` confirmed unique in your Cloudflare account, and `simple: { "limit": 30, "period": 60 }`. Cloudflare's built-in limiter is approximate and counts separately per Cloudflare location; it is not a strict global quota. See [Cloudflare Rate Limiting documentation](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).

Do not guess or reuse a namespace ID. The account owner must choose a unique ID and configure the binding before relying on this control in production.


## Public feedback abuse protection

Ordinary rating submission at `POST /api/feedback` remains public and anonymous so users can rate answers without signing in. The Worker supports an optional Cloudflare Workers Rate Limiting binding named `FEEDBACK_RATE_LIMIT`.

- When configured, requests are keyed only by the edge-provided `CF-Connecting-IP`; no browser-supplied profile or identity is trusted.
- A rejected request returns HTTP 429 with `Retry-After: 60`.
- If the binding is present but malformed, its service call errors, or the edge client IP is unavailable, the endpoint fails closed with HTTP 503 before writing to D1.
- If the binding is absent, the endpoint remains compatible but is **not rate limited**. Do not claim public-feedback abuse protection until configured and verified.

Add a `ratelimits` entry to `wrangler.jsonc` using binding name `FEEDBACK_RATE_LIMIT`, a positive integer `namespace_id` confirmed unique in your Cloudflare account, and a conservative limit appropriate to your expected public traffic. Cloudflare's built-in limiter is approximate and per-location, not a strict global quota. Never guess or reuse a namespace ID; the account owner must configure it.


### Chat rate limiter fail-closed requirements

When `CHAT_RATE_LIMIT` is present, the Worker requires a valid `limit()` method. A malformed binding returns HTTP 503 rather than silently disabling protection. Authenticated requests use the verified server-side Access profile ID; anonymous requests require the edge-provided `CF-Connecting-IP`. Missing client IP or limiter errors return HTTP 503 before model work. If the binding is absent entirely, chat remains compatible but is not rate limited; do not claim rate-limit protection until the binding is configured and verified.


### GitHub outbound read API rate limiting

The optional `GITHUB_READ_RATE_LIMIT` binding protects `GET /api/ci/evidence`, `GET /api/github/commit`, and `GET /api/github/compare`. Configure it as a Cloudflare Workers Rate Limiting binding before claiming production protection. The Worker keys requests by the edge-provided `CF-Connecting-IP`, returns 429 with `Retry-After: 60` when limited, and fails closed with 503 for malformed bindings, missing IP, or limiter errors. If the binding is absent, these endpoints remain compatible but have no application-level rate limit.


### Chat request body bound

The chat endpoint rejects request bodies larger than 256 KiB with HTTP 413. The Worker checks a declared content length and independently counts streamed bytes, so chunked requests cannot bypass the limit. This bounds history and other JSON fields in addition to the existing message-character limit.
