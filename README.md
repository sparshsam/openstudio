<p align="center">
  <img src="assets/branding/openstudio-icon.svg" width="80" height="80" alt="OpenStudio">
</p>

<h1 align="center">OpenStudio</h1>
<p align="center"><strong>Your studio. Your agents. Your terms.</strong></p>
<p align="center">Kovina's open-source, privacy-first, local-first operating environment for running an AI-native software studio.</p>

<p align="center">
  <a href="docs/Development.md">Get Started</a> ·
  <a href="docs/Architecture.md">Architecture</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="ROADMAP.md">Roadmap</a>
</p>

<br>

<p align="center">
  <img src="assets/hero/hero-dark.png" width="900" alt="OpenStudio studio floor — dark mode" style="border-radius: 12px;">
</p>

<br>

---

## What it is

OpenStudio is a local orchestration daemon and a virtual office for directing multiple AI agents — Claude Code, Hermes, Codex and future harnesses — across Kovina projects.

- **Virtual office floor** — every agent has a workstation showing real status, live activity, current task and cost. Nothing is simulated.
- **Real processes, real isolation** — agents run as real subprocesses/PTYs in isolated git worktrees, sandboxed with bubblewrap user namespaces on Linux/WSL by default. The vault, data directory, SSH keys and other repositories are not visible inside a run.
- **Model-agnostic** — harness adapters are separate from model provider profiles (Anthropic, OpenRouter, DeepSeek, OpenAI-compatible, local endpoints). Swapping harness or provider never touches the engine.
- **Human oversight** — ordered permission policies, approval gates that fail closed (with TTL expiry and auto-deny on stop/halt/shutdown), the Call sheet, budget guardrails, and a global Stop that tracks and kills every descendant process tree. Agents never get permission-bypass flags.
- **Task DAG with stacked branches** — dependent tasks branch from their dependency's completed branch; uncommitted work is caught as `needs_commit` and only committed by an approved snapshot commit.
- **Shared context** — accepted project knowledge and dependency handoffs are assembled into an immutable context bundle for each run.
- **Local-first and private** — loopback-only daemon with pairing + HttpOnly session cookies, CSRF protection and Origin/Host allowlists; encrypted vault (OS keychain or passphrase); no telemetry, accounts, cloud service or subscription.
- **Crash-safe** — SQLite WAL + atomic state/event writes; after a crash, orphans are terminated, runs are marked interrupted with truthful recovery options, and nothing auto-restarts or spends money without you.
- **Ledger** — harness-reported and estimated costs, editable local pricing table, budgets with soft thresholds and hard stops, and usage history.
- **Exportable** — export all user-meaningful data as portable JSON (schema-validated on import with an explicit merge/replace policy) at any time.

## Quick start

Requirements: Node.js >= 22, git. On Linux/WSL install bubblewrap for the sandbox: `sudo apt-get install -y bubblewrap`.

```bash
npm install
npm run build                                              # typecheck + boundaries + web UI
scripts/doctor.sh                                          # environment check
OPENSTUDIO_VAULT_PASSPHRASE='choose-a-passphrase' \
  node bin/openstudio.mjs start --port 4477
```

Open the printed URL, enter the one-time pairing code from the terminal, then:

1. Register a workspace (a local git repository — try a scratch repo first).
2. Create an agent (role template, harness adapter, model, workspaces).
3. Create a task, assign the agent, press **Dispatch**. Watch the workstation's live process stream.
4. Approvals appear in the Call sheet; **Stop** in the header halts everything.

For a no-cost demo with the deterministic fixture adapter (real processes, sandbox, git, bridge and ledger — no model calls): `scripts/dev.sh` or `node bin/openstudio.mjs start --fixture`.

## Gallery

Real captures from the running application (`assets/screenshots/`):

| Studio floor (dark) | Workstation — live run |
|---|---|
| ![Floor](assets/screenshots/dark/floor.png) | ![Workstation](assets/screenshots/dark/workstation.png) |
| **Projects — tasks, runs, knowledge** | **Ledger — costs and budgets** |
| ![Projects](assets/screenshots/dark/projects.png) | ![Ledger](assets/screenshots/dark/ledger.png) |
| **Settings — vault, providers, policies, adapters** | **Studio floor (light)** |
| ![Settings](assets/screenshots/dark/settings.png) | ![Floor light](assets/screenshots/light/floor.png) |

## Under the hood

```
Clients (web UI now; Tauri desktop, mobile, 3D — scaffolding only)
        │  HTTP/JSON + WebSocket  · versioned contracts (/v1)
Transport (loopback server, pairing/session auth, Origin allowlist, CSRF, CSP)
        │
Engine (domain, scheduler, policies, approvals, budgets, context, recovery, halt)
        │  ports
SQLite · node-pty/bwrap process host · vault · git worktrees · adapters + bridge · integrations
```

Layers are enforced by `scripts/check-boundaries.mjs`. Contracts (`src/contracts`) are runtime-independent JSON Schema/OpenAPI so components can migrate (for example to Rust) later without touching clients.

- Architecture details: [`docs/Architecture.md`](docs/Architecture.md)
- Contracts & API: [`docs/Contracts.md`](docs/Contracts.md)
- Adapters & the agent bridge: [`docs/Adapters.md`](docs/Adapters.md)
- Security model & limitations: [`docs/Security.md`](docs/Security.md)
- Operations, recovery & maintenance: [`docs/Operations.md`](docs/Operations.md)
- Platforms: [`docs/Platforms.md`](docs/Platforms.md) · Testing: [`docs/Testing.md`](docs/Testing.md)

## What's implemented in v0.1.0 — and what isn't

Implemented and tested: local engine + SQLite persistence + migrations, loopback transport with pairing/CSRF/origin controls, CLI, vault, bubblewrap sandbox (T1) with explicit opt-in for unsandboxed T0, process host (PTY + pipes, tree kill, sampling), git worktrees with stacked branches and approval-gated snapshot commits, Claude Code / Hermes / Codex adapters + deterministic fixture adapter, scoped agent bridge (MCP + CLI), approvals/policies/budgets/ledger, knowledge/context bundles, GitHub + Vercel integration clients (approval-gated), recovery and halt, React/Vite UI (Floor, Workstation with xterm.js, Projects, Call sheet, Ledger, Settings, Pairing), real screenshots, static showcase site (`web/`), docs and CI.

Also delivered: editable pricing table (Ledger), approval TTL expiry and auto-deny on stop/halt/recovery/shutdown, session listing/revocation in Settings, PID-reuse-safe orphan cleanup, database integrity check at startup, validated environment variables (including `OPENSTUDIO_HALT_ON_START`), and import schema validation with explicit conflict policy.

Prepared but not implemented (by design, see design §7):
- **Tauri 2 desktop shell** — scaffolding + architecture notes only (`src/desktop`); the web UI is the desktop-oriented client today.
- **Mobile client and 3D office** — documentation/scaffolding only (`src/clients`, `src/visualization3d`).
- **Hosted website** — static showcase in `web/` is prepared but **not deployed**; it never connects to the local daemon.
- **Real model calls in automated tests** — harness probes (`--version`) and argv/parsing tests run; live runs with real credentials are a manual operator step because they spend money. No external publishing/pushing/deploying is performed automatically.

Honest limitations are listed in [`docs/Security.md`](docs/Security.md) (T0 platforms, bounded budget overshoot, plaintext DB under OS full-disk encryption, WSL keychain fallback, resource enforcement limited to wall-clock time and concurrency caps, etc.). The CI workflow targets Ubuntu, macOS and Windows, but validation in this session was performed on Linux/WSL only — macOS and Windows runners have not yet been observed green. No automated browser E2E suite is included; the UI was validated by TypeScript/build/serving tests and a live browser session recorded in `docs/HISTORY.md`.

## Design & standards

OpenStudio follows the **Kovina Standards v1.2.0** — Manifesto, Brand Guidelines, Design Playbook, Product Architecture Playbook, Project Structure, Security & Privacy, Data Storage, Performance, Accessibility, Navigation, Testing, Release and Documentation standards. The mapping is in [`docs/Architecture.md`](docs/Architecture.md).

- Design document: [`docs/superpowers/specs/2026-12-28-openstudio-design.md`](docs/superpowers/specs/2026-12-28-openstudio-design.md)
- Implementation plan: [`docs/superpowers/plans/2026-12-28-openstudio-implementation.md`](docs/superpowers/plans/2026-12-28-openstudio-implementation.md)

Design language: dark-mode-first true black, one accent (`#B45309` studio brass), Inter + Geist Mono, pill controls, typography-and-space hierarchy instead of cards and borders, calm motion, keyboard accessibility, responsive desktop-first translation.

## Built with

<p>
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js" alt="Node.js">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript" alt="TypeScript">
  <img src="https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite" alt="SQLite">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react" alt="React">
  <img src="https://img.shields.io/badge/Vite-7-646CFF?logo=vite" alt="Vite">
  <img src="https://img.shields.io/badge/bubblewrap-sandbox-000000" alt="bubblewrap">
</p>

## Version journey

| Version | Date | Highlights |
|---|---|---|
| v0.1.0 | Dec 2026 | First functional release: local orchestration daemon, sandboxed runs, Claude Code/Hermes/Codex adapters + bridge, approvals/budgets/ledger, React studio UI, CLI, docs, CI. |

[Full changelog →](CHANGELOG.md)

## Security

See [`SECURITY.md`](SECURITY.md) and [`docs/Security.md`](docs/Security.md). Report vulnerabilities privately.

## License

<p>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-AGPL_v3-blue" alt="AGPL v3">
  </a>
</p>

Kovina is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation.

---

<p align="center">
  <strong>Forged tools for everyday life.</strong><br>
  Built by <a href="https://github.com/sparshsam">Sparsh Sam</a> in Toronto, Canada.
</p>
