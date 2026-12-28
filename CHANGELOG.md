# Changelog

All notable changes to OpenStudio are documented here. Format follows Keep a Changelog; versions follow Semantic Versioning.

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
- 92 tests across 21 test files (unit, contract, integration, UI serving; Vitest), including real PTY, real process-tree kill against signal-ignoring child, real bwrap sandbox negative/positive checks, crash recovery, auth/CSRF/origin, API flow, CLI child process and UI serving/CSP.
- Complete documentation set: Architecture, Development, Deployment, Testing (+ strategy), Security, Operations, Platforms, Contracts, Adapters, Contributing, history, ADRs.
- Real screenshots (dark + light) and hero images from a live browser session; canonical app icon master + generation script/manifest.
- Static zero-JS showcase site scaffold in `web/` (CSP headers for Cloudflare Pages / Vercel static hosting) — not deployed.
- Tauri 2 desktop, mobile and 3D visualization scaffolding notes only (not implemented).

### Known limitations
- Windows native and macOS are T0 (no OS sandbox tier yet) and require explicit opt-in disclosure; macOS hardware validation pending.
- Budgets are guardrails with bounded single-turn overshoot; strict zero-overshoot is out of scope (provider-side limits recommended).
- Database/event log/terminal logs are plaintext under OS full-disk encryption; only the vault is application-encrypted.
- Real harness model calls were not executed automatically (credentials + spend); adapter probes and argv/parsing are tested, live runs are an operator step.
- Tauri desktop shell, mobile client, 3D office and hosted website are not built/deployed.

## [Unreleased]

[0.1.0]: https://github.com/sparshsam/openstudio/releases/tag/v0.1.0
