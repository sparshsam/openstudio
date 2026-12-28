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

---

## What it is

OpenStudio is a local orchestration daemon and a virtual office for directing multiple AI agents — Claude Code, Hermes, Codex and future harnesses — across Kovina projects.

- **Virtual office floor** — every agent has a workstation showing real status, live activity, current task and cost. Nothing is simulated.
- **Real processes** — agents run as real subprocesses/PTYs in isolated git worktrees, sandboxed with bubblewrap on Linux/WSL by default.
- **Model-agnostic** — adapters are separate from model provider profiles. Swap Claude Code, Hermes, Codex, OpenRouter, DeepSeek or local models without touching the engine.
- **Human oversight** — approval gates, permission policies, spending limits, and a reliable global stop that kills every process tree. Fail-closed.
- **Local-first and private** — everything lives on your machine; loopback-only daemon; no telemetry, no accounts, no cloud service, no subscription.
- **Crash-safe** — SQLite WAL + event log; after a crash runs are marked interrupted, orphans are terminated, and nothing auto-restarts or spends money without you.
- **Exportable** — export all user data as portable JSON at any time.

## Quick start

Requirements: Node.js >= 22, git. On Linux/WSL, install `bubblewrap` for the sandbox (`apt install bubblewrap`).

```bash
npm install
npm run build                 # typecheck + boundaries + web UI
node bin/openstudio.mjs start # starts the local daemon on 127.0.0.1
```

On first start the CLI prints the local URL and a one-time pairing code (or run `openstudio pair` while the daemon is running). Open the URL in your browser, pair, then:

1. Add a workspace (a local git repository — try a scratch repo first).
2. Create an agent (role template, adapter, model/provider, permissions, budget).
3. Create a task, assign the agent, dispatch. Watch the workstation's live terminal.
4. Approvals appear in the Call sheet; **Stop** in the header halts everything.

Use `scripts/dev.sh` to run with the deterministic fixture adapter enabled for a no-cost demo. `scripts/doctor.sh` checks Node, sandbox, keychain and agent CLIs.

## Design & standards

OpenStudio follows the **Kovina Standards v1.2.0** — Manifesto, Brand Guidelines, Design Playbook, Product Architecture Playbook, Project Structure, Security & Privacy, Data Storage, Performance, Accessibility, Navigation, Testing, Release and Documentation standards. See `docs/Architecture.md` for the mapping.

- Design document: [`docs/superpowers/specs/2026-12-28-openstudio-design.md`](docs/superpowers/specs/2026-12-28-openstudio-design.md)
- Implementation plan: [`docs/superpowers/plans/2026-12-28-openstudio-implementation.md`](docs/superpowers/plans/2026-12-28-openstudio-implementation.md)

Design language: dark-mode-first true black, one accent (`#B45309` studio brass), Inter + Geist Mono, pill controls, typography-and-space hierarchy instead of cards and borders, calm motion, full keyboard accessibility.

## Architecture at a glance

```
Clients (web UI now; Tauri desktop, mobile, 3D later — scaffolding only)
        │  HTTP/JSON + WebSocket  · versioned contracts (/v1)
Transport (loopback server, pairing/session auth, Origin allowlist, CSRF)
        │
Engine (domain, scheduler, policies, approvals, budgets, context, recovery, halt)
        │  ports
SQLite · node-pty/bwrap process host · vault · git worktrees · adapters · integrations
```

The orchestration engine knows nothing about the visualization layer, and the contracts (`src/contracts`) are runtime-independent JSON Schema/OpenAPI so components can migrate (for example to Rust) later.

## What's deliberately not included yet

- Native Tauri 2 desktop shell — scaffolding and architecture notes only (`src/desktop`); the web UI is the desktop-oriented client.
- Mobile app and 3D office — documented future clients (`src/clients`, `src/visualization3d`).
- Hosted showcase website — static site scaffold in `web/`, never connected to the local daemon.
- Real model calls in automated tests — tests use the fixture adapter and opt-in real harness probes (`--version` only); real-agent runs are manual and your responsibility for cost.

## Security

See `SECURITY.md` and `docs/Security.md`. Report vulnerabilities privately.

## License

AGPL-3.0. OpenStudio is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation.

<p align="center"><strong>Forged tools for everyday life.</strong><br>Built by <a href="https://github.com/sparshsam">Sparsh Sam</a> in Toronto, Canada.</p>
