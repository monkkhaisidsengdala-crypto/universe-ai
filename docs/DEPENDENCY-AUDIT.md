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

## License metadata review

The Developer Studio Security & Audit panel includes a read-only scanner for npm lockfile package metadata. It groups declared SPDX-like license strings into common permissive identifiers, copyleft identifiers that require human review, unknown identifiers, and missing metadata.

This is a triage aid only:
- It reads the `license` field from npm lockfile package entries; it does not fetch or inspect each package's LICENSE/NOTICE files.
- It does not interpret every valid SPDX expression or custom license reference.
- It does not determine whether a license is compatible with the project's distribution model.
- Bundled optional platform packages may appear even when they are not used in a particular deployment target.
- A copyleft flag is not automatically a violation. Review the exact license terms, linking/distribution model, notices, and applicable exceptions.

A committed, reviewed `package-lock.json` is required before the dashboard can run this scan against the repository's canonical dependency resolution.
