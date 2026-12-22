# Approval Audit Chain pre-activation runbook (migrations 0007–0010)

## Purpose and safety boundary

This runbook prepares the D1 schema for the approval gateway and append-only audit hash chain. It does **not** authorize production activation. The production state remains unverified until an operator captures evidence from the actual Cloudflare account and D1 database.

Hard rules:

- Keep `APPROVAL_AUDIT_CHAIN_ENABLED` unset or `false` throughout migration and verification.
- Do not deploy a Worker version that enables the flag during this runbook.
- Never run migrations against a guessed database, a preview database, or a local database when the intended target is production.
- Do not infer that a migration ran from the presence of its SQL file in Git.
- Do not backfill legacy audit rows as part of migration 0009. The migration explicitly stages storage only.
- Approval review still does not execute the approved action; keep that separation intact.

## Migration inventory

| Order | File | Purpose | Important effect |
|---|---|---|---|
| 1 | `migrations/0007_approval_gateway.sql` | Approval requests and legacy audit log | Creates `approval_requests`, `approval_audit_log`, and their indexes |
| 2 | `migrations/0008_patch_bound_approvals.sql` | Bind approvals to reviewed code | Adds patch digest, base commit, target branch, and files metadata to `approval_requests` |
| 3 | `migrations/0009_approval_audit_hash_chain.sql` | Hash-chain storage and SQLite guards | Creates global genesis head, chain entries, indexes, append sequencing and entry append-only triggers; does not backfill or activate Worker writes |
| 4 | `migrations/0010_protect_approval_audit_chain_head.sql` | Protect the singleton chain head | Allows head advancement only when it matches the next appended entry; prevents head deletion |

Migration 0008 uses `ALTER TABLE ADD COLUMN` without `IF NOT EXISTS`; do not reapply it blindly. Confirm the live schema before deciding whether it has already been applied.

## Phase 0 — identify and freeze the target

1. Confirm the intended Cloudflare account and D1 database in the Cloudflare dashboard.
2. Compare the D1 database name and ID with `wrangler.jsonc` (`universe-ai-memory`, ID `73771612-9ff5-45c7-9b2b-36957d77d545`). Treat a mismatch as a hard stop; do not edit the config to force a match without an approved change.
3. Confirm the deployed Worker name and environment. The repository config names `universe-ai-api`; this is not proof that it is deployed.
4. Confirm the D1 binding uses the default `d1_migrations` bookkeeping table (the current `wrangler.jsonc` does not override `migrations_table`). If the configured table differs, stop: update the readiness inspector and tests to the explicitly configured table before proceeding.
5. Verify the production secret/configuration state without printing secret values. Confirm the audit-chain flag is absent or explicitly false.
6. Record operator, UTC timestamp, account, database name/ID, Worker environment, current deployment version/commit, and evidence links.

**STOP** if account, database ID, environment, or current deployment cannot be independently confirmed.

## Phase 1 — backup and baseline

1. Take a D1 backup/export using the Cloudflare-supported backup procedure for the target database.
2. Confirm the backup completed, is retrievable, and record its identifier/time. A command returning success without a retrievable backup is not sufficient.
3. Capture a baseline schema inventory and row counts for existing approval/audit tables, if present.
4. Record whether each migration's resulting tables/columns/triggers/indexes already exist. Do not use `CREATE TABLE IF NOT EXISTS` as proof that a migration was previously applied.
5. Preserve the legacy `approval_audit_log`; do not truncate or rewrite it.

No migration should proceed until backup evidence and target identity are recorded.

## Phase 2 — apply migrations in order

Use the confirmed production target and Wrangler configuration. First inspect the pending migration list and confirm that migrations 0007–0010 are the only pending migrations in the intended sequence; confirm all earlier migrations are already recorded. The D1 migration ledger is the provenance source and uses the configured bookkeeping table (default: `d1_migrations`).

```sh
npx wrangler d1 migrations list universe-ai-memory --remote
npx wrangler d1 migrations apply universe-ai-memory --remote
npx wrangler d1 migrations list universe-ai-memory --remote
```

These commands are operational examples, **not an instruction to run now**. Use them only after Phase 0–1 are signed off and the pending list has been independently reviewed. Wrangler applies pending migrations in numeric order and records their names in `d1_migrations`; it does not provide a safe single-file apply option for this sequence. Stop if any migration other than 0007–0010 is pending, if an earlier migration is unrecorded, or if the live schema suggests any of these migrations was manually/partially applied. Migration 0008 is non-idempotent; do not retry it blindly.

After the apply operation, capture the command output and verify that the D1 migration ledger records the exact filenames `0007_approval_gateway.sql`, `0008_patch_bound_approvals.sql`, `0009_approval_audit_hash_chain.sql`, and `0010_protect_approval_audit_chain_head.sql`. Confirm with a read-only query: `SELECT name FROM d1_migrations WHERE name IN ('0007_approval_gateway.sql','0008_patch_bound_approvals.sql','0009_approval_audit_hash_chain.sql','0010_protect_approval_audit_chain_head.sql') ORDER BY name;` The result must contain all four names. Then query the resulting schema. Never manually insert bookkeeping rows to manufacture provenance.

## Phase 3 — verify schema readiness

Run the repository's readiness endpoint/check against the same D1 binding and deployment environment, with the activation flag still disabled. A green schema check is necessary but not sufficient.

Expected conditions:

- D1 binding responds to `SELECT 1`.
- The configured D1 migration bookkeeping table records all four exact migration filenames; missing ledger entries are a hard failure, even if the schema objects appear to exist.
- Migration 0007 tables and columns exist.
- Migration 0008 patch-binding columns exist.
- Migration 0009 chain head and entry tables exist.
- All six chain triggers exist: validate append, advance head, reject entry update, reject entry delete, validate head advancement, reject head deletion.
- Required indexes exist with the exact ordered columns from migrations 0007–0009 (`status, created_at`; `request_id, created_at`; `patch_sha256, base_commit_sha`; and unique `audit_id`). A same-named index on different columns is not sufficient.
- Global head is exactly sequence `0` with the all-zero 64-character genesis hash for a newly created, empty chain.
- `APPROVAL_AUDIT_CHAIN_ENABLED` is not true.

If the chain head is non-zero, do not expect genesis readiness; investigate and use the full chain verifier. Never reset the head or delete entries to make the check pass.

The readiness check verifies the observed schema shape, D1 migration-ledger provenance, and empty-chain baseline. It cannot prove backup validity, correct Cloudflare account selection, or human approval. A green result is not activation authorization.

### Read-only readiness endpoint invocation

After confirming the deployed Worker hostname and reviewer-token configuration, call the endpoint with the reviewer token supplied through a protected environment variable. Do not paste the token into tickets, chat, shell transcripts, or evidence artifacts.

```sh
: "${APPROVAL_REVIEW_TOKEN:?Set the reviewer token in the protected environment}"
READINESS_URL="https://<confirmed-worker-host>/api/approvals/readiness"
status=$(curl --silent --show-error \
  --output readiness-response.json \
  --write-out '%{http_code}' \
  --header "Authorization: Bearer ${APPROVAL_REVIEW_TOKEN}" \
  "$READINESS_URL")
printf 'Readiness HTTP status: %s\\n' "$status"
jq '{success, ready, activationAllowed, checks}' readiness-response.json
```

Interpret the response strictly:

- HTTP 200 is acceptable only when `ready` is true and every check passes.
- HTTP 503 means preflight is blocked; inspect failed check names/details and stop.
- In every response, `activationAllowed` must remain false. A ready result is not approval to enable the feature.
- Store only a redacted response and the exact Worker commit/environment as evidence. Never store the bearer token.
- This request is read-only; do not substitute a write test against production.

## Phase 4 — functional verification before any activation decision

1. Run the Node.js 22 and 24 quality and regression suites.
2. Verify the chain append/verify tests, including tamper, missing-head, count mismatch, sequence overflow, and append-only trigger cases.
3. In a non-production D1 database, apply the migrations and exercise one controlled append, then verify the chain and legacy audit-row linkage.
4. Confirm update/delete attempts against chain entries are rejected by SQLite triggers in the non-production database.
5. Confirm failure modes remain fail-closed when a table, trigger, head, or D1 binding is missing.
6. Confirm no route performs the approved GitHub/Cloudflare action merely because an approval record is approved.

Do not use production writes as a test.

## Phase 5 — activation gate (separate change and approval)

Activation is a separate change, not part of this migration run. Require all of the following as recorded evidence:

- Correct production Cloudflare account, Worker, D1 database name and ID.
- Verified, retrievable backup and rollback/restore owner.
- Migrations 0007, 0008, 0009 and 0010 verified against the production D1 schema.
- Readiness check fully green and activation flag still disabled during preflight.
- Functional tests and exact-commit CI evidence passing.
- Audit-chain integrity verifier passes for the actual retained history, not only the empty genesis state.
- Independent human approval of the activation change and a documented maintenance window.
- A rollback plan that disables chain writes without deleting audit data; database restore is reserved for an approved recovery procedure.

Only after this checklist is signed off may a separate reviewed deployment change set `APPROVAL_AUDIT_CHAIN_ENABLED=true`. Verify the deployed environment and perform a read-only integrity check immediately afterward. This runbook itself never changes the flag.

## Abort and recovery

- If any precondition fails: leave the flag disabled, stop, preserve logs, and report the failed check.
- If a migration partially applies: do not rerun blindly. Inspect sqlite_master and PRAGMA table_info, compare with the migration SQL, and prepare a reviewed forward-repair plan.
- If chain integrity fails or the head is unexpected: stop writes, keep evidence, and investigate. Never delete/reseed chain rows or reset the head to manufacture a green result.
- If deployment/configuration is uncertain: treat production as not ready. Do not infer Cloudflare state from repository configuration.

## Evidence record template

Record in the change/incident ticket:

- Operator and independent approver:
- UTC start/end:
- Cloudflare account identifier (non-secret):
- D1 database name and ID:
- Worker name/environment and deployed commit:
- Backup/export identifier and retrieval confirmation:
- Migration 0007 result/evidence:
- Migration 0008 result/evidence:
- Migration 0009 result/evidence:
- Migration 0010 result/evidence:
- Readiness check output:
- Chain verification output and checked sequence:
- Node 22/24 CI run URL and commit:
- Activation flag observed state:
- Decision: **NOT ACTIVATED / APPROVED FOR SEPARATE CHANGE**
