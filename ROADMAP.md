# Roadmap

OpenStudio is developed in validated phases (see `docs/superpowers/specs/2026-12-28-openstudio-design.md` §9).

| Phase | Theme | Version |
|---|---|---|
| 0 | Foundation & standards (repo, docs, contracts skeleton, CI, design tokens) | — |
| 1 | Local engine core, persistence, transport, CLI | 0.1.0 |
| 2 | Claude Code & Hermes adapters, worktrees, live terminals, sandbox, minimal UI | 0.2.0 |
| 3 | Governance: approvals, policies, budgets & ledger, vault UX, hard limits | 0.3.0 |
| 4 | Studio experience: Floor, Workstations, tasks, knowledge, accessibility, performance | 0.4.0 |
| 5 | Integrations (GitHub, Vercel) + Codex adapter | 0.5.0 |
| 6 | Distribution: Tauri 2 desktop shell, static showcase site, 1.0.0 release | 1.0.0 |

Delivered so far is recorded in `CHANGELOG.md`. Longer-term candidates (each needs its own design):

- Mobile client (monitoring/approvals) — contract-compatible future client.
- Optional 3D office visualization consuming the same layout/event contracts.
- macOS `sandbox-exec` and Windows AppContainer sandbox tiers.
- Optional database encryption.
- Direct OpenAI-compatible adapter for providers not covered by CLI harnesses.
