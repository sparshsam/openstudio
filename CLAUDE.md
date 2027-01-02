# Project Standards

This project follows the Kovina ecosystem standards at:
https://github.com/sparshsam/kovina/tree/main/standards

Required reading before every session:
- KOVINA_MANIFESTO.md
- BRAND_GUIDELINES.md
- DESIGN_PLAYBOOK.md
- PRODUCT_ARCHITECTURE_PLAYBOOK.md

Also read `standards/README.md` (Authority Map) in the kovina repo for shared/platform/process standards.

---

# OpenStudio — Agent Notes

> Local-first, privacy-first operating environment for managing an AI-native software studio.
> **Current release:** v0.1.2 (Experimental) — public repo https://github.com/sparshsam/openstudio (`v0.1.0` tag at `0c909d0` preserved; `v0.1.1` publication release; `v0.1.2` cross-platform CI fixes); static showcase deployed at https://openstudio-web.vercel.app (`studio.kovina.org` DNS pending). Branch protection on `main` requires Ubuntu/macOS/Windows CI + CodeQL.
> **Handoff / state:** `docs/HANDOFF.md` — read it immediately after this file. It contains the full repository state, verification results, status classification, technical debt and prioritized next-session roadmap.
> **Design authority:** `docs/superpowers/specs/2026-12-28-openstudio-design.md` (approved 2026-12-28; operator chose Option 1 sandboxing).
> **Implementation plan (historical):** `docs/superpowers/plans/2026-12-28-openstudio-implementation.md`
> **Decisions:** `docs/ADR/0001`–`0006` (0001 TypeScript-first; 0002 local transport/auth; 0003 contract versioning; 0004 Linux/WSL bubblewrap T1 sandbox + T0 opt-in; 0005 execution model & budgets; 0006 DeepSeek as primary autonomous provider + DeepSeek Harness adapter). Providers/harnesses: `docs/Providers.md`.
> **Standards compliance:** Kovina Standards v1.2.0 — mapping in `docs/Architecture.md` §Standards mapping.

## What OpenStudio is

A local orchestration daemon plus desktop-oriented web UI where one operator directs multiple AI agents (Claude Code, Hermes, Codex, future harnesses) across Kovina projects:

- real subprocesses/PTYs in isolated git worktrees, sandboxed by default on Linux/WSL with bubblewrap;
- model-agnostic adapter/provider separation;
- fail-closed human approval gates, permission policies, budget guardrails and a reliable global emergency stop;
- shared knowledge/context bundles, task DAGs with stacked branches, crash recovery, export/import;
- no telemetry, no accounts, no cloud service, no subscription, no Vercel dependency for the daemon.

The hosted showcase (`web/`) is static and never connects to the local daemon.

## Five-star product management philosophy (non-negotiable)

Treat OpenStudio as **long-lived operational infrastructure**, not an experimental dashboard. Apply five-star hospitality-management standards across architecture, UX, security, performance, documentation, QA and maintenance:

- meticulous UX, operational excellence, reliability, accessibility, security, QA, maintainability;
- fix issues at the root; validate milestones with real executions;
- never substitute simulated functionality for working implementations;
- preserve human oversight throughout;
- only interrupt the operator for genuinely unavoidable blockers involving credentials, external permissions, financial commitments or irreversible actions.

## Fresh-agent start (read first)

1. This file.
2. `docs/HANDOFF.md` — current state, verification evidence, limitations, debt, prioritized roadmap.
3. `docs/superpowers/specs/2026-12-28-openstudio-design.md` — binding design.
4. `docs/ADR/*` — architecture decision records.
5. Docs as needed: `docs/Architecture.md`, `docs/Security.md`, `docs/Operations.md`, `docs/Development.md`, `docs/Testing.md`, `docs/Platforms.md`, `docs/Contracts.md`, `docs/Adapters.md`, `docs/Deployment.md`.

**Before claiming anything works:** run `npm run typecheck && npm run lint && npm run build && npm test`. On a fresh clone, `npm run build` must run before `npm test` (the UI serving test serves `src/ui/dist`).

## Repository shape

- `src/contracts` — versioned TypeBox/JSON-Schema entities/events/requests, RFC 9457 errors, OpenAPI v1 (`openapi/openstudio-v1.yaml`), shared port interfaces (`runtime.ts`). No deps on other packages.
- `src/engine` — orchestration core: domain, ports, policy classification, DAG, budgets, state machine, context bundles, role templates, `Engine` service (workspaces, agents, tasks, runs, sessions, approvals, policies, budgets, ledger, knowledge, providers, vault facade, integrations, layout, events, export/import, recovery, halt). Imports only `contracts` + its own modules.
- `src/persistence` — SQLite via built-in `node:sqlite` (WAL), idempotent up/down migrations, generic document store + append-only events, `checkIntegrity` (`PRAGMA quick_check`).
- `src/vault` — AES-256-GCM vault; master key in OS keychain (`secret-tool` / `security`) or scrypt passphrase; write-only metadata; secret redaction.
- `src/process-host` — `node-pty` PTY + pipe processes, argv-only spawn, environment allowlist, spawn-error settlement, descendant discovery, process-tree kill escalation, process start-time token, resource sampling/`which`, bubblewrap T1 argument builder (`sandbox.ts`).
- `src/git-workspace` — git worktrees via argv-only `git`: create/remove/prune, status/diff stat, snapshot commit.
- `src/adapters/*` — `sdk` (env/provider mapping, bridge config, line parser, probe), `claude-code`, `hermes`, `codex`, `deepseek-harness` (primary DeepSeek autonomous harness — `dsh headless`, managed-only, fail-closed permissions), `fixture` (deterministic dev/test adapter, only with `OPENSTUDIO_ENABLE_FIXTURE=1`).
- `src/bridge` — per-run scoped agent bridge: MCP stdio server (`mcp-server.mjs`) + CLI (`agent-cli.mjs`); tools `task_complete`, `request_input`, `propose_task`, `propose_knowledge`, `report_progress`, `approve`.
- `src/integrations/github`, `src/integrations/vercel` — API clients; mutating actions approval-gated; tokens from vault.
- `src/transport` — loopback HTTP + WS server; pairing/auth, Origin/Host allowlist, CSRF, CSP static UI serving, problem+json errors; `AuthService`.
- `src/daemon` — composition root: data dir, single-instance lock, DB+integrity+migrations, vault, adapters (fixture gated), device token, transport listen, engine construction + recovery **before** publish, runtime file, heartbeat, graceful stop, integration router.
- `src/cli` — `openstudio` CLI (`start/status/doctor/pair/halt/resume/unlock/workspaces/agents/tasks/runs/approvals/adapters/stop/export/import/version/help`).
- `src/ui-kit` — Kovina design tokens (`tokens.css`) + primitives.
- `src/ui` — React 19 + Vite + xterm.js client: Pairing, Floor, Workstation, Projects, Call sheet, Ledger, Settings.
- `src/desktop`, `src/visualization3d`, `src/clients` — **scaffolding/README only**; not built.
- `web/` — static zero-JS showcase (CSP headers; deployed at https://openstudio-web.vercel.app; never connects to daemon).
- `tests/` — unit, contract, integration, daemon, UI serving at repo root (per Kovina standard); fixtures under `tests/fixtures/`.
- `docs/` — architecture, security, operations, platforms, testing (+strategy), contracts, adapters, development, deployment, contributing, history, ADRs, handoff, superpowers spec/plan.

Run `npm run boundaries` after changing imports — layer rule is enforced by `scripts/check-boundaries.mjs` (contracts ← engine ← transport/ui; infrastructure implements engine ports; `daemon`/`cli` are composition roots).

## Commands

```bash
npm install                  # approve native install scripts already recorded in package.json allowScripts
npm run typecheck            # tsc --noEmit
npm run lint                 # ESLint + boundary check
npm run boundaries           # layer boundaries only
npm test                     # Vitest (24 files, 119 tests at v0.1.0)
npm run test:coverage        # v8 coverage report (not yet run/published)
npm run build                # typecheck + boundaries + Vite UI → src/ui/dist
npm run build:ui             # UI only
scripts/doctor.sh            # Node/git/bwrap/keychain/harness CLI probe
node bin/openstudio.mjs --help
scripts/dev.sh               # build UI + start daemon with fixture adapter (no model calls)
```

Run locally:

```bash
OPENSTUDIO_VAULT_PASSPHRASE='…' node bin/openstudio.mjs start --port 4477
# no-cost demo: node bin/openstudio.mjs start --port 4477 --fixture  (or scripts/dev.sh)
# Pair: open printed URL, enter one-time pairing code (or `openstudio pair` with a device token)
# CLI token: OPENSTUDIO_DEVICE_TOKEN, else vault `device_token` when vault unlocked (needs same passphrase env)
# Halt/resume: UI Stop (two-step) or `openstudio halt --reason "…"` / `openstudio resume`
```

Environment variables are documented in `.env.example` and validated at startup (`OPENSTUDIO_DATA_DIR`, `OPENSTUDIO_PORT`, `OPENSTUDIO_HOST`, `OPENSTUDIO_VAULT_PASSPHRASE`, `OPENSTUDIO_DEVICE_TOKEN`, `OPENSTUDIO_LOG_LEVEL`, `OPENSTUDIO_HALT_ON_START`, `OPENSTUDIO_ENABLE_FIXTURE`, `OPENSTUDIO_FIXTURE_BEHAVIOR`, `OPENSTUDIO_STOP_GRACE_MS`, `OPENSTUDIO_APPROVAL_TTL_MS`, `OPENSTUDIO_SANDBOX_ALLOW_NETWORK`, `OPENSTUDIO_BWRAP`, `OPENSTUDIO_ALLOW_REMOTE`, `OPENSTUDIO_DEV_ORIGIN`).

## Architecture & decisions (binding unless operator approves a change)

Binding design: `docs/superpowers/specs/2026-12-28-openstudio-design.md`. ADRs:

1. **TypeScript-first monorepo + runtime-independent contracts** (TypeBox JSON Schema + OpenAPI; hexagonal ports; Rust migration seams).
2. **Loopback transport + pair-code auth** (HttpOnly SameSite=Strict cookie, SHA-256 hash stored; bearer device token; Origin/Host allowlist; CSRF header; ephemeral port in `runtime.json` 0600).
3. **Contract versioning** (`/v1`; event envelope `openstudio.event/1`; monotonic seq; additive-only within v1).
4. **Linux/WSL T1 sandbox via `bwrap` (operator decision, Option 1)** — default on. Mounts: system dirs ro; worktree rw; repo `.git` rw; harness config path rw (mapped into private `/home/agent`); bridge/support files ro; **read-only host paths** for Node install dir + harness executable dirs (so nvm/volta/`~/.local/bin` work); private `/tmp` and `/home/agent`; PID namespace; `--die-with-parent`. **Not mounted:** OpenStudio data dir, vault, `~/.ssh`, `~/.aws`, other repos/worktrees. T0 requires recorded explicit `allowUnsandboxed` opt-in approval + event + UI disclosure; every run records its actual tier. `OPENSTUDIO_SANDBOX_ALLOW_NETWORK=0` switches to `--unshare-net`.
5. **Execution model & budgets** — Agent identity → Session (adapter resume handle) → Run (one process tree, one worktree/branch). Managed (structured pipes; "Process stream") vs Interactive (real PTY) modes. Per-run scoped bridge token (hash in memory only). Completion requires bridge `task_complete` (or explicit operator completion); zero exit without completion → `needs_attention`; uncommitted changes → `needs_commit` → approval-gated snapshot commit. Stacked branches from completed dependency run branches. Budgets: scopes global/agent/workspace/task/run × windows run/day/month/total; hard breach stops run (`budget_stopped`), blocks scope dispatch, requires human raise/override; bounded single-turn overshoot accepted; costs without harness-reported price marked `estimated` using editable pricing table (`GET/PUT /v1/pricing`).

Additional implemented decisions:

- Policy classification: any matching `deny` wins, else first matching rule, else `ask` (fail closed).
- Approval TTL (default 30 min) with lazy + timer expiry; late decisions rejected; auto-deny on run stop/failure, halt, shutdown, recovery; bridge waiters resolved as deny.
- Stop/halt/kill tracks descendants **before** first signal and verifies death of all tracked PIDs (sandboxed inner bwrap/agent included); SIGINT→grace→SIGTERM→grace→SIGKILL (grace default 5000 ms, `OPENSTUDIO_STOP_GRACE_MS`).
- `startRun` enforces dependency readiness (`dependency_not_done`) and serializes concurrent starts per task; adapters are probed before creating a run (`adapter_not_installed`); spawn failures settle as failed.
- Recovery: `PRAGMA quick_check`; orphan sweep verifies recorded process start time (PID-reuse safe); interrupted runs/sessions/tasks blocked, pending approvals auto-denied; never auto-restart; engine published to transport only after recovery.
- Import: schema-validates every entity before writing; non-empty target requires `mode: "merge" | "empty"` (`import_conflict` otherwise); invalid → `invalid_import`.
- Claude Code permission-prompt payloads (`tool_name`, `input`) normalized: Bash `command` tokenized to argv for policy; Write/Edit outside worktree flagged `outsideWorktree`; bridge returns `{behavior, updatedInput|message}`. Claude interactive input is plain text + CR; stream-json only in managed mode.
- All documented env vars validated at startup (`invalid_config`); `OPENSTUDIO_HALT_ON_START` persists halted state before serving.
- Release version **v0.1.0 (Experimental)** chosen honestly because Tauri shell, hosted site deployment and live real-agent runs are outstanding.

## Security boundaries & approval requirements

- **Daemon:** loopback only (`127.0.0.1`/`::1`; non-loopback refused unless `OPENSTUDIO_ALLOW_REMOTE=1`, never used by product). Unauthenticated API/WS → 401; foreign Origin/non-loopback Host → 403; cookie-authenticated mutations require `x-openstudio-csrf: 1`; malformed cookies/paths rejected with 4xx without crashing; WS max payload 1 MB.
- **Website boundary:** `web/` is static, zero JS/analytics; never connects to local daemon or accepts credentials.
- **Vault:** AES-256-GCM; master key in OS keychain or scrypt passphrase; write-only API (metadata + last4 only); secrets injected per run env only; redacted from events/logs; never exported. DB/logs/knowledge/scrollback are plaintext under OS full-disk encryption (documented limitation).
- **Agent bridge:** per-run scoped token; can call only its run's bridge tools; cannot approve, spawn runs, change policy/budget, or read vault.
- **Approvals (fail closed; human-only):** adapter permission requests (non-allowlisted commands, path writes, git ops), integration mutations (`github.push`, `github.create_pull_request`, `github.comment`, `vercel.deploy`, `vercel.rollback`, `vercel.promote`), snapshot commits, unsandboxed opt-in audit. No agent self-approval; no auto-approve bypass; decision requires authenticated operator session/device token.
- **Banned:** permission-bypass flags (`--dangerously-skip-permissions`, `bypassPermissions`, Hermes `-z`/`--oneshot`/`--yolo`); shell-interpolated spawns (argv arrays only); telemetry/analytics/remote logging; hosted backend/accounts; simulated features presented as real.
- **Emergency/halt:** persisted halted state, auto-denies approvals, kills full descendant trees; resume human-only; new dispatch refused (`engine_halted`).
- **Privacy:** local-only data; exportable JSON; no network calls except configured harnesses/providers and configured integrations.

## Operating procedures

- **Data dir:** Linux/WSL `~/.local/share/openstudio` (or `XDG_DATA_HOME`), macOS `~/Library/Application Support/OpenStudio`, Windows `%LOCALAPPDATA%\OpenStudio`. Files: `openstudio.db`(+wal/shm), `vault.json`, `runtime.json`, `daemon.lock`, `logs/<sessionId>.log` (redacted, capped 2 MB), `worktrees/<workspace>/<run>`, `exports/`.
- **Recovery:** restart daemon → startup reconciles (kills verified orphans, marks interrupted/blocked, auto-denies approvals, never auto-restarts) → UI Workstation/Projects offers **Resume session** (only if adapter handle), **Re-run task**, **Mark cancelled**. PTYs do not survive restart; terminal logs replay.
- **Stuck runs:** stop via UI or `openstudio stop <runId>`; kill escalation handles signal-ignoring children. Worktrees kept for review; clean up manually when done (`git worktree remove`, prune). `needs_commit`: ask agent to commit or request approved snapshot commit. `needs_attention`: inspect log then Mark complete or recover.
- **Backup:** stop daemon, copy `openstudio.db`(+wal/shm) + `vault.json`, or use Export (`POST /v1/export` / Settings) → `exports/export-openstudio-<date>-<ts>/data.json` + `EXPORT.md` (excludes secrets/auth/logs/events). Import requires explicit mode.
- **Policies/budgets/pricing:** edit in Settings/Ledger or API (`/v1/policies`, `/v1/budgets`, `/v1/pricing`); safe defaults $5/run, $20/agent/day, $100/month.
- **Sessions:** Settings → Browser sessions lists hash prefixes and revokes by short id (`DELETE /v1/auth/sessions/:id`).
- **Testing workflow:** TDD (`superpowers:test-driven-development`); integration tests use real SQLite/git/PTY/bwrap/HTTP/daemon; fixture adapter only; never `execFileSync` against the in-process daemon in tests; stop grace env 120 ms in tests; build UI before tests.
- **Release workflow:** SemVer; update root `package.json` and `src/daemon/src/main.ts` `VERSION`; CHANGELOG; full verification; checklist `docs/Deployment.md`; commit + local tag. **Never rewrite/move `v0.1.0`.** Never push/deploy/publish or run paid agent calls without explicit operator instruction.

## Current state (2027-01-02 closeout; latest tag v0.1.2, main includes unreleased DeepSeek adapter + GPL-3.0-only license)

**Verified on Linux/WSL (latest):** typecheck, lint, boundaries (23 packages), build, **126/126 tests / 26 files** passing; earlier live browser/CLI/fixture validations remain valid; no paid/live model calls. GitHub Actions CI matrix + CodeQL observed green on Ubuntu/macOS/Windows (v0.1.2 main CI; PR #15 DeepSeek adapter; PR #16 license standardization).

**Provider strategy (founder correction 2027-01-01):** DeepSeek API is the sole primary autonomous provider via the official DeepSeek Harness (`dsh headless`, pinned `@deepseek-ai/dsh@0.4.1-alpha.2`; adapter `src/adapters/deepseek-harness`, managed-only, `--permission-mode workspace-write --approval-policy never`, no bypass flags). ChatGPT Plus is founder-directed complementary only (not an API); no Claude subscription/Anthropic API/OpenAI API. See `docs/Providers.md`, ADR 0006. Autonomous execution is gated in private `sparshsam/kovina-operations`: **AP-0002 pending**, T-0008 blocked, zero-spend retained ($0; no provider secrets in GitHub).

**Implemented but unverified:** live real-model runs (DeepSeek pilot pending AP-0002; legacy Claude/Hermes/Codex live validation deferred/unavailable — no Anthropic/OpenAI credentials); real GitHub/Vercel network calls with real tokens; OS keychain real backends; native macOS/Windows local runtimes (CI matrix green); automated browser E2E/axe; coverage report; full handler-vs-OpenAPI conformance test.

**Scaffolded only:** `src/desktop` (Tauri 2), `src/visualization3d` (3D office), `src/clients` (mobile). `web/` static showcase deployed at https://openstudio-web.vercel.app (`studio.kovina.org` DNS pending).

**Licensing:** GPL-3.0-only (PR #16) with `NOTICE` and `TRADEMARKS.md`; AGPL-3.0 mentions in historical design docs/plan and the v0.1.0 changelog describe the original v0.1.0 license state.

**Deferred/known limitations & technical debt:** see `docs/HANDOFF.md` §8 and `docs/Security.md` — T0 platforms not OS-sandboxed; bounded budget overshoot; plaintext DB/logs under OS FDE; resource limits/retention; transaction tightening; `engine.ts` split; UI polish; live adapter validation; Dependabot dev-tooling alerts (2 critical tinypool RCE, dev-only) tracked in Kovina Operations AP-0004/T-0007.

**Next-session priorities (full detail in `docs/HANDOFF.md` §9, `ROADMAP.md`, and Kovina Operations `HANDOFF.md`):** P0 DeepSeek pilot via Kovina Operations AP-0002 + T-0008 (zero-spend until approved) → P1 OpenStudio security remediation + remaining engineering debt → P2 local macOS/Windows manual checklists + browser E2E → P5 native clients (design-gated). P3 publication and P4 showcase deployment completed 2027-01-01.

**Standing rule (closeout 2027-01-02):** repository is public at https://github.com/sparshsam/openstudio; tags `v0.1.0` (`0c909d0`), `v0.1.1`, `v0.1.2` preserved. No live model/paid runs have been made; DeepSeek is the only authorized autonomous provider and remains zero-spend until founder approval via Kovina Operations (AP-0002). Releases, deploys and paid runs remain founder-gated; OpenStudio is enrolled in private `sparshsam/kovina-operations` at Tier 1 (founder-only merge). Do not begin a new development phase without founder instruction.
