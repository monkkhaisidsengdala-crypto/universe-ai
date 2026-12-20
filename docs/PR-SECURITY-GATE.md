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
