# Universe AI

Universe AI is a mobile-friendly AI chat frontend connected to a Cloudflare Worker API.

## Live services

- Frontend: https://universe-ai.pages.dev/
- Worker API: https://universe-ai-api.monkkhaisidengdala.workers.dev/
- Chat endpoint: `POST /api/chat`
- Knowledge endpoint: `GET /api/knowledge`
- Knowledge submission: `POST /api/learn`
- Feedback endpoint: `POST /api/feedback`
- Quality diagnostics: `GET /api/quality/diagnostics`
- Quality trend: `GET /api/quality/metrics`
- Quality reflection intake: `POST /api/quality/reflection`
- Knowledge conflict scan: `GET /api/knowledge/conflicts`
- Human-reviewed improvement proposal: `POST /api/learning/proposals`

## Architecture

- Frontend: `index.html`, hosted on Cloudflare Pages.
- API: Cloudflare Worker, currently deployed separately from this repository.
- AI: Gemini API called from the Worker. Keep the API key in the Worker secret `GEMINI_API_KEY`; never place secrets in frontend files or GitHub.
- Persistent knowledge and feedback: Cloudflare D1, bound to the Worker as `DB`.
- Learning utilities: `learning-engine.js`.

## Learning engine

`learning-engine.js` provides reusable utilities for:
- Thai/English query normalization and keyword expansion.
- Query analysis and retrieval planning.
- HTTPS source allowlist validation.
- Creating knowledge records in `pending_review` status.
- Evidence quality scoring.
- Feedback validation and improvement suggestions.

## Modular Agent Skills

The repository now includes an extensible Agent Skills layer:
- `skill-engine.js`: allowlisted skill metadata, task matching, and progressive instruction selection.
- `skills/*/SKILL.md`: portable skill packs for communication, research, knowledge curation, feedback analysis, and software engineering.
- `tests/skill-engine.test.mjs`: Node.js tests for skill selection and safety invariants.

The format follows the open Agent Skills pattern. Skills are task instructions, not model weights or executable plug-ins. The registry never evaluates downloaded scripts. Review third-party licenses, dependencies, source, and security before adapting external skills.

**Integration status:** the skills and learning utilities are committed to GitHub, but the live Cloudflare Worker is deployed separately and does not automatically import repository modules. A Worker update is still required before these skills affect live chat responses. Do not claim live integration until the Worker is updated and tested.

Knowledge records remain pending human review. Feedback does not fine-tune Gemini or update model weights automatically.

## Quality Intelligence (4.2.0)

- Error intelligence groups low-rated feedback by task type and highlights comments that mention errors or delays. These are review signals, not automatic root-cause diagnoses.
- Knowledge conflict scanning compares up to 100 approved records for similar titles with opposite polarity or differing numeric claims. It reports possible conflicts only; it never resolves or edits knowledge automatically.
- Feedback-based improvement proposals and quality reflections are written to the existing `knowledge` table with `pending_review` status. A reviewer must approve them through the protected knowledge review API.
- Quality metrics compare the latest 25 feedback ratings with the preceding 25 available ratings. This is a descriptive trend signal, not a controlled experiment.
- Regression protection is provided by the GitHub Actions test suite (`npm test`) on pushes and pull requests.
- The Worker reads only approved knowledge for normal retrieval. Pending proposals and reflections are not used as answer context.

All improvement workflows require human review. They do not fine-tune Gemini or modify model weights.

## D1 Knowledge Versioning

See [`docs/D1-KNOWLEDGE-VERSIONING.md`](docs/D1-KNOWLEDGE-VERSIONING.md) for the reviewed production runbook for migration 0005, schema verification, and safe API checks. The migration must be applied to the intended remote D1 database before version history and rollback can be used in production; a code build alone does not apply D1 migrations.

## Deploy frontend

Cloudflare Pages can deploy the repository from GitHub. The site is static and uses no build command.

## Safety

- Never commit API keys, tokens, or other secrets.
- Keep `GEMINI_API_KEY` in Cloudflare Worker Secrets.
- Keep the D1 binding name `DB` unchanged unless the Worker code is updated too.
- Feedback is stored for evaluation; it does not train or fine-tune Gemini automatically.

## Cognitive architecture

- `cognitive-core.js`: task classification, bounded context assembly, five-stage planning, response review checklist, and pending-review reflection events.
- `docs/COGNITIVE-ARCHITECTURE.md`: architecture, safety boundaries, and production integration sequence.
- `tests/cognitive-core.test.mjs`: tests for planning, bounded history, task classification, and review safeguards.

The cognitive core coordinates the model, memory, and skills; it does not create consciousness or modify Gemini model weights. It is committed to GitHub but is not yet connected to the separately deployed production Worker. The exact Worker source must be added and integrated before these capabilities affect live responses.

 
## Evidence-Based Intelligence (4.3.0)

- Chat and core planning responses expose source attribution for retrieved approved knowledge, including stored source, confidence metadata, creation date, and a freshness label.
- Knowledge older than 365 days is flagged as stale; records without a usable date are marked unknown. This is an age warning, not proof that a record is incorrect.
- Answer/evidence comparison reports lexical overlap only. It explicitly does not claim factual verification or semantic entailment.
- Confidence bands describe stored metadata scores, not independently verified source reliability.
- The Worker prompt instructs Gemini to disclose missing, old, or uncertain evidence and never invent citations.
- No D1 schema migration is required; the feature reads the existing knowledge metadata.
- Automated tests cover evidence attribution, stale-date detection, prompt safeguards, and unsupported answers.

These diagnostics improve transparency but do not independently verify facts or fine-tune Gemini. Human review remains required for knowledge changes.

 
## Autonomous Reasoning & Memory Intelligence (4.4.0)

- `POST /api/core/reasoning` returns a deterministic multi-step workflow for the request, including ordered dependencies and structural validation. It creates a plan only; it does not execute external actions.
- `POST /api/core/plan` now also includes the validated reasoning workflow alongside the existing task plan and approved knowledge context.
- `GET /api/memory/insights?profileId=<UUID>` returns aggregate topic counts for up to the latest 50 memories without returning memory contents.
- Topic grouping is keyword-based and is a navigation aid, not semantic understanding. Memory access still uses the existing profile ID mechanism; it is not authentication.
- Approved feedback corrections continue to enter the approved knowledge retrieval path only after a human reviewer approves them. No feedback automatically changes model weights.
- Tests cover workflow ordering, input validation, aggregate-only memory insights, and invalid profile IDs.

The 4.4.0 workflow is plan-only. External actions require explicit authorization, and model weights are not modified.


## Advanced Cognitive Architecture (4.5.0)

- Reasoning workflows now include deterministic priority scores and a structural plan review that checks dependency validity and the presence of a verification step.
- `POST /api/core/assess` accepts a candidate response and up to 20 constraints, then reports keyword-overlap coverage and which terms were detected.
- `POST /api/core/plan` exposes planning priorities and structural review diagnostics.
- Constraint coverage and plan review are heuristics, not semantic verification, proof of correctness, or guarantees that a task was completed.
- No schema migration is required. No external action is executed, no feedback is auto-approved, and Gemini model weights are not changed.

## Performance and Developer Practices (4.6.0)

- Independent D1 reads for personal memories and approved knowledge now run concurrently after an optional memory write, reducing serial wait time on the chat request path.
- Each retrieval branch has independent error handling, so one failed read does not suppress the other result.
- Removed a duplicated Context Intelligence instruction from the Gemini prompt to reduce repeated prompt tokens.
- This is a structural optimization; actual latency and token savings must be measured in production before claiming a numeric improvement.
- The implementation follows Cloudflare Workers guidance: use service bindings, avoid request-scoped global state, bound work, and move non-critical work off the response path only when safe.

## Adaptive Generation Budget (4.7.0)

- Gemini output-token budget is selected by task type and complexity: 1,024 for standard general/knowledge tasks, 1,536 for standard engineering/research/planning/analysis tasks, and 2,048 for deep tasks.
- The selected budget is returned as response metadata for observability.
- This bounds unnecessary generation on simpler tasks while preserving a larger budget for complex work. Actual cost and latency effects should be measured from production usage.

## Request Performance Metrics (4.8.0)

Successful chat responses include server-side phase timings in milliseconds: database work, cognition and prompt preparation, Gemini request, response evaluation, and total request time. Metrics contain durations only and do not include message content, memory text, or secrets. Use production observations before claiming latency improvements.


## Performance Intelligence (4.9.0)

- Chat responses include a per-request performance assessment identifying the dominant measured phase, phases exceeding documented fixed thresholds, and unclassified request overhead.
- The response includes prompt character count and bounded history message count as metadata only; it does not expose prompt text or memory content.
- Thresholds are initial operational heuristics, not service-level objectives. Tune them only after collecting representative production observations.
- The endpoint explicitly reports that historical regression is not detected because no historical sample store or baseline comparison is implemented in this release.
- Tests verify the diagnostic contract and preserve the distinction between a single-request warning and a measured historical regression.

## Historical Performance Intelligence (5.0.0)

- Successful chat requests store phase durations and a generated request ID in D1. Prompts, answers, and profile IDs are not stored in this table.
- `GET /api/performance/metrics?limit=100` compares the newest half of the returned samples with the preceding half and reports phase averages, p50/p95 latency, dominant phases, and a regression signal.
- Regression is flagged only when each half has at least five samples, the recent average is more than 20% slower, and the absolute increase is at least 100 ms. This is an operational signal, not causal proof or a controlled benchmark.
- Samples older than 30 days are deleted during chat metric writes. The query is bounded to at most 200 recent samples.
- Apply `migrations/0003_performance_metrics.sql` to D1 before expecting historical samples. Until applied, chat remains available and metric writes degrade gracefully; the history endpoint returns `PERFORMANCE_METRICS_NOT_READY`.


## Latency-Aware Generation Budget (5.1.0)

- Standard general and knowledge requests use a 768-token output ceiling; standard engineering, research, planning, and analysis requests use 1,280; deep tasks use 1,792.
- This reduces maximum generation headroom compared with 5.0.0 while preserving larger budgets for complex tasks.
- A lower maximum does not guarantee a faster response: actual latency depends on generated length, provider load, network conditions, and model behavior.
- Monitor production latency and answer quality together before making further reductions. No model weights are changed and no additional D1 migration is required.


## Safe Plugin Registry (proposal workflow)

- `plugin-engine.js` validates declarative plugin manifests, semantic versions, HTTPS sources, SHA-256 integrity metadata, and allowlisted permission scopes.
- `tests/plugin-engine.test.mjs` covers invalid manifests, duplicate IDs, permission escalation, and non-executable registry behavior.
- `docs/PLUGIN_DEVELOPMENT.md` documents how to review and contribute third-party developer tools and skill packages.
- Submitted plugins remain `pending_review`. The registry does not download, install, dynamically import, or execute third-party code.
- A catalog entry is not an active integration. Runtime adapters, scoped authorization, sandboxing, and live health checks are required before claiming a connector is operational.
- `skill-package-engine.js` validates portable skill instruction packages as untrusted proposals; skills cannot grant tool permissions or execute scripts. See `docs/PLUGIN_DEVELOPMENT.md`.


## Skill APIs (Worker 5.5.0)

- `GET /api/skills` returns the built-in skill catalogue metadata without exposing internal instructions.
- `POST /api/skills/match` accepts `{ "message": "...", "limit": 3 }` and returns up to five matching skill metadata records.
- Matching is currently deterministic keyword-trigger matching, not semantic classification.
- These APIs do not execute skill scripts or load third-party code. External skill packages remain pending review through the separate skill intake module.


## Security hardening (Worker 5.6.0)

Gemini upstream failures return stable public error codes and generic user-facing messages. Provider error text and network exception details are retained only in server-side logs and are not returned in API response bodies. Regression tests cover both upstream HTTP errors and network exceptions.


## Autonomous Tool Orchestrator (1.0.0)

- `GET /api/tools/catalog` lists built-in allowlisted tool descriptors and read/write risk.
- `POST /api/tools/plan` accepts a goal and optional tool IDs, returning a bounded plan with approval requirements.
- Unknown tool IDs and oversized requests are rejected. Arbitrary URLs, shell commands, code, and executable payloads are not accepted.
- This release is plan-only: it does not invoke GitHub, mutate D1, execute code, merge changes, or deploy. Runtime adapters, scoped authorization, audit logging, and enforced approval are required before execution.
- Human approval is required for write operations; automatic deployment and arbitrary code execution remain disabled.


## Reasoning-to-tool planning integration (1.1.0)

- `POST /api/core/reasoning` now returns both the reasoning workflow and an allowlisted tool plan for the same user goal.
- The response explicitly reports `executionEnabled: false`; this integration only proposes tools and never invokes adapters or changes external state.
- Regression coverage verifies CI evidence and repository-proposal selection while asserting that no execution occurs.


## GitHub read-only adapter (1.0.0)

- `GET /api/github/commit?sha=<40-character-commit-sha>` returns a bounded commit summary and workflow runs for that exact SHA.
- The adapter uses a fixed repository allowlist, HTTPS GitHub API endpoints, an eight-second timeout, and rejects malformed or mismatched SHAs.
- The adapter is read-only: it cannot create branches, write files, merge pull requests, access secrets, or deploy.
- An optional `GITHUB_TOKEN` may be configured server-side for rate limits; never send tokens from clients.


## GitHub commit comparison (read-only)

- `GET /api/github/compare?base=<40-character-sha>&head=<40-character-sha>` compares two exact commits in the fixed repository.
- Returns ahead/behind/commit counts and changed-file metadata (at most 100 file entries); patch text is never returned by this endpoint.
- Both commit identities are checked against the comparison response. Requests have an eight-second timeout and optional server-side `GITHUB_TOKEN`.
- Identical SHAs return an empty comparison without a GitHub request. The adapter cannot write files, create branches, merge, access secrets, or deploy.


## Human approval gateway (v1)

- `GET/POST /api/approvals` and `POST /api/approvals/review` require a dedicated server-side `APPROVAL_REVIEW_TOKEN` of at least 24 characters.
- Only four explicit scopes are accepted; arbitrary shell, URL, code, or unlisted capabilities are rejected.
- Requests require a named resource and rationale, expire within 1–24 hours, and begin in `pending`.
- Request and audit rows are written in one D1 batch. Decisions use a conditional pending/unexpired update and a matching audit insert in one batch.
- This gateway records approval decisions only. It does not execute GitHub writes, merge pull requests, modify Cloudflare, or deploy.
- Apply `migrations/0007_approval_gateway.sql` to the D1 database and configure `APPROVAL_REVIEW_TOKEN` before using these routes. No migration or secret configuration is performed by this code change.


## Safe Code Agent review endpoint

- `POST /api/code-agent/review` connects the existing Patch Validator, in-memory Patch Sandbox, impact analysis, module dependency analysis, regression test selection, test-plan generation, and heuristic code review.
- Request body accepts a unified diff and a bounded source inventory (up to 100 files, 30,000 characters per file, 250,000 characters total).
- Returns a review report and a separate approval requirement; high-impact paths require the repository-write scope.
- This endpoint does not execute tests, apply patches, write files, create branches or pull requests, merge, or deploy. CI evidence must be retrieved from GitHub Actions independently; client-submitted test claims are not accepted.


## Identity and Personal Memory Security Gate

The current client-generated `profileId` is an identifier, not authentication. Personal memory and task-progress endpoints must not be described as account-private until verified identity is enforced server-side. See [`docs/IDENTITY-AND-MEMORY-SECURITY.md`](docs/IDENTITY-AND-MEMORY-SECURITY.md) for affected routes, the target identity design, mandatory regression tests, and release gates. No identity provider or production configuration is assumed to be active.
