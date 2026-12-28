# Roadmap

OpenStudio is developed in validated phases (see `docs/superpowers/specs/2026-12-28-openstudio-design.md` §9).

| Phase | Theme | Version | Status |
|---|---|---|---|
| 0 | Foundation & standards (repo, docs, contracts skeleton, CI, design tokens) | — | Done |
| 1 | Local engine core, persistence, transport, CLI | 0.1.0 | Done |
| 2 | Claude Code & Hermes adapters, worktrees, live terminals, sandbox, minimal UI | 0.2.0 | Done (in 0.1.0) |
| 3 | Governance: approvals, policies, budgets & ledger, vault UX, hard limits | 0.3.0 | Done (in 0.1.0) |
| 4 | Studio experience: Floor, Workstations, tasks, knowledge, accessibility, performance | 0.4.0 | Done (in 0.1.0) |
| 5 | Integrations (GitHub, Vercel) + Codex adapter | 0.5.0 | Done (client + approval flow in 0.1.0; live API use needs operator tokens) |
| 6 | Distribution: Tauri 2 desktop shell, static showcase site, 1.0.0 release | 1.0.0 | **Partial**: static showcase prepared in `web/` (not deployed); Tauri shell scaffolding only |

All planned engine/UI phases landed together in the first functional release **v0.1.0** (Experimental). The remaining Phase 6 work is intentionally outstanding:

- Implement and package the Tauri 2 desktop shell (`src/desktop`), including Windows/WSL daemon supervision and installers.
- Publish the static showcase website at `studio.kovina.org` (operator go-ahead required).
- Real-agent validation runs with operator credentials on scratch repositories.

Longer-term candidates (each needs its own approved design):

- Mobile client (monitoring/approvals) — contract-compatible future client.
- Optional 3D office visualization consuming the same layout/event contracts.
- macOS `sandbox-exec` and Windows AppContainer sandbox tiers (T2).
- Optional database encryption; read-only `.git` sandbox hardening.
- Direct OpenAI-compatible adapter for providers not covered by CLI harnesses.
- Hermes ACP/structured mode evaluation; Codex native approval bridge.
