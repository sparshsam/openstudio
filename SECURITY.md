# Security Policy

OpenStudio manages local processes, credentials and code repositories. We take vulnerability reports seriously.

## Reporting a vulnerability

Do **not** open a public issue for security vulnerabilities. Report privately via GitHub Security Advisories on `sparshsam/openstudio`, or email the maintainer listed on the GitHub profile. Include:

- Affected version/commit
- Description and impact
- Steps to reproduce
- Any suggested remediation

We aim to acknowledge reports within 72 hours and to release a fix or mitigation as soon as practical.

## Security model (summary)

- The daemon binds only to loopback and requires pairing/session authentication with Origin allowlisting and CSRF protection for cookie-authenticated mutations.
- Linux/WSL runs are sandboxed by default with bubblewrap (`bwrap`) user namespaces: only the run worktree, the repository `.git` directory, the harness's own config directory and read-only system directories are visible; the OpenStudio data directory, vault, SSH keys and other repositories are not mounted.
- Platforms without a sandbox backend (or Linux/WSL without usable `bwrap`) run **unsandboxed** only after an explicit per-workspace/agent opt-in is recorded; the UI labels these runs and refuses silent fallback.
- Secrets are encrypted at rest (AES-256-GCM), with the master key in the OS credential store or passphrase-derived when unavailable. Secrets are write-only via the API and redacted from logs/events.
- Agents run in their own process tree and git worktree. Stop/halt kills the entire process tree with escalation and is enforced by the engine even if an adapter is unresponsive.
- Adapters never receive permission-bypass flags. Approvals gate non-allowlisted commands, git push, integration actions and budget overrides; gates fail closed.
- No telemetry, no hosted backend.

Full threat model: `docs/Security.md`.
