# Changelog

All notable changes to OpenStudio are documented here. Format follows Keep a Changelog; versions follow Semantic Versioning.

## [Unreleased]

### Added
- `@openstudio/adapters-deepseek-harness` — managed-headless adapter for the official DeepSeek Harness (`dsh headless --json --permission-mode workspace-write --approval-policy never`), registered in the daemon and test harness.
- DeepSeek provider primary strategy: `docs/Providers.md`, ADR 0006, provider env now maps DeepSeek secrets to `DEEPSEEK_API_KEY` as well as OpenAI-compatible vars.
- Unit tests for DeepSeek Harness argv (no bypass flags), resume, NDJSON event parsing and provider env mapping (suite total 126 tests / 26 files).
- Closeout documentation update (2027-01-02): README current state, CLAUDE.md/AGENTS.md, `docs/HANDOFF.md` current-state block + DeepSeek-first next-session roadmap, ROADMAP updates; zero-spend and provider boundary documented.

### Changed
- Repository license standardized to **GPL-3.0-only** (PR #16): replaced AGPL-3.0 `LICENSE` with GPL-3.0-only text, added `NOTICE` and `TRADEMARKS.md`, updated package metadata, README, CONTRIBUTING, web terms and Architecture references. AGPL-3.0 mentions in historical design docs/plan and the v0.1.0 changelog entry describe the original v0.1.0 license state.
- DeepSeek is the sole authorized autonomous provider (founder correction 2027-01-01): DeepSeek Harness adapter is managed-headless only; ChatGPT Plus documented as founder-directed complementary tooling only; no Claude/Anthropic/OpenAI API dependency. Autonomous execution remains zero-spend pending Kovina Operations AP-0002.

## [0.1.2] — 2027-01-01

Cross-platform CI stabilization release (fixes from PR #9).

### Fixed
- **Windows:** `openDatabase` now closes the SQLite handle when PRAGMA setup fails on a corrupt database file (prevents EBUSY file-lock leaks in tests/cleanup and descriptor leaks everywhere).
- **Windows:** bubblewrap argument builder uses POSIX destinations (`/home/agent/...`) for sandbox-internal paths regardless of host OS.
- **Windows:** process host supplies non-secret system environment essentials (SystemRoot, ComSpec, TEMP, etc.) to child processes so ConPTY/Node start correctly under the environment allowlist.
- **Windows:** `sample()` uses `tasklist` instead of POSIX `ps`; PTY `kill()` terminates the process tree via `taskkill /T /F`.
- **Windows:** PTY test sends CRLF Enter (terminal-correct) with failure diagnostics.
- **macOS:** postinstall ensures node-pty `spawn-helper` binaries are executable, fixing `posix_spawnp failed` on fresh installs.

### Added
- `src/process-host/src/platform.ts` with unit-tested platform helpers (`tests/unit/platform-helpers.test.ts`).

### Changed
- GitHub Actions CI matrix observed green on Ubuntu, macOS and Windows; branch protection on `main` requires those checks + CodeQL; secret scanning, push protection and Dependabot security updates enabled.
- Version bumped to 0.1.2 (manifests, daemon VERSION, transport default). `v0.1.0` tag remains at `0c909d0`.

## [0.1.1] — 2027-01-01

Documentation and public-publication release. No application behavior changes; `v0.1.0` tag and history preserved untouched.

### Added
- Public GitHub repository: https://github.com/sparshsam/openstudio (`main`, `v0.1.0` tag preserved at `0c909d0`, new `v0.1.1` tag).
- `docs/Publication.md` orientation and deployment/operations pointers; static showcase `web/` deployed at https://openstudio-web.vercel.app (custom domain studio.kovina.org attached; DNS record pending).
- Dependabot configuration (`.github/dependabot.yml`) for npm workspaces and GitHub Actions.
- Kovina Operations governance context: OpenStudio enrolled in the private operations registry (Tier 1 maintenance, founder-only merge/release; no billable execution authorized).

### Changed
- Scrubbed local filesystem paths from public documentation.
- Updated `CLAUDE.md`, `AGENTS.md`, `docs/HANDOFF.md` and `ROADMAP.md` to reflect published state and the autonomous-operations boundary.
- Version bumped to 0.1.1 across root and UI manifests, daemon `VERSION`, and transport default.

## [0.1.0] — 2026-12-28

First functional release (Experimental). A local-first operating environment for directing multiple AI agents across Kovina projects.

### Added

**Foundation**
- Kovina-compliant repository (required root docs, `assets/`, `docs/`, `scripts/`, `tests/`, `.github/`, AGPL-3.0, CI matrix for Ubuntu/macOS/Windows + CodeQL).
- npm-workspaces monorepo under `src/` with enforced layer boundaries (`scripts/check-boundaries.mjs`).
- Versioned contracts package: TypeBox/JSON Schemas for entities, events, adapter events and requests; OpenAPI v1; RFC 9457 problem errors.
- Design document + implementation plan under `docs/superpowers/`.

**Engine**
- Orchestration service: workspaces, agents (role templates: Implementer, Reviewer, Researcher, Test Runner), tasks with DAG dependencies, runs, sessions, approvals, policies, budgets, ledger, knowledge, context bundles, providers, layout, events, export/import.
- Command/event atomicity via SQLite transactions; append-only event log with monotonic sequence.
- Scheduler: stacked branches from completed dependency runs, auto-dispatch when tasks are marked done, concurrency caps, wall-clock timeouts.
- Approvals: policy classification (deny wins, else first match, else ask), bridge approval long-poll, snapshot commits, integration actions, sandbox opt-in audit; fail-closed expiry/deny; auto-deny on halt/recovery.
- Budgets & ledger: scopes/windows, soft threshold and hard breach (`budget_stopped`), editable pricing table estimate fallback, reported-vs-estimated flags, summary aggregations.
- Context bundles: agent instructions + task + dependency handoffs + accepted knowledge trimmed to token budget, deterministic hash snapshot.
- Crash recovery: orphan process termination, interrupted run/session/task marking, pending approval auto-deny, explicit resume/re-run/cancel actions; no auto-restart.
- Emergency stop: persisted halted state, tree kill escalation, auto-deny approvals, resume gate.

**Infrastructure**
- SQLite persistence via built-in `node:sqlite` (WAL), idempotent up/down migrations.
- Encrypted vault (AES-256-GCM) with OS keychain (Linux Secret Service, macOS Keychain) or scrypt passphrase fallback; write-only metadata API; secret redaction.
- Process host: `node-pty` PTY + pipe processes, argv-only spawn, environment allowlist, process-tree kill (`SIGINT→SIGTERM→SIGKILL` escalation), resource sampling, binary discovery.
- Bubblewrap T1 sandbox on Linux/WSL: private home/tmp, PID namespace, system dirs read-only, worktree + repo `.git` + harness config + bridge files only; data dir/vault/SSH/other repos hidden; T0 requires recorded explicit opt-in.
- Git workspace port: worktrees, stacked base refs, dirty status/diff stat, snapshot commits, cleanup/prune.
- Harness adapters: Claude Code (managed stream-json + interactive PTY, permission prompt tool wired to approvals, session resume, usage/cost parsing), Hermes Agent (interactive PTY, provider/model flags, resume; never `-z`/`--yolo`), Codex CLI (`exec --json --sandbox workspace-write`, resume), and a deterministic fixture adapter for dev/tests (enabled only via `OPENSTUDIO_ENABLE_FIXTURE=1`).
- Per-run scoped agent bridge: MCP stdio server + CLI wrapper with `task_complete`, `request_input`, `propose_task`, `propose_knowledge`, `report_progress`, `approve`.
- Optional GitHub and Vercel integration clients; mutating actions approval-gated; tokens from vault; push auth passed via env config, not argv.

**Interfaces**
- Loopback HTTP API `/v1` with pairing-code auth, HttpOnly SameSite=Strict session cookies, bearer device token, Origin/Host allowlist, CSRF header, body limits, problem+json errors; WebSockets for events (replay sinceSeq, topic filters) and terminals (history/input/resize).
- Static UI serving with strict CSP (external theme bootstrap script, no inline scripts), SPA fallback, safe path handling.
- CLI (`openstudio`): start, status, doctor, pair, halt, resume, unlock, workspaces, agents, tasks, runs, approvals, adapters, stop, export, import, version, help.
- Web UI (React 19 + Vite + xterm.js): Pairing, Onboarding, Floor (editorial workstation grid + list view, create agent, workspace registration), Workstation (live process stream/PTY, run details, activity log, approvals, messages, recovery actions), Projects (tasks DAG deps, dispatch, runs, snapshot commit, knowledge), Call sheet, Ledger (stats, budgets, safe defaults, usage log), Settings (runtime, vault, providers, policies, integrations, adapters, data export/import), emergency stop header, dark/light themes, live WebSocket refresh with truthful disconnected state.

**Quality & docs**
- 119 tests across 24 test files (unit, contract, integration, daemon config, UI serving; Vitest), including real PTY, real process-tree kill against signal-ignoring child, real bwrap sandbox negative/positive checks and sandboxed tree-kill, crash recovery with PID-reuse guard, auth/CSRF/origin/session revocation, malformed-cookie resilience, API flow, Claude permission payload bridge, CLI child process and UI serving/CSP.
- Complete documentation set: Architecture, Development, Deployment, Testing (+ strategy), Security, Operations, Platforms, Contracts, Adapters, Contributing, history, ADRs.
- Real screenshots (dark + light) and hero images from a live browser session; canonical app icon master + generation script/manifest.
- Static zero-JS showcase site scaffold in `web/` (CSP headers for Cloudflare Pages / Vercel static hosting) — not deployed.
- Tauri 2 desktop, mobile and 3D visualization scaffolding notes only (not implemented).

### Fixed (post-review hardening)
- Stop/halt/budget-stop now discover and track descendant PIDs before the first signal and kill the entire sandboxed tree (inner bwrap + agent) — previously an outer bwrap exiting on SIGINT could leave sandboxed agents running.
- Blank-scope agent/workspace budgets (including the "safe defaults") now accrue spend per agent/workspace and enforce correctly.
- Malformed Cookie headers / malformed terminal paths on WebSocket upgrades are rejected with 4xx instead of throwing an uncaught error that could crash the daemon.
- Claude Code permission-prompt payloads are normalized into real command/path requests for policy + approval UI; Claude interactive PTY input is plain text, not stream-json.
- Spawn failures (missing binary) emit an exit error so runs settle as `failed`; adapters are probed before a run is created (`adapter_not_installed`).
- Pending approvals auto-deny on run stop/failure/shutdown and expire at their TTL; late decisions rejected.
- Agent-level unsandboxed opt-in now records an approval + event like workspace opt-in.
- `startRun` enforces dependency readiness and serializes concurrent starts per task (no double-dispatch during async credential resolution).
- Session listing/revocation fixed (short-id prefix) with a settings UI; recovery orphan sweep verifies process start time (PID-reuse safe) and refuses corrupt DBs (`quick_check`); engine is published only after recovery.
- Node/harness binaries installed under `$HOME` are visible read-only inside the T1 sandbox; `OPENSTUDIO_SANDBOX_ALLOW_NETWORK=0` supported.
- Costs computed locally are marked `estimated`; pricing table editable via API + Ledger UI; import validates entities and requires explicit merge/replace mode; documented env vars implemented and validated (`OPENSTUDIO_HALT_ON_START`, `OPENSTUDIO_LOG_LEVEL`); OpenAPI expanded for new routes (full handler-vs-spec conformance test is still outstanding).

### Known limitations
- Windows native and macOS are T0 (no OS sandbox tier yet) and require explicit opt-in disclosure; macOS/Windows CI runners are configured but not yet observed green (validation done on Linux/WSL).
- Budgets are guardrails with bounded single-turn overshoot; strict zero-overshoot is out of scope (provider-side limits recommended).
- Database/event log/terminal logs are plaintext under OS full-disk encryption; only the vault is application-encrypted.
- Resource limits currently enforced: wall-clock timeout, concurrency caps, output/log caps, 1 MB WebSocket payloads. Memory/CPU/idle-time limits and log retention pruning are not yet enforced.
- Real harness model calls were not executed automatically (credentials + spend); adapter probes, argv/parsing and bridge payloads are tested; live runs are an operator step.
- No automated browser E2E/axe suite; UI verified by build, serving tests and a live browser session.
- Tauri desktop shell, mobile client, 3D office and hosted website are not built/deployed.

## [Unreleased]

### Changed (documentation handoff, 2026-12-29)
- Added `docs/HANDOFF.md` (fresh-agent orientation, state, verification evidence, implemented/verified/unverified/deferred/scaffolded classification, decisions, security boundaries & approval requirements, operating procedures, limitations, technical debt, prioritized next-session roadmap P0–P5).
- Rewrote `CLAUDE.md`, `AGENTS.md` and `ROADMAP.md` to reflect the actual v0.1.0 implementation, Kovina Standards v1.2.0, security boundaries and operating procedures.
- Reconciled `README.md`, `docs/Architecture.md`, `docs/Security.md`, `docs/Development.md`, `docs/Deployment.md` and `docs/HISTORY.md` with the implemented and verified state. No application code changes; no push, deploy, publish or paid agent runs; `v0.1.0` tag unchanged.

[0.1.2]: https://github.com/sparshsam/openstudio/releases/tag/v0.1.2
[0.1.1]: https://github.com/sparshsam/openstudio/releases/tag/v0.1.1
[0.1.0]: https://github.com/sparshsam/openstudio/releases/tag/v0.1.0
