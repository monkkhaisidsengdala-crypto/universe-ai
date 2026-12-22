# Identity and Personal Memory Security

Status: design and implementation gate; no authentication provider is currently configured or verified.

## Current security finding

The standalone Worker accepts a client-supplied `profileId` UUID. UUID format validation and SQL parameter scoping prevent malformed identifiers and accidental unscoped queries, but they do not prove that the caller owns the identifier. The frontend creates the UUID in `localStorage`, which is client-controlled and is not an authentication credential.

Do not describe personal memory as private, account-bound, or authenticated until the controls below are implemented and verified against the deployed Worker.

## Affected routes and data

- `POST /api/chat`: both Gemini and internal modes accept `body.profileId` for personal-memory writes and reads.
- `GET /api/memory` and `GET /api/memory/insights`: accept `profileId` from the query string.
- `GET/POST /api/tasks/progress`: accept `profileId` from the query string/body for task snapshot reads and writes.
- Frontend `index.html`: creates and stores `universe_profile_id` in localStorage; this value must never be treated as proof of identity.
- `POST /api/feedback`: stores question and answer text globally without an authenticated owner. Review retention, minimization, and access controls separately before treating feedback as private user data.

## Required target design

1. Select and configure a real identity provider (for example, Cloudflare Access or a dedicated OIDC provider). Do not invent a shared client-side secret.
2. Verify every presented identity assertion on the Worker. For Cloudflare Access, validate JWT signature against the configured issuer's JWKS, issuer, audience, expiry, not-before, and subject. Fail closed on missing configuration, invalid signature, unknown key, or invalid claims.
3. Derive the stable user identity exclusively from the verified assertion's subject (and issuer/tenant). Ignore or reject client-supplied `profileId` for authorization decisions.
4. Add a migration mapping a stable issuer+subject pair to an internal opaque profile ID with a uniqueness constraint. Never expose the internal mapping as an authentication credential.
5. Apply the same verified identity to chat memory, memory list/insights, and task progress. Ensure every read and write is scoped to the server-derived profile ID.
6. Configure exact allowed frontend origins and credential/CORS behavior. If cookie sessions are selected, add CSRF protections and secure cookie attributes. Do not enable wildcard credentialed CORS.
7. Keep unauthenticated general chat separate from personal data: if no verified identity exists, chat may continue only without reading or writing personal memory. Return explicit `memoryStatus: "disabled"` and do not silently use a client profile ID.
8. Review feedback storage separately: minimize stored question/answer content, define retention, and restrict reviewer access.

## Mandatory regression tests

- Missing identity configuration fails closed for every personal-data route.
- Missing, malformed, expired, wrong-issuer, wrong-audience, or bad-signature tokens are rejected.
- A valid token maps to exactly one server-side profile.
- A caller cannot read, write, list, or infer another subject's memories or task snapshots by changing URL/body `profileId`.
- Client-supplied `profileId` is ignored or rejected after authentication is enabled.
- Unauthenticated chat never calls personal-memory read/write helpers.
- Identity-provider key rotation and temporary JWKS failures have explicit safe behavior.
- Existing non-personal chat, health, and public knowledge behavior remains covered.

## Release gates

- Do not merge or deploy an identity implementation until provider configuration, migration review, tests, and rollback plan are documented.
- Do not run a production migration or change Cloudflare secrets as part of code-only work.
- Do not claim personal memory is secure until the live Worker configuration and end-to-end authorization have been independently verified.
- Keep this gate open while the deployed Worker build is failing or deployment state is unknown.
