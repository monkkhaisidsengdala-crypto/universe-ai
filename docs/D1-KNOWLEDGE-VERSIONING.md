# D1 Knowledge Versioning — Production Runbook

This runbook covers migration `0005_knowledge_versions.sql` for the Cloudflare D1 database `universe-ai-memory`.

## Safety and current state

- Migration 0005 creates the `knowledge_versions` table and two indexes. It does not drop or rewrite existing knowledge rows.
- The Worker approval/version-history and rollback features depend on this table.
- The repository commit and a successful Worker build do **not** prove that the production D1 migration has been applied.
- Run the commands below only from an authenticated operator environment with access to the intended Cloudflare account. Never paste API tokens or secrets into chat, source files, or command history.

## 1. Confirm the target database and pending migrations

From the repository root:

```sh
npx wrangler d1 migrations list universe-ai-memory --remote
```

Confirm the database name and ID against `wrangler.jsonc` and the Cloudflare dashboard. Review the pending migration list. Do not proceed if the target account/database is ambiguous or if earlier migrations are unexpectedly pending.

## 2. Review the migration

Inspect `migrations/0005_knowledge_versions.sql`. It is additive and uses `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`.

Expected table columns:
- `id` (primary key)
- `knowledge_id`
- `version` (positive integer)
- `title`, `content`
- `source`, `category`, `confidence`, `status`
- `change_type`, `created_at`

A unique constraint prevents duplicate version numbers for the same knowledge record.

## 3. Apply the migration

Only after confirming the target and reviewing pending migrations:

```sh
npx wrangler d1 migrations apply universe-ai-memory --remote
```

Review Wrangler's output and confirm that migration `0005_knowledge_versions.sql` is reported as applied. Do not treat a successful GitHub Actions build as migration evidence.

## 4. Verify the production schema

Run a read-only schema query:

```sh
npx wrangler d1 execute universe-ai-memory --remote --command="PRAGMA table_info(knowledge_versions);"
```

Then verify the indexes:

```sh
npx wrangler d1 execute universe-ai-memory --remote --command="PRAGMA index_list(knowledge_versions);"
```

Finally, re-run the migration list command and confirm 0005 is no longer pending.

## 5. Verify the API safely

Use a reviewer credential only from the authorized secret manager/environment. Do not expose the credential in a browser URL, screenshots, logs, or a shared terminal transcript.

- `GET /api/knowledge/versions?id=<knowledge-id>` — should return an empty history or existing snapshots, not a missing-table error.
- `GET /api/knowledge/versions/diff?id=<knowledge-id>&from=1&to=2` — should validate the selected versions and return a read-only diff when both exist.
- `POST /api/knowledge/versions/rollback` — do not test against valuable production knowledge without an explicitly approved test record and a reviewer-authorized change window. The request requires `knowledgeId`, positive `version`, and `confirm: "ROLLBACK"`.

Rollback appends a new `change_type='rollback'` version and preserves prior snapshots. It is not a delete operation. The endpoint is reviewer-authenticated.

## 6. Stop conditions

Stop and investigate if:
- Wrangler shows an unexpected Cloudflare account or D1 database.
- Earlier migrations are pending unexpectedly.
- Migration 0005 reports an error.
- The schema or indexes differ from the expected structure.
- The API reports a missing table or database error after migration.
- The Worker deployment does not include the matching rollback code.

## Completion record

Record the operator, UTC time, confirmed database name/ID, Wrangler migration output, schema verification output, and deployed Worker commit in the team's change log. Do not record credentials.

**Status policy:** Until the steps above are completed and evidenced, production migration status must remain "not verified".