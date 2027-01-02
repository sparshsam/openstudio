<p align="center">
  <img src="assets/branding/openstudio-icon.svg" width="80" height="80" alt="OpenStudio">
</p>

<h1 align="center">OpenStudio</h1>
<p align="center"><strong>Your studio. Your agents. Your terms.</strong></p>
<p align="center">Kovina's open-source, privacy-first, local-first operating environment for running an AI-native software studio.</p>

<p align="center">
  <a href="docs/Development.md">Get Started</a> ·
  <a href="docs/Architecture.md">Architecture</a> ·
  <a href="docs/HANDOFF.md">Current State</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="https://openstudio-web.vercel.app">Showcase</a>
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
- **Model-agnostic** — harness adapters are separate from model provider profiles (Anthropic, OpenRouter, DeepSeek, OpenAI-compatible, local endpoints). Swapping harness or provider never touches the engine. DeepSeek Harness (`dsh headless`) is the primary autonomous adapter; see [`docs/Providers.md`](docs/Providers.md).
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

## Current state (closeout 2027-01-02)

- **Releases:** `v0.1.2` (Experimental) is tagged (`v0.1.0` at `0c909d0` and `v0.1.1` preserved). `main` additionally contains the merged **DeepSeek Harness adapter** (PR #15, `603c7cd`) and repository license standardization to **GPL-3.0-only** with `NOTICE`/`TRADEMARKS.md` (PR #16, `7e7d299`). Next version tag is pending.
- **Providers (founder correction 2027-01-01):** **DeepSeek API** is the sole primary autonomous provider via the official DeepSeek Harness (`dsh headless`, pinned; adapter `deepseek-harness`, workspace-write + approval-policy never, no bypass flags). **ChatGPT Plus** is founder-directed complementary tooling only; no Claude/Anthropic/OpenAI API is assumed or authorized. See [`docs/Providers.md`](docs/Providers.md) and ADR 0006.
- **Zero-spend / autonomy:** no live model calls have been made. Autonomous DeepSeek execution is governed by the private Kovina Operations repo (`sparshsam/kovina-operations`): **AP-0002 pending**, task T-0008 blocked, all USD/token budgets `0`; founder setup in that repo's `governance/providers.md`.
- **Verified:** local typecheck, lint, boundaries (23 packages), build, **126/126 tests (26 files)** on Linux/WSL; GitHub Actions CI matrix + CodeQL observed green on Ubuntu/macOS/Windows (PR #15/#16 and v0.1.2 main CI); static showcase live at https://openstudio-web.vercel.app (`studio.kovina.org` DNS pending).
- **Implemented but not fully verified:** live real-model runs (DeepSeek pilot pending AP-0002; legacy Claude Code/Hermes/Codex live validation unavailable/not authorized); real GitHub/Vercel integration API calls; OS keychain real backends; native macOS/Windows local runtimes (CI green, manual checklists pending); browser E2E/axe; coverage report; full OpenAPI conformance.
- **Scaffolded only:** Tauri 2 desktop shell (`src/desktop`), 3D office (`src/visualization3d`), mobile client (`src/clients`).
- **Known debt & limitations:** see [`docs/Security.md`](docs/Security.md) and [`docs/HANDOFF.md`](docs/HANDOFF.md) §8 (resource limits/retention, transaction tightening, `engine.ts` split, UI polish, Dependabot dev-tooling security upgrade tracked in Kovina Operations AP-0004/T-0007).

## Design & standards

OpenStudio follows the **Kovina Standards v1.2.0** — Manifesto, Brand Guidelines, Design Playbook, Product Architecture Playbook, Project Structure, Security & Privacy, Data Storage, Performance, Accessibility, Navigation, Testing, Release and Documentation standards. The mapping is in [`docs/Architecture.md`](docs/Architecture.md).

- Design document: [`docs/superpowers/specs/2026-12-28-openstudio-design.md`](docs/superpowers/specs/2026-12-28-openstudio-design.md)
- Implementation plan (historical): [`docs/superpowers/plans/2026-12-28-openstudio-implementation.md`](docs/superpowers/plans/2026-12-28-openstudio-implementation.md)
- Session handoff, verification evidence, technical debt and next-session roadmap: [`docs/HANDOFF.md`](docs/HANDOFF.md) · [`ROADMAP.md`](ROADMAP.md)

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
| main (unreleased) | Jan 2027 | DeepSeek Harness adapter (`deepseek-harness`, PR #15), license standardized to GPL-3.0-only with NOTICE/TRADEMARKS (PR #16), cross-platform CI fixes. |
| v0.1.2 | Jan 2027 | Cross-platform CI stabilization: macOS PTY spawn-helper perms, Windows DB handle leak, POSIX bwrap destinations, Windows env/`tasklist`/ConPTY fixes. |
| v0.1.1 | Jan 2027 | Public repository publication (history and `v0.1.0` tag preserved), docs path scrub, Dependabot config, static showcase deployed. No behavior changes. |
| v0.1.0 | Dec 2026 | First functional release: local orchestration daemon, sandboxed runs, Claude Code/Hermes/Codex adapters + bridge, approvals/budgets/ledger, React studio UI, CLI, docs, CI. |

[Full changelog →](CHANGELOG.md)

## Security

See [`SECURITY.md`](SECURITY.md) and [`docs/Security.md`](docs/Security.md). Report vulnerabilities privately.

## License

<p>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-GPLv3-blue" alt="GPL-3.0-only">
  </a>
</p>

This project is licensed under the [GNU General Public License v3.0 only](https://www.gnu.org/licenses/gpl-3.0.html) (GPL-3.0-only). See [LICENSE](LICENSE), [NOTICE](NOTICE), and [TRADEMARKS.md](TRADEMARKS.md).

Copyright © 2026–2027 Sparsh Sam.

Kovina, the Kovina wordmark, application icons, and official visual identities are trademarks and brand assets of Sparsh Sam, All Rights Reserved, and are not licensed under GPL-3.0-only. See [TRADEMARKS.md](TRADEMARKS.md).

---

<p align="center">
  <strong>Part of the Kovina Open Collection</strong><br>
  <em>Personal software. Forged to last.</em><br>
  <a href="https://github.com/sparshsam/openreader">OpenReader</a> · <a href="https://github.com/sparshsam/opensnap">OpenSnap</a> · <a href="https://github.com/sparshsam/opencalc">OpenCalc</a> · <a href="https://github.com/sparshsam/OpenConvert">OpenConvert</a> · <a href="https://github.com/sparshsam/opentime">OpenTime</a> · <a href="https://github.com/sparshsam/openresume">OpenResume</a><br>
  <a href="https://github.com/sparshsam/opendoodle">OpenDoodle</a> · <a href="https://github.com/sparshsam/openpalette">OpenPalette</a> · <a href="https://github.com/sparshsam/OpenTone">OpenTone</a> · <a href="https://github.com/sparshsam/openvibes">OpenVibes</a> · <a href="https://github.com/sparshsam/openjournal">OpenJournal</a> · <a href="https://github.com/sparshsam/openledger">OpenLedger</a><br>
  <a href="https://github.com/sparshsam/opensprout">OpenSprout</a> · <a href="https://github.com/sparshsam/opensend">OpenSend</a> · <a href="https://github.com/sparshsam/openmessage">OpenMessage</a> · <a href="https://github.com/sparshsam/openproof">OpenProof</a> · <a href="https://github.com/sparshsam/openscrabble">OpenScrabble</a> · <a href="https://github.com/sparshsam/openstudio">OpenStudio</a><br>
  <a href="https://kovina.org">Website</a> · <a href="https://github.com/sparshsam/kovina">Open Collection</a> · <a href="https://github.com/sparshsam/kovina/tree/main/standards">Standards</a><br>
  <em>Free. Open source. Built to last.</em>
</p>
