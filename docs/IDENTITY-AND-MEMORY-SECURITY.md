# Identity and Personal Memory Security

Status: Cloudflare Access identity enforcement is implemented in this pull request and covered by automated tests. Production provider configuration, D1 migration, and end-to-end deployment verification are NOT confirmed.

## Implemented in the PR branch

- The Worker accepts only the `Cf-Access-Jwt-Assertion` header for Cloudflare Access identity.
- The assertion is verified using RS256 against the configured Access team's JWKS. The verifier checks issuer, application audience, expiry, not-before, signing key metadata, and key rotation behavior.
- `TEAM_DOMAIN` and `POLICY_AUD` are server configuration; token claims cannot select the JWKS host.
- A verified `issuer + subject` pair maps to a server-generated opaque profile ID in `user_identity_map` (migration `0011_cloudflare_access_identity_map.sql`).
- Browser-supplied `profileId` values are ignored for personal-memory and task-progress authorization.
- Authenticated chat uses the server-derived profile for personal-memory reads and writes. Unauthenticated general chat remains available without personal-memory access.
- `GET /api/memory`, `GET /api/memory/insights`, and `GET/POST /api/tasks/progress` require a verified Access identity.
- `POST /api/learn`, `POST /api/knowledge`, `POST /api/feedback/correction`, `POST /api/learning/proposals`, and `POST /api/quality/reflection` require Access identity before writing.
- Reviewer-only knowledge, approval, and diagnostic routes require the reviewer credential.
- Ordinary `POST /api/feedback` remains an anonymous rating endpoint; the summary exposes aggregate values only.

## Required database migration

Migration `0011_cloudflare_access_identity_map.sql` creates the identity mapping table. It is present in this PR branch, but this repository change does not prove it has been applied to any D1 database.

Apply it to a non-production D1 database first, then verify that:
1. A valid Access identity creates or reuses exactly one mapping.
2. Different issuer/subject pairs receive different profile IDs.
3. The same issuer/subject pair resolves to the same profile ID.
4. Database errors or missing identity configuration fail closed on protected routes.

Do not run this migration against Production as part of code-only work.

## Legacy data

The mapping table deliberately does not auto-link legacy browser-generated profile IDs. Existing memory rows are not assigned to an Access identity because there is no trustworthy proof of ownership. A separately reviewed account-linking process is required if legacy memory must be retained.

## Mandatory regression coverage

The PR test suite covers missing identity on protected routes, forged browser profile IDs, per-identity memory and task-progress isolation, and unauthenticated chat avoiding personal-memory access. JWT verifier tests cover signature and claim validation using test keys.

Before production release, also verify the deployed Worker and D1 behavior end-to-end, including:
- Missing or incorrect `TEAM_DOMAIN` / `POLICY_AUD` configuration.
- Invalid, expired, wrong-issuer, wrong-audience, and bad-signature tokens.
- Access signing-key rotation and temporary JWKS failures.
- Concurrent first-time identity mapping creation.
- Cross-account reads and writes through the actual protected hostname.

## Release gates

- Keep PRs unmerged and do not deploy until provider configuration, migration review, CI, and rollback plan are documented and approved.
- Do not run a production migration or change Cloudflare secrets as part of code-only work.
- Do not claim personal memory is production-secure until the live Worker configuration, Access application policy, migration state, and end-to-end authorization have been independently verified.
- CI passing proves the tested repository code passed in GitHub Actions; it does not prove Cloudflare Access or D1 Production configuration.
