# Pull Request Security Gate

Every pull request targeting `main` is checked by the `Universe AI tests` workflow.

## Checks

- Code quality and syntax checks.
- Automated regression tests on Node.js 22 and 24.
- On Node.js 22, dependency resolution with npm lifecycle scripts disabled, followed by `npm audit --package-lock-only --audit-level=high`.
- On pull requests, a read-only static review of the added diff lines using `code-review-core.js`.

The PR patch review fails the workflow when its input is invalid or it reports a high-severity heuristic finding. Medium and low findings are printed for human review and do not automatically fail the job.

## Scope and limitations

The patch review is heuristic, not a complete SAST engine. It can produce false positives and false negatives, and it does not analyze runtime behavior, dependency internals, deployment configuration in the live environment, or all possible secret formats. Passing the workflow is not a security certification and does not replace human review.

The workflow uses read-only repository permissions and does not apply patches, commit changes, or deploy. It uses the PR base branch diff and does not run privileged `pull_request_target` workflows.

## Required status checks

This workflow reports results for pull requests. Repository administrators must separately configure GitHub branch protection or a ruleset to require the relevant status checks before merge. This repository automation does not claim that merge blocking is enabled until that setting is verified.

## Patch impact estimate

The PR review runner also calls `patch-impact-core.js` to estimate change impact from changed paths and selected added-line signals. It reports a 0–100 heuristic score, an impact band, affected categories, and suggested checks. Database migrations, workflow files, runtime configuration, and dependency manifests receive higher weights.

The impact score is informational and does not independently approve or block a change. It is not a probability of exploitation, a vulnerability count, or a substitute for migration review, tests, or human approval. The heuristic can miss indirect dependencies and semantic effects.

## Review evidence artifacts

For pull requests, the Node.js 22 job writes a versioned JSON report and a readable Markdown summary to the runner temporary directory. The workflow uploads these files as a GitHub Actions artifact with a 30-day retention period. The report contains the commit and pull request references, heuristic impact score, affected paths, recommendations, and static review finding counts.

The workflow attempts to retrieve a non-expired evidence artifact from the most recent completed run associated with the same pull request, including completed runs whose conclusion was failure. This enables recovery comparisons as well as successful-run comparisons. It compares score, severity-band, finding-count, changed-file, test-status, error-pattern, persistent test-gap, and selected-test deltas. Artifact retention is finite and is not a permanent audit database; the first run or missing artifact has no baseline.

## Regression test intelligence

The static analyzer selects test files that directly or transitively import changed modules, and reports changed files without a directly importing test. The percentage is only a direct-import heuristic, not measured code coverage. It does not execute only the selected tests: CI continues to run the full regression suite. Treat the selection as a review aid and confirm behavioral coverage manually.

## Test gap prioritization

The regression analyzer ranks modules without a direct test import using path-name signals and the number of known dependents, then suggests test dimensions (for example authorization, invalid inputs, persistence failures, or prompt boundaries). It also inventories repository JavaScript modules without direct test imports. These are review candidates, not proof that a module is untested: integration tests, indirect test harnesses, runtime-loaded modules, or non-JavaScript tests may cover them. Scores are heuristic priorities, not measured defect probability or code coverage.


## Automated test execution intelligence

For pull requests, the review runner derives a bounded list of affected test files from the static local-module graph. It accepts only existing graph-selected files under the recognized test directories and test/spec filename conventions, caps the selected set at 30, and invokes Node's test runner with an argument array and `shell: false`. It then runs the complete `npm test` suite and records both outcomes and elapsed time in the JSON/Markdown security evidence artifact.

The runner uses fixed commands only; it does not execute commands supplied by a contributor or a generated AI patch. A selected-test or full-suite failure blocks the PR review job. If no affected tests are identified, the selected stage is marked not-applicable while the full suite still runs. The workflow already runs quality checks and the full suite before the PR review step, so this additional full-suite run is deliberate evidence captured in the review artifact.

The selected-test list remains a static-import heuristic and may miss runtime-loaded or indirect coverage. Test execution results prove only that the recorded commands completed in that CI environment; they are not a guarantee of correctness or security.


## Test failure intelligence

The PR evidence report now includes a bounded triage summary derived from the actual selected-test and full-suite execution statuses, changed paths, and statically impacted dependents. It identifies likely review areas (such as security, API, data, AI, UI, or delivery) and suggests focused follow-up checks. This is correlation-based triage, not root-cause analysis: it does not claim which individual assertion failed unless the test runner output is separately inspected, and it does not auto-edit code. Reports remain GitHub Actions artifacts with finite retention; no permanent cross-run failure database or automatic baseline retrieval is configured.

## Cross-run test history

For pull requests, the Node.js 22 job looks for the most recent completed prior run associated with the same pull request (including failed runs with an uploaded artifact), then downloads its non-expired security evidence artifact when available. The current report compares impact, static findings, test execution status, failure areas, and failed stages against that explicit prior report. The artifact is retained for 30 days; if no eligible artifact is available (including the first run), the comparison is omitted. This is bounded artifact-based history, not a permanent database, and GitHub API permissions/rate limits or artifact expiry can prevent retrieval. The comparison detects changed categories and stages, not repeated assertion-level root causes.

## Test root-cause evidence

The PR runner passes bounded stdout/stderr from the selected regression run and full test suite to `test-root-cause-core.js`. The analyzer strips ANSI/control characters, redacts several common credential patterns, keeps a small number of matching error lines, and classifies recognizable patterns such as assertion, type/null-reference, syntax, timeout, network/service, and permission failures. It records likely classes, related changed/dependent files, and suggested follow-up checks in the evidence report.

This is log-pattern triage only. It does not prove the causal code path, identify a unique faulty line, or generate/apply a code fix. Secret redaction is best-effort and cannot recognize every secret format; full CI logs remain the authoritative diagnostic source and must be reviewed carefully. The analyzer does not send logs to an external AI service.

## Fix proposal and regression generation

The PR evidence runner now passes root-cause log classifications, changed paths, impacted dependents, and statically selected tests to `fix-proposal-core.js`. It produces bounded, category-specific review suggestions and regression test dimensions, plus acceptance criteria. The report stores these proposals for human review.

This generator is deterministic guidance based on log patterns and path metadata; it is not a generative AI diagnosis, does not prove causality, and does not author or apply source patches. It does not execute the suggested test cases separately. The existing CI-selected tests and full suite remain the actual executed evidence. A maintainer must verify the diagnosis, author or review the tests, inspect the patch, and approve any change.

## Cross-run regression pattern intelligence

When a prior artifact is available, the report compares recurring and newly observed failure-stage/error-class pairs, resolved patterns, persistent and newly observed test-gap candidates, resolved gaps, and selected tests appearing in both runs. This is a comparison of bounded report metadata, not a permanent defect database or proof that a particular code change caused a failure. A missing/expired artifact, GitHub API limitations, or unavailable pull-request association means the comparison is omitted.
