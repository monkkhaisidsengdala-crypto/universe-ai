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
