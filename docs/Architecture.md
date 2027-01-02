# Architecture

OpenStudio is a local-first operating environment for an AI-native software studio: one operator directs multiple AI agents across Kovina projects. This document describes how the system is built today. The design rationale lives in [`docs/superpowers/specs/2026-12-28-openstudio-design.md`](superpowers/specs/2026-12-28-openstudio-design.md).

## Layers and dependency rule

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Clients (visualization layer)                                           │
│  apps/web (src/ui) now · Tauri desktop · mobile · 3D (scaffolding only) │
└───────────────▲───────────────────────────────────────▲─────────────────┘
                │   HTTP/JSON + WebSocket  ·  contracts/v1 │
┌───────────────┴───────────────────────────────────────┴─────────────────┐
│ Transport (src/transport) — loopback HTTP + WS, pairing/session auth,   │
│ Origin/Host allowlist, CSRF, static UI serving with CSP                 │
├─────────────────────────────────────────────────────────────────────────┤
│ Engine (src/engine) — domain, scheduler, policies, approvals, budgets,  │
│ ledger, context, knowledge, recovery, halt · ports only (no I/O)        │
├─────────────────────────────────────────────────────────────────────────┤
│ Infrastructure (ports implemented):                                     │
│  persistence (SQLite) · process-host (node-pty + bwrap) · vault         │
│  git-workspace (worktrees) · adapters/* + bridge · integrations/*       │
│  daemon (composition root) · cli                                       │
└─────────────────────────────────────────────────────────────────────────┘
```

The layer rule is enforced in CI by `scripts/check-boundaries.mjs` (run via `npm run boundaries` / `npm run lint`):

- `contracts` depends on nothing.
- `engine` imports only `contracts` and its own modules — never persistence, transport, adapters, process host, vault or UI.
- Infrastructure packages implement engine ports; they never import each other.
- `transport` depends on `contracts` + `engine` only.
- `ui` depends only on `contracts` (types), `ui-kit` and its own API client — never engine code.
- `daemon` and `cli` are composition roots and may wire infrastructure.

## Packages (`src/`)

| Package | Responsibility |
|---|---|
| `contracts` | TypeBox schemas (JSON Schema) for entities, events, adapter events, requests; OpenAPI v1; error model; shared port interfaces (`runtime.ts`). |
| `engine` | `Engine` service: workspaces, agents, tasks, runs, sessions, approvals, policies, budgets, ledger, knowledge, providers, vault facade, integrations, layout, events, export/import, recovery, halt. Pure helpers: policy classification, DAG validation, budget evaluation, state machine, context bundle builder, role templates. |
| `persistence` | SQLite via built-in `node:sqlite` (WAL, NORMAL sync, busy timeout); idempotent up/down migrations; generic document store (`entities`), append-only `events` with monotonic seq, `settings`. |
| `vault` | AES-256-GCM secret vault; master key in OS keychain (`secret-tool` on Linux, `security` on macOS) or scrypt-derived from a passphrase; write-only metadata API; redaction of known secret values. |
| `process-host` | `node-pty` PTY and pipe processes; argv-only spawn; environment allowlist; process-tree kill (`process.kill(-pgid)` / `taskkill /T`); `isAlive`, resource sampling; bubblewrap T1 sandbox argument builder. |
| `git-workspace` | Git worktrees via argv-only `git` calls: create/remove/prune, status (branch, dirty porcelain, commits ahead, diff stat), snapshot commit. |
| `adapters/sdk` | Adapter types, base/provider env mapping, MCP bridge config, JSON line parser, `safeProbe` (`--version` only). |
| `adapters/claude-code` | Claude Code harness: managed stream-json mode + interactive PTY; `--permission-prompt-tool mcp__openstudio__approve`; session id/resume; usage + cost parsing. Never bypass flags. |
| `adapters/hermes` | Hermes Agent harness: interactive PTY (`hermes --tui`), `--provider`/`-m`, resume; bridge via env + MCP CLI instructions. Never `-z`/`--oneshot`/`--yolo`. |
| `adapters/codex` | Codex CLI harness: `codex exec --json --sandbox workspace-write`, resume, interactive PTY; JSON event normalization. |
| `adapters/fixture` | Deterministic dev/test adapter (`OPENSTUDIO_ENABLE_FIXTURE=1` only): real process, real bridge HTTP calls, real git commits — no model calls. |
| `bridge` | Per-run scoped agent bridge: MCP stdio server (`mcp-server.mjs`) + CLI (`agent-cli.mjs`); tools `task_complete`, `request_input`, `propose_task`, `propose_knowledge`, `report_progress`, `approve`. |
| `integrations/github` | GitHub REST client (list/create PRs, comments) + token-via-env-config `git push`; approval metadata. |
| `integrations/vercel` | Vercel REST client (projects, deployments, deploy, rollback, promote); approval metadata. |
| `transport` | Node HTTP server + `ws` WebSockets; pairing/auth; origin/host/CSRF checks; REST `/v1`; WS `/v1/events`, `/v1/terminals/:sessionId`; static UI serving with CSP; problem+json errors. |
| `daemon` | Composition root: data dir, lock, DB/migrations, vault, adapters (fixture gated), device token, transport listen, engine creation, recovery, runtime file, heartbeat, graceful stop. |
| `cli` | `openstudio` command line: start/status/doctor/pair/halt/resume/unlock + list commands, stop, export/import. |
| `ui-kit` | Design tokens (`tokens.css`) and primitives (Button pills, fields, DataRow, StatusText, Section). |
| `ui` | React 19 + Vite client: Floor, Workstation (xterm.js), Projects, Call sheet, Ledger, Settings, Pairing. |
| `desktop`, `visualization3d`, `clients` | Scaffolding/README only — not built. |

## Contracts and versioning

See `docs/Contracts.md`. In short: `@openstudio/contracts` is the runtime-independent source of truth (JSON Schema via TypeBox, OpenAPI 3.1). REST is versioned under `/v1`; events carry an envelope `{contract:"openstudio.event/1", seq, ts, type, data}` with monotonic `seq` for replay. Additive optional fields are allowed within v1; breaking changes require `/v2`.

## Engine domain model

- **Workspace** — a registered git repository (`repoPath`, `defaultBranch`, `allowUnsandboxed`).
- **Agent** — persistent identity: role template, instructions, adapter, provider/model, policy, workspaces, status (`idle`, `working`, `waiting_approval`, `paused`, `stopped`, `error`, `archived`).
- **Session** — a conversation/runtime record bound to one agent/workspace/run; stores adapter session handle, mode, sandbox tier, recovery state.
- **Task** — work item with DAG dependencies, assignee, optional budget; statuses `backlog → assigned → in_progress → review → done` (plus blocked/failed/cancelled).
- **Run** — one task attempt: exactly one OS process tree in one git worktree/branch; statuses `queued → preparing_worktree → starting → running → {completed, needs_commit, needs_attention, failed, interrupted, cancelled, halted, budget_stopped}`.
- **Approval** — immutable decision record (pending/approved/denied/expired/auto_denied).
- **Policy** — ordered rule list; classification: any matching `deny` wins, else first matching rule's action, else `ask`.
- **Budget** — scope (global/agent/workspace/task/run) × window (run/day/month/total) × limit USD; breach stops the run and blocks dispatch for the scope.
- **LedgerEntry** — append-only usage record (tokens, cost, source reported/estimated).
- **KnowledgeEntry / ContextBundle** — shared project knowledge and immutable per-run context snapshots.
- **ProviderProfile** — provider kind, base URL, vault credential reference, default model.
- **Workstation** — floor layout data (agent position/label), shared by web/mobile/3D clients.

Every state change is an engine command executed inside a SQLite transaction that writes the entity change and its event(s) atomically; events are published to the bus only after commit. Approvals expire at their TTL (lazy check + unref timer), import validates every entity against its contracts schema and requires an explicit `merge`/`empty` mode on a non-empty target, pricing is an editable setting (`GET/PUT /v1/pricing`), and the daemon checks database integrity (`PRAGMA quick_check`) and completes recovery before publishing the engine to the transport. Documented environment variables (`OPENSTUDIO_PORT`, `OPENSTUDIO_LOG_LEVEL`, `OPENSTUDIO_HALT_ON_START`, `OPENSTUDIO_SANDBOX_ALLOW_NETWORK`, etc.) are validated at startup.

## Orchestration flow (`Engine.startRun`)

1. Halt guard, workspace/agent/task validation, concurrency caps, pre-dispatch budget evaluation.
2. Adapter + execution mode selection (`managed` for structured harnesses, `interactive` for PTY/TUI; capability-checked).
3. Sandbox tier resolution from `ProcessHost.capabilities()`. On Linux/WSL with `bwrap`, runs are T1 (`linux-namespaces`) by default. If the tier is `none`, the workspace or agent must have an explicit recorded `allowUnsandboxed` opt-in (an approved `sandbox_opt_in` approval + event), otherwise `sandbox_unavailable`.
4. Base ref resolution for stacked branches: latest completed dependency run branch, else workspace default branch. Branch `openstudio/<task-slug>-<shortId>`; worktree under `<dataDir>/worktrees/<workspace>/<runId>`.
5. Context bundle built (agent instructions, task, dependency handoff summaries, accepted knowledge trimmed to token budget) and stored immutably.
6. Provider profile secret resolved from the vault into env for the run only.
7. Per-run bridge token issued (hash stored in memory); bridge scripts mounted read-only in T1 or referenced from host paths in T0.
8. Process spawned through `ProcessHost` with sandbox spec (worktree rw, repo `.git` rw, harness config path rw, bridge support files ro; data dir/vault/`~/.ssh`/other repos not mounted). Initial input written; listeners attached; wall-clock timer armed.
9. Output: redacted for logs/events; persisted to `<dataDir>/logs/<sessionId>.log` (capped 2 MB) + in-memory ring (256 KB); streamed transiently as `terminal.data`; managed-mode lines parsed by the adapter into normalized events.
10. Exit: git status inspected; completion requires the bridge `task_complete` signal (or explicit operator completion). Clean → `completed` + task `review`; uncommitted → `needs_commit`; zero exit without completion → `needs_attention`; non-zero → `failed`. The operator can request an approval-gated snapshot commit for `needs_commit` runs.

### Sandbox T1 mounts (`buildBwrapArgs`)

- Flags: `--die-with-parent --new-session --unshare-pid --proc /proc --dev /dev --tmpfs /tmp`, `--unshare-net` when network is disabled (default enabled for model APIs).
- Read-only system dirs: `/usr /bin /sbin /lib /lib64 /lib32 /etc /opt /home/linuxbrew /snap /nix` (whichever exist) + Node executable directory if outside them.
- Private home `/home/agent` (tmpfs) with harness config paths (`~/.claude`, `~/.claude.json`, `~/.hermes`, `~/.codex` as declared by the adapter) bound rw into it; `~/.gitconfig` bound read-only.
- Worktree bound rw at its host path (and `--chdir`); repo `.git` bound rw (needed for worktree commits); bridge scripts and adapter support files bound read-only into the private home.
- Read-only host paths (`readOnlyHostPaths`): the Node executable directory and the harness executable's real directory are bound read-only at their original paths so nvm/volta/`~/.local/bin` installs work inside the sandbox.
- **Not mounted:** the OpenStudio data dir, vault file, `~/.ssh`, `~/.aws`, other repositories, other worktrees.

## Persistence

SQLite file `<dataDir>/openstudio.db`; WAL mode; single-writer synchronous engine. Tables: `entities(collection, id, data, updated_at)`, `events(seq AUTOINCREMENT, ts, type, session_id, run_id, task_id, agent_id, workspace_id, data)`, `settings(key, value)`, `schema_migrations`. Collections: workspaces, agents, workstations, sessions, tasks, runs, approvals, policies, budgets, ledger, knowledge, contextBundles, providers, integrations, processes, authSessions.

Migrations are ordered, idempotent, with down migrations where practical (`src/persistence/src/migrations.ts`). Migration failure blocks startup.

## Transport and authentication

- Bind `127.0.0.1` / `::1` only (non-loopback requires `OPENSTUDIO_ALLOW_REMOTE=1`), ephemeral port recorded in `runtime.json` (0600).
- Auth: one-time pairing code → 256-bit session token in `HttpOnly; SameSite=Strict` cookie (only SHA-256 hash stored). Device bearer token stored in vault (`device_token`) or supplied via `OPENSTUDIO_DEVICE_TOKEN`. Bridge endpoints authenticate with per-run scoped tokens only.
- Every request validates `Host` (loopback names) and, when present, `Origin` against the loopback allowlist (`http://127.0.0.1:<port>`, `http://localhost:<port>`, `tauri://localhost`, `app://localhost`, optional `OPENSTUDIO_DEV_ORIGIN`). Cookie-authenticated mutations require `x-openstudio-csrf: 1`.
- Static UI is served with a strict CSP (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; frame-ancestors 'none'; base-uri 'self'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. The theme bootstrap is an external `/theme.js` (no inline script).
- WebSockets: `/v1/events` (replay from `sinceSeq`, topic filter, transient `terminal.data`), `/v1/terminals/:sessionId` (history, live chunks, `input`/`resize` frames). Upgrades require valid cookie/bearer auth, loopback Host and allowed Origin.

## Recovery and emergency stop

- **Startup reconciliation** (`recoverOnStartup`): before migrations the daemon runs `PRAGMA quick_check` and refuses a corrupt database (`db_corrupt`). Recovery kills still-alive PIDs recorded in `processes` only when the recorded process start time matches (PID-reuse safe), marks non-terminal runs `interrupted`, sessions `interrupted` with `recoveryState` `recoverable`/`needs_attention`, tasks in progress `blocked`, agents idle, pending approvals `auto_denied` (clearing expiry timers). Never auto-restarts a run. Emits `recovery.completed`. The engine is published to the HTTP transport only after recovery completes, so requests during startup receive `503 engine_not_ready`.
- **Halt** (`halt`): persists halted state, emits `engine.halted`, auto-denies pending approvals (resolving waiting bridge requests as deny), transitions active runs to `halted`, and kills each process tree with SIGINT → grace → SIGTERM → grace → SIGKILL (grace default 5000 ms per stage, `OPENSTUDIO_STOP_GRACE_MS` override). Descendants are collected before the first signal and included in every stage, and the final stage verifies death of all tracked PIDs (so sandboxed inner processes cannot leak when the outer `bwrap` exits). Stop, budget-stop, terminal exit, shutdown and recovery also auto-deny pending approvals and release bridge waiters. `startRun` refuses while halted (`engine_halted`) until explicit `resumeEngine`; concurrent `startRun` calls for one task are serialized by a per-task starting guard and dependency readiness is enforced (`dependency_not_done`).

## Standards mapping (Kovina v1.2.0)

| Standard | How OpenStudio complies |
|---|---|
| Manifesto | GPL-3.0-only; local-first; no telemetry/accounts; open formats; docs + tests part of shipping; AI accountability via approval gates. |
| Brand Guidelines | Wordmark-only Kovina parent; `OpenStudio` naming; calm voice; Kovina accent `#099019` reserved as ecosystem accent, app accent `#B45309`. |
| Design Playbook | Machine metaphor (studio floor + control room); dark-first true black; one accent; pill controls; hierarchy via typography/space; no card grids/widgets; intentional empty/loading/error states; review checklist applied in `src/ui`. |
| Product Architecture Playbook | Fixed layout containers/spacing (section spacing 48–120px, max width 1440px), single dominant message per viewport; responsive 3-col → 2-col → 1-col translation; mobile single column. |
| Project Structure | Required root files; `assets/`, `docs/`, `scripts/`, `tests/`, `.github/`, `src/`; branch/commit conventions; `CLAUDE.md` standards block. |
| Documentation | Showroom README, Keep a Changelog, required docs set (this file + Development, Deployment, Security, Operations, Platforms, Contracts, Adapters, Testing, Contributing). |
| Testing | Vitest unit/contract/integration suites; CI matrix; build tests; no flaky tests. |
| Security & Privacy | Loopback + pairing + CSRF + Origin; vault in OS keychain/passphrase; no telemetry; no tokens in localStorage/plaintext; fail-closed approvals; redaction. |
| Data Storage | Local-first; documented JSON export/import in `export-openstudio-<date>/` with `data.json` + `EXPORT.md`; schema version + idempotent migrations; cache vs user data separation. |
| Performance | Daemon ready in ~0.5–1 s; local API p95 well under 50 ms; UI main bundle ~289 kB (gzip ~86 kB), xterm lazy chunk; terminal output capped; unbounded buffers avoided. |
| Accessibility | Keyboard-operable controls, semantic landmarks/nav/forms, visible focus outlines, ≥44px targets, `prefers-reduced-motion`, labelled inputs, status text not color-only, list alternative to floor grid. |
| Navigation | Three-tier: primary header nav (5 items), in-page sections/secondary tabs, tertiary back links/row actions; state survives reload via persisted data. |
| Website (not yet hosted) | `web/` static showcase prepared as Archetype B: no daemon connection, no analytics, no credential forms, strict CSP, privacy/terms pages. |
| App Icon | Canonical 1024×1024 master at `assets/app-icon/icon-source.png`; generation manifest/sizes script; favicon synced to UI/web. |
| Release Process / Docs | SemVer; CHANGELOG; release checklist in `docs/Deployment.md`. |
