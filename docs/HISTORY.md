# History

## 2026-12-28 — v0.1.0: first functional release

- OpenStudio design approved (Kovina Standards v1.2.0; TypeScript-first, loopback orchestration daemon + web UI).
- Operator decision: OS-enforced sandbox (bubblewrap/namespaces) on Linux/WSL from Phase 2; unsupported platforms disclose limitations and require explicit opt-in for unsandboxed execution.
- Implemented end-to-end:
  - contracts (v1 schemas/events/OpenAPI), engine domain + orchestration service, SQLite persistence and migrations, encrypted vault, process host (PTY/pipe/tree-kill/sampling), bubblewrap T1 sandbox, git worktrees, Claude Code/Hermes/Codex adapters + deterministic fixture adapter, scoped agent bridge (MCP + CLI), GitHub/Vercel clients, loopback transport with pairing/session/CSRF/origin controls, daemon lifecycle/recovery, CLI, and the React studio UI.
  - Documentation set, CI matrix + CodeQL, scripts, real screenshots and icon master, static showcase scaffold (`web/`).
- Verified in this session:
  - Typecheck, lint (0 errors), build (UI main 285.91 kB / gzip 84.92 kB, lazy xterm chunk), boundaries.
  - Automated suite: 21 test files, 92 tests; unit/contract/integration/UI serving tests all passing (see CHANGELOG for the list), including real bwrap negative sandbox test and hung-process halt.
  - Live browser validation against a real daemon (`--fixture`, vault unlocked by passphrase): pairing flow, workspace registration, agent creation for four agents, task creation, dispatch, sandboxed fixture run committing to isolated branch `openstudio/commit-a-studio-badge-fi-…` with `fixture-change.txt`, cost $0.2500 recorded, default budgets created, Floor/Workstation/Projects/Ledger/Settings views rendered, zero console errors after CSP fix (inline theme script moved to `/theme.js`; invalid IPv6 wildcard removed from `connect-src`).
  - Real harness probes: `claude 2.1.358`, `hermes v1.1.2`, `codex 0.141.0` detected by Settings/Adapters.
- Not done / deferred (explicitly): real model-call runs with credentials (operator step), hosted website deployment, Tauri 2 desktop build, mobile/3D clients, Windows/macOS real hardware validation.

## 2026-12-28 — Foundation (earlier the same day)

- Repository created with Kovina-compliant structure, contracts-first monorepo layout, CI workflows, docs and scripts.
