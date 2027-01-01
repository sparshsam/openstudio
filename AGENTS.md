# OpenStudio — Agent Operating Notes

`CLAUDE.md` is the primary source of truth for standards, architecture, rules, boundaries and procedures. `docs/HANDOFF.md` is the current-state handoff (v0.1.0) — read both first, then the binding design and ADRs.

- **Design authority:** `docs/superpowers/specs/2026-12-28-openstudio-design.md`
- **Handoff / state / verification / debt / roadmap:** `docs/HANDOFF.md`
- **Decisions:** `docs/ADR/0001`–`0006` (0006: DeepSeek primary provider + DeepSeek Harness adapter; see `docs/Providers.md`)
- **Plan (historical):** `docs/superpowers/plans/2026-12-28-openstudio-implementation.md`
- **Kovina Standards v1.2.0:** https://github.com/sparshsam/kovina/tree/main/standards (required: Manifesto, Brand Guidelines, Design Playbook, Product Architecture Playbook; Authority Map in `standards/README.md`)

## Current state (2027-01-01)

- **Version:** v0.1.2 (Experimental), public repo https://github.com/sparshsam/openstudio (`main`, protected: required Ubuntu/macOS/Windows CI + CodeQL checks); `v0.1.0` tag preserved at `0c909d0`; v0.1.1 publication, v0.1.2 cross-platform fixes. CI matrix observed green on all three OSes. Static showcase deployed at https://openstudio-web.vercel.app (`studio.kovina.org` DNS pending). Enrolled in private Kovina Operations (`sparshsam/kovina-operations`) at Tier 1; merge/release remain founder-only.
- **Verified on Linux/WSL:** typecheck, lint, boundaries, build, 119 tests / 24 files, 0 leaked sandboxed processes, live browser (fixture runs, UI screens, CSP clean), live CLI `status/halt/resume`, harness `--version` probes (Claude Code 2.1.358, Hermes v1.1.2, Codex 0.141.0).
- **Implemented but unverified:** live real-agent model runs; real GitHub/Vercel API calls; OS keychain on real Linux/macOS; Windows-native/macOS local runtimes (CI matrix now on GitHub Actions — see Actions results); automated browser E2E/axe; coverage; full OpenAPI conformance test.
- **Scaffolded only:** `src/desktop` (Tauri 2), `src/visualization3d`, `src/clients`. `web/` static showcase is deployed at https://openstudio-web.vercel.app.
- **Completed 2027-01-01:** P3 GitHub publication (public repo, CI matrix, CodeQL) and P4 static showcase deployment (Vercel; DNS for studio.kovina.org pending).
- **Next-session priorities (full detail in `docs/HANDOFF.md` §9 and `ROADMAP.md`):** P0 real-agent validation (operator-approved, cost-aware, scratch repo) → P1 remaining engineering issues (resource limits/retention, transaction tightening, OpenAPI conformance, scheduler/UI polish, engine split) → P2 cross-platform verification (macOS, Windows, CI runners) → P5 future native clients (Tauri/mobile/3D; each needs its own design).

## Invariants every agent must preserve

1. **Do not push, deploy, publish, create remotes or run paid agent/model calls** without explicit operator instruction. Never rewrite/move the `v0.1.0` tag or existing history.
2. **Kovina five-star philosophy:** long-lived operational infrastructure; meticulous UX, reliability, accessibility, security, QA, maintainability; fix root causes; validate with real executions; never fake/simulate functionality in production paths; human oversight always.
3. **Layer boundaries:** enforced by `scripts/check-boundaries.mjs` (`npm run boundaries` / `npm run lint`). `contracts` has no internal deps; `engine` imports only `contracts` + own modules; infrastructure implements engine ports; `transport` uses contracts+engine; `ui` uses contracts types + ui-kit only; `daemon`/`cli` are composition roots.
4. **Security boundaries:** loopback-only daemon; pairing/session cookie + bearer device token; Origin/Host allowlist; CSRF header for cookie mutations; strict CSP; no token in localStorage; vault write-only + redacted; per-run bridge token scoped; T1 `bwrap` sandbox default on Linux/WSL with data dir/vault/SSH/other repos hidden; T0 only with recorded explicit `allowUnsandboxed` opt-in + disclosure; every run records actual sandbox tier. Hosted site (`web/`) is static and never connects to the daemon.
5. **Approvals fail closed:** no agent self-approval; no bypass flags (`--dangerously-skip-permissions`, `bypassPermissions`, Hermes `-z`/`--oneshot`/`--yolo`); integration mutations and snapshot commits require human approval; approvals TTL-expire and auto-deny on stop/halt/shutdown/recovery.
6. **No shell interpolation:** spawn with argv arrays only. Never add telemetry/analytics/cloud backend/accounts.
7. **Tests & docs are part of shipping:** TDD for behavior changes; run `npm run typecheck && npm run lint && npm run build && npm test` before claiming done (fresh clone: build UI before tests); never use synchronous child-process waits against the in-process daemon in tests; fixture adapter is dev/test only. Update `CHANGELOG.md`, docs, `CLAUDE.md`/`AGENTS.md`/`docs/HANDOFF.md` when state changes.
8. **Recovery/halt invariants:** halt persists state, auto-denies approvals and kills full descendant trees; recovery verifies process start times, auto-denies approvals, and never auto-restarts or spends without a human.
9. Prefer boring, minimal dependencies; every new dependency is a risk. Keep commands/docs truthful — distinguish implemented/verified/unverified/deferred/scaffolded.

## Quick commands

```bash
npm run typecheck && npm run lint && npm run build && npm test
scripts/doctor.sh
node bin/openstudio.mjs --help
scripts/dev.sh   # UI build + daemon with deterministic fixture adapter (no model calls)
```
