# History

## 2026-12-29 — Session closeout / handoff

- Repo state recorded: `main` at `0c909d0` (tag `v0.1.0` preserved), local-only with no remote; working tree clean after handoff commit; no OpenStudio daemon/test/bwrap processes left running; no push/deploy/publish/paid agent runs performed.
- Documentation brought in line with the actual implementation and honest verification status: rewrote `CLAUDE.md` and `AGENTS.md`, added `docs/HANDOFF.md` (fresh-agent orientation, implemented/verified/unverified/deferred/scaffolded classification, verification evidence, preserved architectural decisions, security boundaries & approval requirements, operating procedures, known limitations & technical debt, prioritized next-session roadmap P0–P5), rewrote `ROADMAP.md`, updated `README.md` status section, `docs/Architecture.md` (recovery/quick_check/start-time/performance figures), `docs/Security.md` (limitations/tests), `docs/Development.md`/`docs/Deployment.md` pointers, and `CHANGELOG.md` `[Unreleased]` handoff notes.
- Preserved all existing decisions (design + ADR 0001–0005 + review decisions), approval requirements and the five-star product management philosophy. No development phase started during closeout.

## 2026-12-28 — v0.1.0: first functional release

- OpenStudio design approved (Kovina Standards v1.2.0; TypeScript-first, loopback orchestration daemon + web UI).
- Operator decision: OS-enforced sandbox (bubblewrap/namespaces) on Linux/WSL from Phase 2; unsupported platforms disclose limitations and require explicit opt-in for unsandboxed execution.
- Implemented end-to-end:
  - contracts (v1 schemas/events/OpenAPI), engine domain + orchestration service, SQLite persistence and migrations, encrypted vault, process host (PTY/pipe/tree-kill/sampling), bubblewrap T1 sandbox, git worktrees, Claude Code/Hermes/Codex adapters + deterministic fixture adapter, scoped agent bridge (MCP + CLI), GitHub/Vercel clients, loopback transport with pairing/session/CSRF/origin controls, daemon lifecycle/recovery, CLI, and the React studio UI.
  - Documentation set, CI matrix + CodeQL, scripts, real screenshots and icon master, static showcase scaffold (`web/`).
- Verified in this session:
  - Typecheck, lint (0 errors), build (UI main ~286 kB / gzip ~85 kB, lazy xterm chunk), boundaries.
  - Fresh whole-branch code review found 3 Critical and 18 Important issues; all 3 Critical and 17 of 18 Important items were fixed in one TDD pass (see CHANGELOG → Fixed); the remaining Important item is full handler-vs-OpenAPI conformance testing + observed macOS/Windows CI runs (OpenAPI was expanded and contract assertions added; platform runs remain unobserved). Minor findings were recorded in the execution ledger for later. Critical fixes: sandboxed descendant tree kill (verified no leaked bwrap/agent processes after full suite — 0 leaked), blank-scope budget enforcement, malformed-cookie upgrade crash. Test suite grew from 92 to 119 tests across 24 files, all passing on Linux/WSL; lint/typecheck/build clean.
  - Live browser validation against a real daemon (`--fixture`, vault unlocked by passphrase): pairing flow, workspace registration, agent creation for four agents, task creation, dispatch, sandboxed fixture run committing to isolated branch `openstudio/commit-a-studio-badge-fi-…` with `fixture-change.txt`, cost $0.2500 recorded, default budgets created, Floor/Workstation/Projects/Ledger/Settings views rendered, zero console errors after CSP fix (inline theme script moved to `/theme.js`; invalid IPv6 wildcard removed from `connect-src`).
  - Real harness probes: `claude 2.1.358`, `hermes v1.1.2`, `codex 0.141.0` detected by Settings/Adapters.
- Not done / deferred (explicitly): real model-call runs with credentials (operator step), hosted website deployment, Tauri 2 desktop build, mobile/3D clients, Windows/macOS real hardware validation.

## 2026-12-28 — Foundation (earlier the same day)

- Repository created with Kovina-compliant structure, contracts-first monorepo layout, CI workflows, docs and scripts.
