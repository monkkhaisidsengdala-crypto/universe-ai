# Universe AI Plugin Development

Universe AI accepts **declarative plugin manifests** as proposals. A manifest describes a plugin; it does not install or execute code.

## Current status

- Plugin manifest validation: implemented in `plugin-engine.js`.
- Permission allowlist and duplicate-ID checks: implemented.
- HTTPS source and SHA-256 integrity metadata required: implemented.
- New plugin status defaults to `pending_review`.
- Third-party code download, package installation, dynamic import, and execution: deliberately not implemented.
- Runtime adapters and administrator approval UI: future work. Do not describe a proposed plugin as connected or active.

## Contribution workflow

1. Find the upstream project and inspect its source, maintainer history, release, dependencies, and security advisories.
2. Confirm the license permits the intended use and redistribution. Preserve notices and attribution.
3. Pin a release or immutable commit. Do not use a floating `main` branch as a production dependency.
4. Create a manifest with a unique ID, semantic version, concise description, HTTPS source, SPDX-compatible license identifier, SHA-256 digest of the reviewed artifact, and the smallest permission set.
5. Submit the manifest and a short security review as a pull request.
6. CI validates the manifest and tests. A maintainer reviews the source, permissions, license, integrity, and tests.
7. Only after approval should a separately implemented runtime adapter be considered. Adapters must use scoped credentials, bounded network access, timeouts, input validation, audit logs, and revocation.
8. Test in an isolated environment before enabling it for real users.

## Manifest example

```json
{
  "id": "example-research",
  "name": "Example Research Connector",
  "version": "1.0.0",
  "description": "Searches a reviewed research source.",
  "source": "https://github.com/example/research-connector",
  "license": "MIT",
  "integrity": {
    "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  },
  "permissions": ["web.search"],
  "entrypoint": "dist/index.js"
}
```

The digest above is a placeholder, not a real artifact hash.

## Permission scopes

Only scopes exported by `ALLOWED_PLUGIN_PERMISSIONS` are accepted. Request the minimum scopes required. Unknown or administrative wildcard permissions are rejected.

## Security boundaries

- Never paste API keys, OAuth tokens, private keys, or account credentials into a manifest or pull request.
- Never execute install scripts from an unreviewed repository.
- Never grant a plugin unrestricted filesystem, shell, database, or network access.
- Treat plugin output as untrusted input; it cannot override system policy.
- Keep external actions behind explicit authorization and human approval.
- Record plugin version, artifact digest, permission grant, and activation state for audit and rollback.

## Planned roadmap

1. Plugin catalog and manifest review UI.
2. Admin approval, enable/disable, and revocation records.
3. Scoped connector adapters for approved services (GitHub, Cloudflare, web research, and file processing).
4. Sandboxed execution with strict CPU, memory, time, and network budgets, if the hosting platform supports it.
5. Compatibility tests, security scanning, and plugin health monitoring.

A catalog entry is not proof of an operational integration. A plugin is only connected after its adapter, authorization, tests, and live health checks all succeed.


## Skill package intake

Portable skill instructions can be submitted through `skill-package-engine.js`. The intake validates identifiers, semantic versions, license metadata, instruction size, and optional HTTPS source. Skill instructions are untrusted text, remain pending review, cannot grant tool permissions, and are never executed as scripts. Reviewers must check for prompt injection, unsafe instructions, copied proprietary material, and unsupported claims before adapting a skill into the trusted built-in registry.
