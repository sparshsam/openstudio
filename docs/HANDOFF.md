# OpenStudio — Session Handoff (v0.1.0)

> **Status:** v0.1.0 (Experimental) — implemented, reviewed and validated on Linux/WSL.
> **Date:** 2026-12-29
> **Repository:** `sparshsam/openstudio` (public since 2027-01-01), branch `main`.
> **Release tag:** `v0.1.0` → `0c909d0` (immutable; preserve it).
> **Read this after `CLAUDE.md`.** This document lets a fresh agent resume without the previous conversation.
>
> **Update 2027-01-01 (publication):** Repository published publicly at https://github.com/sparshsam/openstudio — `main`, immutable `v0.1.0` tag at `0c909d0`, and `v0.1.1` (documentation/publication release; no application behavior change). Static showcase `web/` deployed at https://openstudio-web.vercel.app (`studio.kovina.org` attached, DNS pending); OpenStudio enrolled in the private Kovina Operations registry (`sparshsam/kovina-operations`) at Tier 1 with founder-only merge/release. Functional code and next-session priorities (§9) are otherwise unchanged.

> **Closeout 2027-01-02 (CURRENT STATE — supersedes the historical snapshot below):**
> - **Repository:** `sparshsam/openstudio` (public), `main` protected by required Ubuntu/macOS/Windows CI + CodeQL. Tags preserved: `v0.1.0` → `0c909d0`, `v0.1.1` → `e658038`, `v0.1.2` → `e07ed03`. `main` also contains merged **PR #15** (DeepSeek Harness adapter, `603c7cd`) and **PR #16** (license standardization to **GPL-3.0-only**, `7e7d299`; `NOTICE`, `TRADEMARKS.md`). No version tag was created after v0.1.2; the DeepSeek adapter is on `main` for the next release.
> - **Verification:** local typecheck, lint, boundaries (23 packages), build and **126/126 tests (26 files)** pass on Linux/WSL; PR #15 and PR #16 CI checks all SUCCESS (Ubuntu/macOS/Windows + CodeQL); main CI for `v0.1.2` succeeded on all three OSes. No live model calls, no paid runs.
> - **Provider strategy (founder correction 2027-01-01):** **DeepSeek API is the sole primary autonomous provider** via the official **DeepSeek Harness (`dsh headless`, pinned `@deepseek-ai/dsh@0.4.1-alpha.2`)** — OpenStudio adapter id `deepseek-harness` (managed-only, `--permission-mode workspace-write --approval-policy never`, no bypass flags). **ChatGPT Plus** is founder-directed complementary tooling only (not an API, no OpenAI API credits); no Claude subscription, Anthropic API, or OpenAI API exists or is authorized. See `docs/Providers.md` and `docs/ADR/0006-deepseek-primary-provider-and-harness.md`.
> - **Zero-spend / pilot gate:** all DeepSeek autonomous execution is gated through the private **Kovina Operations** repository (`sparshsam/kovina-operations`): **AP-0002 pending** (bounded pilot), task **T-0008** blocked; zero-spend retained ($0, no provider credentials in GitHub). Exact founder setup (secrets + budget + flags) is in Kovina Operations `governance/providers.md` §6 and `HANDOFF.md`. OpenStudio is enrolled there at Tier 1 (founder-only merge/release).
> - **Licensing:** current license is **GPL-3.0-only** with `NOTICE` and `TRADEMARKS.md`. AGPL-3.0 mentions in historical design docs/plan and the v0.1.0 changelog entry describe the original v0.1.0 license state (changed in PR #16).
> - **Showcase:** https://openstudio-web.vercel.app live (HTTP 200, CSP headers verified); `studio.kovina.org` attached to the Vercel project, Cloudflare DNS CNAME pending.
> - **Not implemented yet:** OpenStudio UI does not read Kovina Operations state (Milestone E); weekly review/mobile founder access live in Kovina Operations roadmap; live real-model validation of any adapter has never been performed (DeepSeek pilot is the first, pending AP-0002); browser E2E/axe, coverage report, OpenAPI conformance, resource limits/retention remain open (see §8). Dependabot reports dev-tooling alerts incl. 2 critical tinypool RCE (not shipped runtime deps) — Kovina Operations AP-0004/T-0007 pending.

---

## 1. Fresh-agent orientation (read order)

1. `CLAUDE.md` — standards block, non-negotiable rules, repository map, commands, operating procedures.
2. `docs/HANDOFF.md` — this file: state, verification, decisions, limitations, debt, next-session roadmap.
3. Binding design authority: `docs/superpowers/specs/2026-12-28-openstudio-design.md` (approved 2026-12-28, including the operator's Option 1 sandbox decision).
4. Architecture decision records: `docs/ADR/0001`–`0006` (0006: DeepSeek primary provider + DeepSeek Harness adapter).
5. Reference docs as needed: `docs/Providers.md`, `docs/Architecture.md`, `docs/Security.md`, `docs/Operations.md`, `docs/Testing.md`, `docs/Platforms.md`, `docs/Contracts.md`, `docs/Adapters.md`, `docs/Development.md`, `docs/Deployment.md`.
6. Kovina Standards v1.2.0 (required reading per Manifesto): `https://github.com/sparshsam/kovina/tree/main/standards` — Manifesto, Brand Guidelines, Design Playbook, Product Architecture Playbook, plus the Authority Map in `standards/README.md`.

**Product in one line:** OpenStudio is Kovina's open-source, privacy-first, local-first operating environment for running an AI-native software studio — a loopback orchestration daemon, a virtual office web UI, real sandboxed agent processes, and fail-closed human oversight.

**Non-negotiable philosophy:** treat OpenStudio as long-lived operational infrastructure with five-star hospitality-management standards — meticulous UX, operational excellence, reliability, accessibility, security, QA, maintainability; fix issues at the root; validate milestones with real executions; never substitute simulated functionality for working implementations; preserve human oversight; only interrupt the operator for unavoidable blockers involving credentials, external permissions, financial commitments or irreversible actions. **During this closeout, and until the operator explicitly says otherwise: do not push, deploy, publish, or initiate paid agent runs.**

---

## 2. Repository state (historical v0.1.0 snapshot — see Closeout 2027-01-02 above for current state)

| Item | Value |
|---|---|
| Branch | `main` |
| HEAD at closeout | `0c909d0` `fix: harden sandboxed tree kill, budgets, auth robustness, approvals, recovery, imports and docs after whole-branch review` |
| Tag | `v0.1.0` (annotated) → `0c909d0` |
| Remote | none configured (no `origin`) |
| Version | `0.1.0` (root `package.json`; `VERSION` in `src/daemon/src/main.ts`) |
| Tracked files | 198 (196 at v0.1.0 tag + `docs/HANDOFF.md` + `docs/FutureClients.md`; handoff commit on top of tag) |
| Working tree | clean after the handoff commit |
| Package manager | npm workspaces; native install scripts approved via `package.json` `allowScripts` (`node-pty`, `esbuild`) |
| Local runtime observed | Node v26.3.0, npm 11, git 2.43, WSL2 Linux; `bwrap` available |
| Agent CLIs observed (probe only) | `claude` 2.1.358, `hermes` v1.1.2, `codex-cli` 0.141.0 |

Contents overview: `src/*` packages (see `CLAUDE.md`), `docs/`, `tests/` (24 files, 119 tests), `assets/` (real screenshots, hero images, icon master), `web/` (prepared static showcase, not deployed), `scripts/`, `.github/workflows/{ci,codeql}.yml`, root Kovina-required files, `docs/superpowers/specs/` (design), `docs/superpowers/plans/` (implementation plan).

Git history (newest first at closeout):
`0c909d0` review fixes · `291c499` docs/release assets · `d861566` web UI · `e4d7ef5` engine/transport/daemon/CLI · `61b309f` integrations · `185cc8c` adapters+bridge · `8c4b7a8` git workspace · `79d9f4e` process host · `444fffc` vault · `edb1f11` persistence · `dd40c04` engine domain · `d28a189` contracts · `11e8cff` foundation.

---

## 3. Status classification

### 3.1 Implemented and verified (Linux/WSL)

- **Contracts** — TypeBox/JSON-Schema entities/events/requests/RFC 9457 problems, OpenAPI v1, shared port types; contract tests.
- **Engine** — workspaces, agents + role templates, tasks DAG, runs/sessions, policies (deny > first match > ask), approvals (TTL, auto-deny on stop/halt/failure/shutdown/recovery, snapshot commits, integration gates, opt-in audit), budgets, ledger + editable pricing, knowledge/context bundles, providers, layout, events, export/import (schema validation + explicit `merge`/`empty` mode), crash recovery (PID start-time check, no auto-restart), emergency halt (descendant-tracked tree kill), concurrent-start guard, dependency-gated dispatch.
- **Persistence** — `node:sqlite` WAL, idempotent up/down migrations, `PRAGMA quick_check` at startup.
- **Vault** — AES-256-GCM, scrypt passphrase + keychain adapters, write-only metadata, redaction; passphrase path verified live and in tests (in-memory keychain test double).
- **Process host** — real PTY (`node-pty`) and pipes, argv-only spawn, environment allowlist, spawn-error settlement, descendant discovery, full-tree kill escalation, process start-time token, sampling/`which`, bubblewrap T1 argument builder and real T1 sandbox negative/positive/tree-kill tests.
- **Git workspace** — worktrees, stacked base refs, dirty status/diff stat, snapshot commits, cleanup/prune.
- **Adapters** — Claude Code (managed stream-json + interactive PTY, permission-prompt-tool payload normalization, no bypass flags), Hermes (interactive PTY, `--provider`/`-m`, no `-z`/`--yolo`), Codex (`exec --json --sandbox workspace-write`), fixture adapter (dev/test only, `OPENSTUDIO_ENABLE_FIXTURE=1`).
- **Agent bridge** — per-run scoped MCP stdio server + CLI; generic and Claude Code approval payloads; `task_complete`, `request_input`, `propose_task`, `propose_knowledge`, `report_progress`, `approve`.
- **Transport/auth** — loopback HTTP/WS, pairing code → HttpOnly SameSite=Strict cookie, bearer device token, Origin/Host allowlists, CSRF, malformed-cookie/path resilience, authenticated WebSocket upgrades, 1 MB frame cap, CSP + external `/theme.js`, static UI serving with traversal protection, session list/revoke by prefix.
- **Daemon/CLI** — single-instance lock (O_EXCL + stale takeover), atomic `runtime.json`, heartbeat, graceful shutdown auto-denying approvals, validated env (`OPENSTUDIO_PORT`, `OPENSTUDIO_LOG_LEVEL`, `OPENSTUDIO_HALT_ON_START`, `OPENSTUDIO_SANDBOX_ALLOW_NETWORK`, etc.), engine published only after recovery, corrupt-DB refusal; CLI `start/status/doctor/pair/halt/resume/unlock/workspaces/agents/tasks/runs/approvals/adapters/stop/export/import/version/help` (`start/status/halt/resume/help` exercised live; others API-backed).
- **UI** — Pairing, Floor (workstation grid + list view, create agent, workspace registration), Workstation (xterm.js live stream/PTY, run details, activity log, approvals, messages, recovery actions), Projects (tasks, dispatch gating, runs, snapshot commits, knowledge), Call sheet, Ledger (stats, budgets, safe defaults, pricing table, usage log), Settings (runtime, vault, providers, policies, integrations, adapters, browser sessions, data export/import with conflict policy). Build, serving/CSP tests, and live browser validation passed with zero console errors.
- **Integrations** — GitHub and Vercel clients implemented with mocked-fetch unit tests; mutating actions approval-gated; integration action denial path tested (no network).
- **Repository quality** — Kovina root docs, scripts, CI matrix workflow + CodeQL workflow, docs set, ADRs, real screenshots/hero, icon master, static `web/` showcase files, boundary enforcement.

### 3.2 Implemented but NOT verified (be explicit before claiming)

- **Live real-agent model runs** — never executed (credentials + real spend). Only `--version` probes, argv/parsing unit tests, bridge payload tests and fixture-agent end-to-end runs were done. Claude Code's real permission-prompt-tool exchange and Hermes/Codex live behavior need operator validation.
- **Real external GitHub / Vercel API calls** — clients tested with injected fake fetch only; no real token or network call was made. Live push/PR/deploy/rollback/promote remain unverified.
- **OS keychain backends on real Linux Secret Service / macOS Keychain** — code exists (`secret-tool`, `security`); tests used passphrase + in-memory keychain; live WSL run used passphrase.
- **Windows-native and macOS runtimes** — suite has platform-aware opt-ins/skips and the CI workflow is configured for all three OSes, but only Linux/WSL has been exercised. macOS/Windows CI runs have not been observed.
- **Hosted showcase site** — `web/` is prepared (static, CSP headers, `vercel.json`, `_headers`); not served or deployed; links/CSP not externally audited.
- **Automated browser E2E / accessibility audit** — no Playwright/axe suite; UI checks are TypeScript, build, Vitest serving test, and a manual live-browser session.
- **Coverage percentage** — `npm run test:coverage` was not run; no coverage report/evidence stored.
- **Full handler-vs-OpenAPI conformance test** — OpenAPI was expanded and contract tests assert key paths, but no automated conformance test validates every handler/request/response against the spec.

### 3.3 Scaffolded only (not implemented)

- `src/desktop` — Tauri 2 shell notes/architecture only.
- `src/visualization3d` — README only; no renderer.
- `src/clients` — README only (mobile/future clients).
- `web/` — static showcase files prepared; not deployed/connected to anything.
- Future: Codex native approval bridge, Hermes ACP/structured mode, direct OpenAI-compatible adapter, T2 OS sandbox tiers (macOS `sandbox-exec`, Windows AppContainer), optional DB encryption, mobile app, 3D office.

### 3.4 Deferred / known limitations

See `docs/Security.md` §Known limitations and §8 below: T0 platforms, bounded budget overshoot, plaintext DB/logs under OS full-disk encryption, resource limits only wall-clock/concurrency/output caps, no retention pruning, T1 shares network by default (can disable with `OPENSTUDIO_SANDBOX_ALLOW_NETWORK=0`), T1 mounts repo `.git` rw, single-user trust model, prompt-injection risk within allowlisted commands.

---

## 4. Verification results (2026-12-28 → 2026-12-29)

- `npm run typecheck` — clean.
- `npm run lint` — clean, 0 errors/0 warnings (ESLint + boundary check).
- `npm run boundaries` — Boundaries OK (22 packages).
- `npm run build` — success: UI `index` 288.87 kB (gzip 85.52 kB), CSS 17.27 kB (gzip 4.18 kB), lazy xterm chunk 330.51 kB (gzip 83.39 kB), 22 static routes.
- `npm test` — **24 test files, 119 tests, all passing** on Linux/WSL with real `bwrap` T1 sandbox; 0 leaked agent/bwrap processes after the suite.
- **Fresh whole-branch review** (before closeout) found 3 Critical + 18 Important findings. All 3 Critical and 17 of 18 Important were fixed in one TDD pass with regression tests (92 → 119 tests); details in `CHANGELOG.md` → Fixed. The deferred Important item is automated handler-vs-OpenAPI conformance testing + observed macOS/Windows CI runs. Minor findings are listed as technical debt below.
- **Live browser validation** (Chrome via MCP against a real daemon): paired with one-time code; registered `/tmp/os-demo-repo`; created four agents; created tasks; dispatched sandboxed fixture runs; verified isolated branch commit `openstudio/commit-a-studio-badge-fi-…` containing `fixture-change.txt`; ledger showed `$0.2500` reported cost; created default budgets; rendered Floor/Workstation/Projects/Ledger/Settings; fixed two CSP defects discovered live (inline theme script → `/theme.js`; invalid IPv6 CSP source removed); final Ledger (pricing) and Settings (browser sessions, conflict policy) re-checked with **zero console errors**.
- **Live CLI validation**: with daemon unlocked via `OPENSTUDIO_VAULT_PASSPHRASE`, `status`, `halt --reason`, `resume` succeeded against the running daemon.
- **Harness probes only**: Claude Code 2.1.358, Hermes v1.1.2, Codex 0.141.0 detected by Settings/Adapters; no model calls were made.
- **Not done during closeout:** no push, no deploy/publish, no paid agent runs; v0.1.0 tag untouched.

---

## 5. Architectural and product decisions (preserved — do not silently change)

Binding spec: `docs/superpowers/specs/2026-12-28-openstudio-design.md` (approved). ADRs in `docs/ADR/`:

1. **TypeScript-first architecture with runtime-independent contracts** — Node/TS monorepo under `src/`, hexagonal engine, JSON Schema/OpenAPI contracts, seams for Rust migration.
2. **Local transport and auth** — loopback only, ephemeral port in `runtime.json` (0600), pairing code → HttpOnly SameSite=Strict cookie, bearer device token in vault/env, Origin/Host allowlist, CSRF header, no token in localStorage.
3. **Contracts and versioning** — TypeBox JSON Schema source of truth, `/v1`, event envelope `openstudio.event/1` with monotonic `seq`, additive-only within v1.
4. **Linux/WSL T1 sandbox (operator decision, Option 1)** — `bwrap` user namespaces default on; worktree, repo `.git`, harness config, bridge support files, plus read-only host paths for Node/harness executable dirs; data dir/vault/SSH/other repos not mounted; T0 requires recorded explicit `allowUnsandboxed` opt-in + disclosure; every run records its actual tier.
5. **Execution model and budgets** — Agent identity → Session (resume handle) → Run (one process tree, one worktree); Managed (structured pipes) vs Interactive (real PTY) modes; scoped agent bridge; completion requires `task_complete` (or explicit operator completion); stacked dependent branches; `needs_commit` + approval-gated snapshot commit; budgets are guardrails with bounded single-turn overshoot, hard breach stops run and blocks dispatch (`budget_stopped`).

Additional decisions made during implementation/review (also binding unless the operator approves a change):

- Policy classification: any matching `deny` wins, else first matching rule, else `ask` (fail closed).
- Kill escalation tracks descendants **before** first signal and verifies death of all tracked PIDs; T0 opt-in audits recorded for both workspace and agent subjects.
- Approvals expire at TTL; pending approvals auto-deny on run stop/failure, halt, shutdown and recovery; decisions on expired/non-pending approvals are rejected.
- Recovery: DB `quick_check` before migrations; engine published to transport only after recovery; orphan sweep verifies recorded process start time (PID reuse safe); never auto-restart runs.
- Import: every entity validated against its schema before writing; non-empty target requires explicit `merge` or `empty` mode.
- Costs without harness-reported price are marked `estimated`; editable local pricing table (`GET/PUT /v1/pricing`, Ledger UI).
- Claude permission-prompt payloads normalized into command/path requests; Claude interactive input is plain text (stream-json only in managed mode).
- Documented env vars are validated at startup; `OPENSTUDIO_HALT_ON_START` persists halted state before serving; `OPENSTUDIO_SANDBOX_ALLOW_NETWORK=0` enables `--unshare-net`.
- Release version label: **v0.1.0 (Experimental)** — honest scope given unbuilt Tauri shell, undeployed site and unverified live-agent runs.

Any change to these decisions requires an ADR/design update and, for security boundaries or approval requirements, explicit operator approval.

---

## 6. Security boundaries and approval requirements (must survive future work)

- **Daemon exposure:** binds `127.0.0.1`/`::1` only (non-loopback requires `OPENSTUDIO_ALLOW_REMOTE=1`, never used by product). Unauthenticated → 401; foreign Origin/non-loopback Host → 403; cookie mutations need `x-openstudio-csrf: 1`; WS upgrades authenticated; malformed requests rejected without crashing.
- **Sandbox:** T1 default on Linux/WSL; T0 only with recorded `sandbox_opt_in` approval + event and UI disclosure. Never claim a tier that is not enforced. The hosted website is static and never connects to the daemon.
- **Vault:** app-level AES-256-GCM only; DB/logs plaintext under OS FDE (documented). Secrets write-only via API; exported/logged data excludes/redacts them; provider secrets injected per run only; bridge token scoped to one run and cannot approve or read vault.
- **Approvals (fail-closed):** non-allowlisted commands/path writes/git/integration actions; Claude Code permission prompts via `approve`; integration mutations (GitHub push/PR/comment, Vercel deploy/rollback/promote); snapshot commits; unsandboxed opt-in. No agent can approve; no permission-bypass flags (`--dangerously-skip-permissions`, `bypassPermissions`, Hermes `-z`/`--oneshot`/`--yolo`) may ever be added.
- **Budgets:** envelopes guardrails; hard breach stops run (`budget_stopped`), blocks scope dispatch, requires human raise/override; no agent bypass.
- **Emergency stop / recovery:** halt persists state, auto-denies pending approvals, kills full descendant trees; resume is human-only; crash recovery never auto-restarts/spends.
- **Privacy:** zero telemetry/analytics/cloud component; no accounts; no hidden network calls.
- **Five-star standard:** no simulated features; unknown adapter output surfaced; estimated vs reported costs distinguished; docs and tests are part of shipping; accessibility (keyboards, 44px targets, reduced motion, focus, landmarks) is baseline; every new dependency is a risk.

---

## 7. Operating procedures (quick reference)

```bash
# Verify (run before claiming anything works)
npm run typecheck && npm run lint && npm run build && npm test
# Fresh clone needs UI built before tests (ui.test.ts serves src/ui/dist): npm run build, then npm test.
scripts/doctor.sh                      # node/git/bwrap/keychain/harness CLI probe

# Run locally (real harnesses; needs provider creds in vault/providers)
OPENSTUDIO_VAULT_PASSPHRASE='…' node bin/openstudio.mjs start --port 4477
# No-cost demo (deterministic fixture adapter; still real processes/sandbox/git/bridge)
scripts/dev.sh    # or: node bin/openstudio.mjs start --fixture
# Pair: open printed URL, enter pairing code; or `openstudio pair` (needs token)
# Token for CLI: OPENSTUDIO_DEVICE_TOKEN, or vault device_token when vault unlocked
# Halt / resume: UI Stop (two-step) or `openstudio halt --reason "…"` / `openstudio resume`
# Export/import: Settings → Export/Import data, or `POST /v1/export`, `POST /v1/import {dirPath, mode}`
# Recovery after crash: restart daemon → Workstation/Projects offers Resume / Re-run / Cancel; nothing auto-restarts
```

- Data dir: `~/.local/share/openstudio` (Linux/WSL, XDG), `~/Library/Application Support/OpenStudio` (macOS), `%LOCALAPPDATA%\OpenStudio` (Windows). Contents: `openstudio.db`, `vault.json`, `runtime.json`, `daemon.lock`, `logs/<sessionId>.log`, `worktrees/`, `exports/`.
- **Testing gotchas:** never use synchronous child-process waits against the in-process daemon in tests (deadlock); integration tests set `OPENSTUDIO_STOP_GRACE_MS=120`; fixture is dev/test only.
- **Code workflow:** design/spec → plan (`superpowers:writing-plans`) → TDD (`superpowers:test-driven-development`) → boundary check → full suite/build → fresh whole-branch review → fix Critical/Important with RED→GREEN tests → commit locally. Do not bypass Kovina standards; keep `CHANGELOG.md` and `docs/` in sync.
- **Release:** SemVer; update version in root `package.json` and `src/daemon/src/main.ts`; CHANGELOG; checklist in `docs/Deployment.md`; tag local. Never move/delete existing tags (v0.1.0 immutable).
- **External actions:** pushing, publishing, deploying and paid agent runs require explicit operator instruction. No remote exists today.

---

## 8. Known limitations and technical debt

**Platform/verification gaps**
- Windows-native and macOS runtimes unverified; CI workflow configured for Ubuntu/macOS/Windows but only Linux/WSL observed.
- Real harness live model runs (auth, MCP tool exposure, permission prompt flow, usage reporting in real runs) unverified.
- Real GitHub/Vercel network calls and live token scopes unverified (mocked tests + denial path only).
- OS keychain (Secret Service/macOS Keychain) real backend unverified; WSL uses passphrase fallback.
- No automated browser E2E or axe audit; `ui.test.ts` requires `src/ui/dist` built first (CI builds before tests).
- Full handler-vs-OpenAPI conformance test missing (OpenAPI expanded + partial assertions only).
- Coverage report not run/published; no coverage gate in CI.

**Engineering debt (review minors, recorded for later)**
- Resource limits: `memoryMb`/`cpuPercent`/`idleMs`/`outputRateBytesPerSec`/`maxOutputBytes` in `ProcessLimits` are not enforced; only wall-clock timeout, concurrency caps, log/output caps, WS 1 MB cap. No automated retention pruning (30-day log cleanup documented but not scheduled); `terminalBuffers` map entries not evicted.
- Transaction granularity: `startRun` performs several separate commits around worktree/context/spawn; `recordUsage` commits ledger and budget events separately; snapshot-commit approval marks approved before executing the commit (if commit fails, approval stays approved with an error and no run completion).
- `src/engine/src/engine.ts` is a large monolith (planned split into recovery/halt/approvals/ledger/knowledge/integrations/export modules not done; `writeTerminal` cleanup done, `clock` dep wired).
- Dependents of a failed/cancelled task are not explicitly marked `blocked` (they remain not-ready); dirty worktrees from failed/cancelled/interrupted runs cannot request snapshot commit (only `needs_commit`); no “Ask agent to commit (resume session)” UI action.
- UI polish: no budget limit editing or danger-zone reset in Settings; no live approval countdown; Approvals/history basic; Projects tabs use `role="tab"` without arrow-key behavior; some row/ghost action targets <44px; Floor `workspaceIds` state initialized once (can go stale if workspaces added later); Workstation shows limited run history selection (select box).
- Daemon edges: `apiBaseUrl` and CLI assume `http://127.0.0.1` even when bound to `::1`/`localhost`; `authSessions` rows can accumulate across locked-vault restarts; `writeRuntime`/lock fixed (O_EXCL + rename) but no boot-id check; `runtimeTarget` stored but unused (daemon runs natively; WSL support = running the daemon inside WSL).
- Process-host: Windows `taskkill /T /F` is immediate (no graceful stage); POSIX memory sampling uses `ps`; no Windows StartTime token (orphan sweep falls back to PID-only on non-Linux).
- Adapters: Hermes structured/ACP mode and Codex native approval bridge not implemented; Claude permission-prompt contract verified via unit/bridge tests and normalization, not against a live Claude Code permission exchange; managed-mode missing-binary error surfaces as generic exit code when wrapped by bwrap (run still fails cleanly).
- Test/CI: test-only fixture adapter is intentionally excluded from production builds unless env flag; CI does not run real harnesses or browser E2E; no Dependabot/audit triage done; `npm audit` not run in this session.

**Documented limitations** (see `docs/Security.md`): T0 platforms; bounded single-turn budget overshoot; plaintext SQLite/logs under OS FDE; T1 network shared by default (can disable); T1 mounts repo `.git` rw; single-user trust model; prompt injection risk within allowlisted commands.

---

## 9. Prioritized next-session roadmap (updated at closeout 2027-01-02)

> Do not start a new development phase without founder agreement. Autonomous execution is DeepSeek-only and zero-spend until Kovina Operations **AP-0002** is approved and secrets/budgets/flags are set by the founder.

### P0 — DeepSeek autonomous pilot (blocked on founder AP-0002; zero-spend)
1. Founder setup (Kovina Operations `governance/providers.md` §6): create dedicated DeepSeek key + add repo secrets `DEEPSEEK_API_KEY` and `OPS_AGENT_TOKEN` (fine-grained: only `sparshsam/openreader`); approve `AP-0002` (Option A recommended: $1/task · $2/day · $10/month · 500k tokens/task · 16,384 max output/request · concurrency 1 · 0 retries · `deepseek-flash`); apply policy/budget/task flags.
2. Run Kovina Operations Actions → **DeepSeek Agent** → `T-0008` (OpenReader stale PR #76 hero icon 864px revival). It preflights, installs pinned `dsh@0.4.1-alpha.2`, runs `dsh headless` in workspace-write + approval-policy never, verifies, opens the OpenReader PR (never merged), records usage/cost/ledger/report.
3. Independently QA the PR (separate DeepSeek session + deterministic checks — not an independent provider), founder review, then reset billable controls to zero.
4. Live-model validation of the legacy Claude Code / Hermes / Codex adapters is **deferred** (no Anthropic/OpenAI/Claude subscription or API is available or authorized); keep their unit/argv/probe tests; no live calls.
5. Validate one approval-gated integration action only against available real credentials on throwaway targets if/when authorized; never leak tokens to logs/argv/events.

### P1 — Remaining engineering issues (unchanged, in priority order)
1. OpenStudio security remediation: dev-toolchain Dependabot alerts (2 critical tinypool RCE, dev-only) — tracked in Kovina Operations `AP-0004`/`T-0007`; triage OpenStudio Dependabot PRs (`T-0006`); upgrade vitest/coverage-v8/transitive deps with full CI.
2. Resource enforcement + retention: idle/memory/CPU limits via `ProcessHost.sample`, evict `terminalBuffers`, scheduled log/event retention, output byte caps.
3. Transaction tightening: single transaction for initial `startRun`; ledger+budget atomicity; safe snapshot-commit failure handling; stale approvals/errors.
4. OpenAPI conformance test, coverage report, `ui.test` fresh-clone behavior; Dependabot config already added.
5. Scheduler/UI polish (dependents blocked, dirty-run snapshot flow, budget editing, danger-zone, countdown, keyboard tabs, target sizes, Floor state sync, `::1`, auth cleanup, `runtimeTarget`).
6. Refactor `engine.ts` into planned modules; adapter depth only for DeepSeek/approved providers (e.g., verify `max_tokens_per_request` in DSH profile before live pilot).

### P2 — Cross-platform verification (CI matrix done; local manual checks remain)
1. GitHub Actions CI matrix is observed green on Ubuntu/macOS/Windows (v0.1.2 main CI and PR #15/#16). Remaining: manual `docs/Platforms.md` checklists on native macOS (Keychain, PTY, T0) and Windows (ConPTY, taskkill, paths) and T2 sandbox tiers (macOS `sandbox-exec`, Windows AppContainer/Job Object) with negative/positive tests; never claim unenforced tiers.

### P3 — GitHub publication — COMPLETED 2027-01-01
- Public repo `sparshsam/openstudio`; main + tags v0.1.0/v0.1.1/v0.1.2; branch protection required CI+CodeQL; secret scanning/push protection/Dependabot security updates enabled. Preserve tags/history.

### P4 — Website deployment — COMPLETED 2027-01-01
- Static showcase deployed at https://openstudio-web.vercel.app (HTTP 200, CSP headers verified); `studio.kovina.org` attached; Cloudflare DNS CNAME pending.

### P5 — Future native clients and capabilities (each requires its own design/approval)
1. Implement Tauri 2 desktop shell from `src/desktop` scaffolding (supervise daemon, keychain device token, deep links with confirmation, DPI-aware Windows icons, packaging/notarization; Windows default to WSL-hosted daemon).
2. Mobile client (approval/monitoring) and optional 3D office as pure `/v1` contract clients consuming layout/event APIs; do not fork engine.
3. Optional: database encryption, read-only `.git` sandbox hardening, direct OpenAI-compatible adapter, richer integration actions (still approval-gated), OpenAudit compliance pass.

---

## 10. Fresh-agent do-not list

- **Do not push, deploy, publish, create remote repos, or run paid agent/model calls** without explicit operator instruction.
- Preserve `v0.1.0` tag and existing commits; do not rewrite history.
- Never add telemetry/analytics/cloud backend or let the website connect to the daemon.
- Never bind the daemon to non-loopback (except explicit dev flag), never disable auth/CSRF/Origin checks for convenience.
- Never pass permission-bypass flags to harnesses or allow agents to approve themselves; keep approvals fail-closed and TTL/auto-deny behavior.
- Never replace real processes/sandbox/bridge with mocks in production paths; fixture adapter is dev/test only.
- Never claim sandbox enforcement on platforms/tiers that are not implemented; keep T0 disclosure and explicit opt-in.
- Keep docs and tests truthful; update `CHANGELOG.md`, `docs/`, `CLAUDE.md`/`AGENTS.md`/this handoff when state changes.

---

## 11. Closeout record (2026-12-29)

- Updated: `CLAUDE.md`, `AGENTS.md`, this `docs/HANDOFF.md`, `ROADMAP.md`, `README.md` status section, `docs/Architecture.md` (recovery/integrity + performance figures), `docs/Security.md` (limitations/tests sync), `docs/Development.md`/`docs/Deployment.md` pointers, `docs/FutureClients.md` (closes the design's prepared-surface reference), `docs/HISTORY.md` closeout entry, `CHANGELOG.md` `[Unreleased]` handoff notes.
- Committed locally on `main` after `0c909d0`; `v0.1.0` tag left untouched at `0c909d0`.
- Working tree clean; no OpenStudio daemon/test/bwrap processes left running; no remote configured; no push/deploy/publish/paid runs performed.
- Harness-managed MCP/Chrome processes belong to the Claude Code session and end when the session terminates.
