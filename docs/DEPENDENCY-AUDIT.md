# Dependency Security Audit

## What runs

The `Dependency Security Audit` workflow runs on:
- pushes to `main` that change `package.json`, an npm lockfile, or the workflow itself
- pull requests that change npm manifests or lockfiles
- a weekly schedule
- manual dispatch from GitHub Actions

It resolves npm dependency ranges into a temporary CI lockfile with lifecycle scripts disabled:

```sh
npm install --package-lock-only --ignore-scripts --no-audit --no-fund
npm audit --package-lock-only --audit-level=high
```

The audit queries npm's configured advisory service and fails for high or critical findings. The temporary lockfile is retained as an Actions artifact for seven days for review.

## Limitations

- There is currently no committed npm lockfile. This workflow audits a fresh resolution of the version ranges in `package.json`, not a reproducible, committed production dependency tree.
- It does not prove that the deployed Pages or Worker bundle contains the same dependency versions.
- It is not a complete license-compliance report, malware verdict, or runtime security assessment.
- The resolver does not install package contents and disables npm lifecycle scripts. The workflow does not deploy or modify production.
- Review audit findings before changing dependencies; do not blindly suppress advisories.

## Next hardening step

Commit and review a project-owned `package-lock.json`. Then use `npm ci --ignore-scripts` in CI and audit that exact committed dependency tree. Review license obligations separately before distribution.
