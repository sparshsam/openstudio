# Project Standards

This project follows the Kovina ecosystem standards at:
https://github.com/sparshsam/kovina/tree/main/standards

Required reading before every session:
- KOVINA_MANIFESTO.md
- BRAND_GUIDELINES.md
- DESIGN_PLAYBOOK.md
- PRODUCT_ARCHITECTURE_PLAYBOOK.md

---

# OpenStudio — Agent Notes

> Local-first, privacy-first operating environment for managing an AI-native software studio.
> **Design:** `docs/superpowers/specs/2026-12-28-openstudio-design.md`
> **Plan:** `docs/superpowers/plans/2026-12-28-openstudio-implementation.md`
> **Standards compliance:** Kovina v1.2.0 (see `docs/Architecture.md` §Standards Mapping)

## Repository shape

- `src/contracts` — versioned TypeBox/JSON-Schema + OpenAPI (`v1`). No deps on other packages.
- `src/engine` — orchestration core, domain, ports, scheduler, policies, budgets, approvals, recovery, halt. Imports only `contracts`.
- `src/persistence` — SQLite (`node:sqlite`) repository + migrations.
- `src/vault` — OS keychain / passphrase vault, AES-256-GCM.
- `src/process-host` — node-pty + pipe processes, bwrap sandbox, process-tree kill, resource sampling.
- `src/git-workspace` — git worktree management (argv only, never shell).
- `src/adapters/*` — adapter SDK + `claude-code`, `hermes`, `codex`, `fixture` (dev only).
- `src/bridge` — per-run scoped agent bridge (MCP stdio server + CLI).
- `src/integrations/*` — GitHub, Vercel clients (opt-in, approval-gated).
- `src/transport` — loopback HTTP/WS server, auth, origin allowlist, static UI serving.
- `src/daemon` — composition root, locks, runtime file, heartbeat.
- `src/cli` — `openstudio` CLI.
- `src/ui-kit`, `src/ui` — Kovina design tokens/primitives + React/Vite web client.
- `src/desktop`, `src/visualization3d`, `src/clients` — scaffolding only; not built.
- `tests/` — unit, contract, integration (root level per standard).

Run `npm run boundaries` after changing imports — the layer rule is enforced.

## Commands

```bash
npm run typecheck       # tsc noEmit
npm run lint            # eslint + boundary check
npm test                # vitest suite
npm run build           # typecheck + boundaries + vite UI build
npm run build:ui        # build src/ui/dist only
node bin/openstudio.mjs --help
scripts/doctor.sh       # environment probe (node, bwrap, keychain, agent CLIs)
```

## Non-negotiable rules

- Daemon binds loopback only. The hosted website never talks to the daemon.
- No telemetry/analytics of any kind.
- Never spawn with a shell; use argv arrays. Never pass adapter permission-bypass flags.
- Sandbox T1 (`bwrap`) is default on Linux/WSL; T0 requires recorded `allowUnsandboxed` opt-in.
- All state changes go through engine commands and write state + event atomically.
- No auto-restart of interrupted runs; recovery is a human action.
- Unknown adapter output is surfaced as `raw_output`, never discarded.
- Credentials are write-only through the API; secrets never logged/exported.

## Current state

See `CHANGELOG.md` and `docs/HISTORY.md`. Implementation progresses task-by-task per the plan; the ledger lives in `.superpowers/` (git-ignored).
