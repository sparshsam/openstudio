# Roadmap

OpenStudio is developed in validated phases (design: `docs/superpowers/specs/2026-12-28-openstudio-design.md` §9). Current release: **v0.1.2 (Experimental)** — published publicly at https://github.com/sparshsam/openstudio (`v0.1.0` tag preserved at `0c909d0`; `v0.1.1` docs/publication release). Full state, verification evidence, limitations and technical debt live in [`docs/HANDOFF.md`](docs/HANDOFF.md).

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

## Next-session roadmap (prioritized)

### P0 — Real-agent validation (operator-approved, cost-aware, scratch repo)
- Explicit operator go-ahead + budget bound + provider credentials in vault; use a scratch repository only.
- Validate Claude Code end-to-end: T1 run, live process stream, real permission prompt → Call sheet approve/deny, `task_complete`, usage/cost reporting, branch/commit, messages.
- Validate Hermes interactive PTY (provider/model flags, bridge CLI), then Codex if desired; record evidence and fix defects with tests.
- Validate one approval-gated GitHub/Vercel action against real tokens on throwaway targets; confirm secrets never leak to logs/argv/events.

### P1 — Remaining engineering issues
1. Resource limits & retention: enforce idle/memory/CPU/output-rate/max-output limits; evict terminal buffers; scheduled log/event retention with visibility.
2. Transaction tightening: single transaction for initial `startRun` state; ledger + budget event atomicity; safe snapshot-commit failure handling.
3. Contracts/CI: handler-vs-OpenAPI conformance test; coverage report + gate; Dependabot/`npm audit`; make fresh-clone `npm test` self-sufficient (UI build ordering).
4. Scheduler/UI/daemon polish: mark dependents `blocked` on dependency failure; dirty terminated-run snapshot policy; “Ask agent to commit”; Settings budget editing/danger-zone reset; approval countdown; keyboard tabs; 44 px targets; Floor workspace state sync; `::1` base URL; auth session cleanup; document/implement `runtimeTarget`.
5. Refactor `engine.ts` into planned modules without changing ports/contracts.
6. Adapter depth (requires operator sign-off on spend): verify Claude live permission-prompt tool contract; Hermes ACP/structured mode; Codex native approval bridge; direct OpenAI-compatible adapter via new ADR.

### P2 — Cross-platform verification
- Run suite + `docs/Platforms.md` manual checklists on macOS (Keychain via `security`, PTY, T0 opt-in) and Windows native (ConPTY, `taskkill`, passphrase vault, paths, T0 disclosure).
- CI matrix green observed on Ubuntu/macOS/Windows (2027-01-01, PR #9); local macOS/Windows manual checklists remain.
- Design/implement T2 sandbox tiers separately (macOS `sandbox-exec`, Windows AppContainer/Job Object FS isolation) with real negative/positive tests; only claim tiers that are enforced and labeled.

### P3 — GitHub publication (completed 2027-01-01)
- Published `sparshsam/openstudio` with `main`, immutable `v0.1.0` tag, and `v0.1.1`; CI matrix and CodeQL observed on GitHub Actions. Next: branch protection required checks and Dependabot triage.
- Verify CI/CodeQL on all three OSes; triage Dependabot/alerts; configure branch protection; add repo metadata if desired.

### P4 — Website deployment (completed 2027-01-01)
- Deployed static `web/` to Vercel Hobby project `openstudio-web` → https://openstudio-web.vercel.app. Verified HTTP 200 and CSP/security headers.
- `studio.kovina.org` attached to the project; DNS record at Cloudflare is pending (add CNAME `studio` → `cname.vercel-dns.com`).
- Optional: add OpenStudio to kovina.org catalog (separate kovina repo change, operator approval).

### P5 — Future native clients (each needs its own approved design)
- Implement Tauri 2 desktop shell from `src/desktop` scaffold (daemon supervision, keychain device token, confirmed deep links, DPI-aware Windows icons, packaging/notarization; Windows defaults to WSL-hosted daemon).
- Mobile client (approvals/monitoring) and optional 3D office as pure `/v1` contract clients (no engine fork).
- Optional: database encryption, read-only `.git` sandbox hardening, richer approval-gated integrations, OpenAudit compliance pass.

## Longer-term candidates

- T2 OS sandbox tiers (macOS/Windows).
- Direct OpenAI-compatible adapter for providers not covered by CLI harnesses.
- Hermes ACP/structured mode evaluation; Codex native approval bridge.
- Optional database encryption; retention/pruning automation.
- Localization (English-first today), full accessibility audit.
