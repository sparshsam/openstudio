# ADR 0004 — OS-enforced sandbox on Linux/WSL via bubblewrap (T1), explicit opt-in for T0

- **Status:** Accepted (2026-12-28, operator decision)
- **Context:** Approval gates only see actions a harness reports; agents otherwise run as the operator's OS user and could read credentials or unrelated repositories.
- **Decision:** On Linux/WSL, runs launch inside `bwrap` user namespaces by default: read-only system dirs, the run worktree (rw), the repo `.git` (rw for commits), the harness's own config dir, private writable `$HOME`/tmp, `/proc`; the OpenStudio data dir, vault, `~/.ssh`, `~/.aws`, other repos/worktrees are not mounted; `--die-with-parent`; optional network isolation. If the sandbox is unavailable, `sandbox_unavailable` blocks runs until the operator records an explicit `allowUnsandboxed` opt-in; every run records its actual enforcement tier. macOS/Windows remain T0 with the same explicit opt-in and clear disclosure until their sandbox tiers are implemented.
- **Consequences:** Slightly more setup on Linux/WSL (bubblewrap); stronger guarantee that agents cannot read vault/database/SSH keys; harness config paths must be mounted by the adapter.
