# Security

OpenStudio manages processes, code repositories and credentials on your machine. This document is the working threat model and the security guarantees the implementation provides — including where those guarantees are weaker.

## Trust boundary and assets

Assets: provider API keys (Anthropic, OpenRouter, DeepSeek, OpenAI-compatible/local), GitHub/Vercel tokens, the vault master key, the device token, workspace repositories, the SQLite database (tasks, prompts, code, costs), terminal output, and the operator's OS user account.

Adversaries considered: malicious web pages or other local apps trying to drive the daemon; a compromised or prompt-injected agent trying to read credentials or act beyond its permissions; runaway spending; data loss from crashes; supply-chain risk in dependencies.

## Guarantees

### Local daemon exposure
- Binds `127.0.0.1` / `::1` only. Non-loopback binding is refused unless `OPENSTUDIO_ALLOW_REMOTE=1` is set explicitly (not used by the product).
- Unauthenticated requests get `401`; unknown/foreign `Origin` headers get `403`; non-loopback `Host` headers get `403` (DNS rebinding protection).
- Web browsers pair with a one-time, 5-minute, single-use code printed by the CLI (`openstudio start` / `openstudio pair`). The browser receives an `HttpOnly; SameSite=Strict` session cookie; only a SHA-256 hash is stored in SQLite. No token is written to `localStorage` or plaintext files.
- Cookie-authenticated mutations require the `x-openstudio-csrf: 1` header in addition to the origin check. Bearer-token clients (CLI/Tauri) are exempt from CSRF but still require a valid token hash.
- Request bodies are capped at 2 MB; WebSocket upgrades require authenticated cookie/bearer and loopback Host/Origin.
- The web UI is served with a strict CSP (`script-src 'self'`, explicit loopback WebSocket connect sources, `frame-ancestors 'none'`), `nosniff`, and `no-referrer`. No inline scripts run.
- The hosted showcase site (`web/`) is static: it never contacts the daemon, has no credential forms, no terminal, no analytics. It cannot reach the local service cross-origin because the API rejects unknown origins.

### Credential management
- Secrets are stored encrypted with AES-256-GCM (`node:crypto`); the 32-byte master key is kept in the OS credential store (Linux Secret Service via `secret-tool`, macOS Keychain via `security`) or derived with scrypt (N=16384, r=8, p=1) from a passphrase when no keychain is usable (common in WSL).
- The vault API is write-only: `GET /v1/vault/secrets` returns refs, last-4 characters and timestamps only.
- Provider secrets are injected only into the environment of the run that needs them; the bridge token is scoped to one run/agent/session and can only call the bridge tools (it cannot approve requests, spawn runs, or read the vault).
- Known secret values are redacted from events and terminal logs. **Limitation:** an agent CLI that prints a secret to its own stdout can still show it in the live terminal stream before redaction; policies discourage giving agents secrets they do not need.
- Secrets are excluded from exports and never logged.

### Process isolation and sandboxing
- Every run executes as its own process tree in its own git worktree/branch; the main working tree is never used by agents.
- **T1 (Linux/WSL, default):** runs launch inside `bwrap` user namespaces with a private `/tmp` and `/home/agent`, PID namespace, `--die-with-parent`, read-only system directories, and explicit mounts only: the run worktree (rw), the repository `.git` (rw for commits), the harness's own config path (rw, e.g. `~/.claude`), bridge support files (ro, mapped into the private home), and — read-only at their original host paths — the Node installation directory plus the harness executable's real directory (needed so `claude`/`hermes`/`codex` and Node can execute even when installed under `$HOME` via nvm/volta/local bin). The OpenStudio data dir, vault, `~/.ssh`, `~/.aws`, other repositories and other worktrees are not visible. Network is shared by default because harnesses call model APIs; set `OPENSTUDIO_SANDBOX_ALLOW_NETWORK=0` to launch with `--unshare-net`. Loopback remains protected by API authentication.
- **T0 (no sandbox backend, or missing `bwrap`):** runs are *harness-cooperative only* — policy and approval gates apply to actions the harness reports, but the OS does not stop a harness from reading files your user can read. T0 is never silent: the daemon returns `sandbox_unavailable` until the operator records an explicit opt-in on the workspace or agent (an approved `sandbox_opt_in` approval plus event), and the UI shows the tier on the floor and in each run. Every run records its actual `sandboxTier`.
- macOS and Windows native are T0 in this release; their OS sandbox tiers are planned, not claimed.

### Approvals and permissions
- Policy rules are ordered, JSON-structured, matched against commands, path writes, git ops, integrations and network hosts: any matching `deny` wins, else the first matching rule applies, else `ask` (fail closed).
- Adapter-side permission requests use Claude Code's `--permission-prompt-tool mcp__openstudio__approve`; the bridge long-polls the engine for a human decision. If the approval channel dies or times out, the decision is `deny`.
- Integration mutations (`github.push`, `github.create_pull_request`, `github.comment`, `vercel.deploy`, `vercel.rollback`, `vercel.promote`) are always approval-gated; snapshot commits require approval. Workspace- and agent-level unsandboxed opt-ins are recorded as approved `sandbox_opt_in` approvals and `sandbox.opt_in` events.
- Pending approvals expire after their TTL (default 30 minutes, `OPENSTUDIO_APPROVAL_TTL_MS`) and are auto-denied when their run stops, fails, is halted, or when the engine shuts down/restarts. Late decisions on expired approvals are rejected.
- Claude Code's `--permission-prompt-tool` payload (`tool_name`, `input`) is translated by the bridge/engine into a structured request: Bash commands are tokenized into argv for policy matching, and Write/Edit targets outside the run worktree are flagged.
- Harnesses are never started with permission-bypass flags (`--dangerously-skip-permissions`, `bypassPermissions`, Hermes `-z`/`--oneshot`/`--yolo`). Unit tests assert this.
- Pending approvals auto-deny on halt, crash recovery and shutdown; every decision is an immutable audit record (who/when/request/note).

### Budgets
- Usage arrives from harnesses after each model turn, so enforcement is a **guardrail with bounded overshoot** (at most one in-flight turn). On a hard breach the engine stops the run (`budget_stopped`), blocks further dispatch for that scope and requires a human budget raise/override. Strict zero-overshoot would require proxying model calls or provider-side spend limits; we recommend setting provider-side limits as a second layer.
- Costs reported by harnesses are recorded as `adapter_reported`; calculated costs (editable local pricing table) are marked `estimated`. No number is fabricated.

### Emergency stop and crash safety
- `halt` persists halted state, auto-denies pending approvals (resolving waiting bridge requests as deny), cancels active runs as `halted`, and kills each process tree with SIGINT → grace → SIGTERM → grace → SIGKILL. Descendants are discovered and tracked BEFORE the first signal (so sandboxed inner processes cannot survive by being reparented when the outer `bwrap` exits), every tracked PID is signalled at each stage, and the final stage verifies death of all tracked PIDs. New dispatches are refused with `engine_halted` until explicit resume.
- On restart after a crash: the database integrity is checked (`PRAGMA quick_check`) before migrations; recorded PIDs still alive are killed only if their process start time matches the recorded start time (PID-reuse safe); active runs/sessions are marked interrupted; tasks blocked; pending approvals auto-denied; nothing auto-restarts or spends money. The engine is published to the HTTP transport only after recovery completes, so requests during recovery receive `503 engine_not_ready`.
- State + event writes are atomic SQLite transactions (WAL).

### Privacy
- No telemetry, analytics, crash upload or remote logging — at all. Outbound network calls occur only when you configure a harness/provider or an integration.

## Known limitations (explicit)

1. **At-rest encryption:** only the vault is application-level encrypted. SQLite (tasks, prompts, code), event log, terminal logs and knowledge are plaintext under the OS credential boundary; rely on full-disk encryption (BitLocker/FileVault/LUKS). Recommended and documented in `PRIVACY.md`.
2. **T1 sandbox network sharing:** agents inside T1 share the host network namespace so they can reach model APIs; they can also connect to loopback, where the API requires authentication and bridge tokens are run-scoped.
3. **T1 mounts repo `.git` read-write** so worktree commits work; an agent could alter git metadata of that repository (not the main working tree). A future hardening could clone into the sandbox.
4. **T0 platforms** (macOS, Windows native, Linux without `bwrap`) do not have OS-enforced file boundaries.
5. **Resource limits:** wall-clock run timeouts and concurrency caps are enforced; memory/CPU hard limits (`memoryMb`, `cpuPercent`, `idleMs`) are defined in the process spec contract but not yet enforced, and terminal log retention pruning is manual. WebSocket payloads are capped at 1 MB; terminal scrollback is capped in memory/log files.
6. **Prompt injection:** repo content can instruct an agent to attempt actions; such actions are still bounded by the sandbox and fail-closed approvals, but an allowlisted command can cause harm within the worktree.
7. **Keychain availability in WSL:** Secret Service is frequently absent; the passphrase vault path is the expected fallback and is clearly warned.
8. **Single-user model:** the local user is trusted; other local processes run under the same OS user are the boundary the sandbox and auth are designed against.
9. **Real harness integration** was validated by probes (`--version`), unit tests of argv/parsing and bridge payload translation; live model runs were intentionally not executed automatically (they require credentials and spend money). Operators must validate their own provider auth and live runs before relying on real agents.
10. **Verification scope:** automated browser E2E/axe is not included; only Linux/WSL has been exercised (CI workflow is configured for Ubuntu/macOS/Windows but mac/win runners have not been observed); resource enforcement is limited to wall-clock timeout, concurrency caps, output/log caps and 1 MB WebSocket frames.
11. **External integrations:** GitHub/Vercel clients are tested with mocked fetch and the approval-denial path; real API calls, token scopes and push/deploy behavior remain unverified until an operator validates them with real tokens.

## Reporting

See `SECURITY.md`. Report privately via GitHub Security Advisories; do not open public issues for vulnerabilities.

## Security-relevant tests

- `tests/integration/auth.test.ts` — unauthenticated, foreign origin/host, pairing reuse, CSRF, bearer, WebSocket rejection, malformed-cookie/path resilience, session list/revocation.
- `tests/integration/process-host.test.ts` — sandbox argument construction, real `bwrap` negative/positive test (outside marker unreadable, worktree writable), `readOnlyHostPaths` visibility, sandboxed descendant tree kill, spawn failure error exit, kill tree against signal-ignoring child, opt-in guard.
- `tests/integration/engine.test.ts` — fail-closed approvals, approval TTL and auto-deny on stop, halt killing full hung descendant tree, budget breach stop, blank-scope budget enforcement (unit), sandbox opt-in audit for workspace and agent, dependency enforcement, concurrent-start guard, spawn failure settlement, estimated-cost labeling, locked-vault device token, no bypass flags in adapter tests.
- `tests/integration/recovery.test.ts` — orphan kill with start-time verification, PID-reuse safety, interrupted marking, auto-denied approvals, no auto-restart.
- `tests/integration/bridge.test.ts` — scoped bridge token, generic and Claude permission payload forwarding.
- `tests/integration/daemon.test.ts` — env validation, `OPENSTUDIO_HALT_ON_START`, corrupt DB refusal, readiness after recovery.
- `tests/unit/vault.test.ts` — encryption at rest, wrong passphrase, write-only metadata, redaction.
- `tests/unit/approvals.test.ts` — Claude permission payload normalization, command tokenization, path-outside-worktree detection.
- `tests/unit/adapters.test.ts` — argv assertions forbidding bypass flags, interactive vs managed input encoding.
