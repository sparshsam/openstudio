# Roadmap

OpenStudio is developed in validated phases (design: `docs/superpowers/specs/2026-12-28-openstudio-design.md` §9). Current release: **v0.1.2 (Experimental)** — public at https://github.com/sparshsam/openstudio (`v0.1.0` → `0c909d0`, `v0.1.1`, `v0.1.2` preserved). **`main` (post-v0.1.2, unreleased):** DeepSeek Harness adapter (PR #15), GPL-3.0-only license standardization (PR #16), 126/126 tests, CI matrix + CodeQL green. Next-session closeout handoff: [`docs/HANDOFF.md`](docs/HANDOFF.md) and Kovina Operations `HANDOFF.md`. Full state, verification evidence, limitations and technical debt live in [`docs/HANDOFF.md`](docs/HANDOFF.md).

## Where v0.1.0 stands

| Phase | Theme | Planned version | Status in v0.1.0 |
|---|---|---|---|
| 0 | Foundation & standards (repo, docs, contracts, CI, design tokens) | — | **Done** |
| 1 | Local engine core, persistence, transport, CLI | 0.1.0 | **Done** |
| 2 | Claude Code & Hermes adapters, worktrees, live terminals, sandbox, minimal UI | 0.2.0 | **Done** (landed in 0.1.0) |
| 3 | Governance: approvals, policies, budgets & ledger, vault UX, hard limits | 0.3.0 | **Done** (landed in 0.1.0; hard resource limits remain deferred — see below) |
| 4 | Studio experience: Floor, Workstations, tasks, knowledge, accessibility, performance | 0.4.0 | **Done** (landed in 0.1.0; UI polish debt tracked in handoff) |
| 5 | Integrations (GitHub, Vercel) + Codex adapter | 0.5.0 | **Done** for clients/adapter + approval flow; live external API calls unverified (need operator tokens) |
| 6 | Distribution: Tauri 2 desktop shell, static showcase site, 1.0.0 release | 1.0.0 | **Partial**: `web/` static showcase deployed at https://openstudio-web.vercel.app; Tauri shell/mobile/3D scaffolding only |

**Implemented & verified (Linux/WSL):** engine, SQLite persistence/migrations/integrity, encrypted vault (passphrase path), process host + bubblewrap T1 sandbox (negative/positive/tree-kill tests), git worktrees + stacked branches + snapshot commits, Claude Code/Hermes/Codex adapters (argv/parsing/probes; no live model calls) + fixture adapter, scoped agent bridge, loopback transport auth/CSRF/Origin/CSP/WS, daemon lifecycle/recovery/halt, CLI core, React UI views, docs/CI/screenshots/icon, import validation, pricing, approvals TTL/auto-deny, session revocation.

**Implemented but unverified:** live real-agent model runs; real GitHub/Vercel network calls; OS keychain real backends; Windows-native and macOS runtimes/CI runners; hosted website; automated browser E2E/axe; coverage report; full handler-vs-OpenAPI conformance. See `docs/HANDOFF.md` §3.

**Scaffolded only:** `src/desktop` (Tauri 2), `src/visualization3d` (3D office), `src/clients` (mobile). `web/` static showcase is deployed at https://openstudio-web.vercel.app (custom DNS pending). See `docs/HANDOFF.md` §3.3.

**Deferred / technical debt:** memory/CPU/idle resource limits and log retention pruning; transaction tightening (`startRun`/`recordUsage`/snapshot-commit edge); `engine.ts` modular split; dependents blocked marking; dirty failed-run snapshot handling; Settings budget editing/danger-zone reset/approval countdown/target sizes/keyboard tabs; `::1` base URL; auth session cleanup; `runtimeTarget` semantics; adapter depth (Hermes ACP, Codex native approvals, direct OpenAI-compatible adapter). Full list: `docs/HANDOFF.md` §8.

## Next-session roadmap (prioritized — closeout 2027-01-02)

### P0 — DeepSeek autonomous pilot (zero-spend until founder AP-0002 in Kovina Operations)
- Provider correction: **DeepSeek API only** via official DeepSeek Harness (`dsh headless`, pinned 0.4.1-alpha.2); **ChatGPT Plus** founder-directed complementary only; no Claude/Anthropic/OpenAI API. Adapter `deepseek-harness` is merged on main (PR #15).
- Founder setup + bounded budgets are in private `sparshsam/kovina-operations`: `governance/providers.md` §6, `HANDOFF.md`, pending **AP-0002**, blocked pilot **T-0008** (OpenReader stale PR #76 hero icon 864px revival).
- After approval: run DeepSeek Agent → review OpenReader PR (never merged) + QA in a separate DeepSeek session → record actual usage/cost → reset billable controls. Legacy Claude/Hermes/Codex live validation is deferred (no credentials/authorization).

### P1 — Security & remaining engineering issues
1. OpenStudio dev-toolchain Dependabot alerts (2 critical tinypool RCE, dev-only; Kovina Operations AP-0004/T-0007) + Dependabot PR triage (`T-0006`).
2. Resource limits & retention; transaction tightening; OpenAPI conformance/coverage; scheduler/UI polish; `engine.ts` split; verify DSH `max_tokens_per_request` profile config before live pilot.
3. Verify live integration clients only when real credentials are available and authorized.

### P2 — Cross-platform verification (CI done; local manual remaining)
- CI matrix green on Ubuntu/macOS/Windows (done). Remaining: native manual checklists (`docs/Platforms.md`), T2 sandbox tiers (macOS `sandbox-exec`, Windows AppContainer/Job Object) with tests.

### P3 — GitHub publication — COMPLETED 2027-01-01
### P4 — Website deployment — COMPLETED 2027-01-01 (Vercel showcase live; studio.kovina.org DNS pending)
### P5 — Future native clients and capabilities (design-gated)
- Tauri 2 desktop, mobile client, 3D office, optional DB encryption/read-only `.git` hardening/richer approval-gated integrations; each needs its own approved design.

## Longer-term candidates

- T2 OS sandbox tiers (macOS/Windows).
- Direct OpenAI-compatible adapter for providers not covered by CLI harnesses.
- Hermes ACP/structured mode evaluation; Codex native approval bridge.
- Optional database encryption; retention/pruning automation.
- Localization (English-first today), full accessibility audit.
