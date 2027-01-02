# OpenStudio — Agent Operating Notes

`CLAUDE.md` is the primary source of truth for standards, architecture, rules, boundaries and procedures. `docs/HANDOFF.md` is the current-state handoff (v0.1.0) — read both first, then the binding design and ADRs.

- **Design authority:** `docs/superpowers/specs/2026-12-28-openstudio-design.md`
- **Handoff / state / verification / debt / roadmap:** `docs/HANDOFF.md`
- **Decisions:** `docs/ADR/0001`–`0006` (0006: DeepSeek primary provider + DeepSeek Harness adapter; see `docs/Providers.md`)
- **Plan (historical):** `docs/superpowers/plans/2026-12-28-openstudio-implementation.md`
- **Kovina Standards v1.2.0:** https://github.com/sparshsam/kovina/tree/main/standards (required: Manifesto, Brand Guidelines, Design Playbook, Product Architecture Playbook; Authority Map in `standards/README.md`)

## Current state (2027-01-02 closeout)

- **Version:** v0.1.2 (Experimental) latest tag; `main` protected (required Ubuntu/macOS/Windows CI + CodeQL) also contains merged **DeepSeek Harness adapter** (PR #15, `603c7cd`) and **GPL-3.0-only licensing standardization** (PR #16, `7e7d299`; NOTICE + TRADEMARKS). Tags preserved: `v0.1.0` → `0c909d0`, `v0.1.1`, `v0.1.2`. CI matrix + CodeQL green on PR #15/#16 and v0.1.2 main CI. Showcase https://openstudio-web.vercel.app live (`studio.kovina.org` DNS pending). Enrolled in private Kovina Operations (`sparshsam/kovina-operations`) at Tier 1; merge/release founder-only.
- **Provider strategy:** DeepSeek API via official DeepSeek Harness (`dsh headless`, pinned 0.4.1-alpha.2) is the SOLE primary autonomous provider; ChatGPT Plus founder-directed complementary only; no Claude/Anthropic/OpenAI API. Zero-spend retained; live pilot gated by Kovina Operations AP-0002 (pending) + T-0008 (blocked). See `docs/Providers.md`, ADR 0006.
- **Verified on Linux/WSL:** typecheck, lint, boundaries (23 packages), build, **126/126 tests / 26 files**; earlier live browser (fixture runs, UI screens, CSP clean), live CLI `status/halt/resume`, harness `--version` probes (no model calls); CI matrix/CodeQL green on GitHub Actions.
- **Implemented but unverified:** live real-model runs (DeepSeek pilot pending AP-0002; legacy Claude/Hermes/Codex live validation deferred/unavailable — no Anthropic/OpenAI credentials); real GitHub/Vercel API calls; OS keychain; native macOS/Windows local runtimes (CI matrix green); browser E2E/axe; coverage; full OpenAPI conformance test.
- **Scaffolded only:** `src/desktop` (Tauri 2), `src/visualization3d`, `src/clients`. `web/` static showcase is deployed at https://openstudio-web.vercel.app.
- **Completed:** P3 publication and P4 showcase deployment (2027-01-01); cross-platform CI stabilization v0.1.2; DeepSeek Harness adapter (PR #15); GPL-3.0-only license standardization (PR #16).
- **Next-session priorities (full detail in `docs/HANDOFF.md` §9, `ROADMAP.md`, and Kovina Operations `HANDOFF.md`):** P0 DeepSeek pilot via Kovina Operations AP-0002 + T-0008 (zero-spend until approved; never use Anthropic/OpenAI) → P1 OpenStudio security remediation (Dependabot dev-toolchain alerts, AP-0004/T-0007) + remaining engineering debt → P2 native macOS/Windows manual checklists + E2E → P5 native clients. Do not begin a new phase without founder instruction.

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
