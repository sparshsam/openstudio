# Development

> **Starting a new session?** Read `CLAUDE.md` and `docs/HANDOFF.md` first — current release state, verification evidence, limitations, debt and prioritized roadmap live there. Binding design: `docs/superpowers/specs/2026-12-28-openstudio-design.md`.

## Requirements

- Node.js **>= 22** (developed on v26.3.0)
- npm (workspaces)
- git
- Linux/WSL: `bubblewrap` (`apt install bubblewrap`) for OS-enforced sandbox runs (T1)
- Optional agent harnesses on PATH for real work: `claude` (Claude Code), `hermes` (Hermes Agent), `codex` (Codex CLI)

## Quick start

```bash
npm install
npm run build                 # typecheck + boundaries + Vite web UI → src/ui/dist
scripts/doctor.sh             # environment probe
OPENSTUDIO_VAULT_PASSPHRASE='choose-a-passphrase' \
  OPENSTUDIO_ENABLE_FIXTURE=1 \
  node bin/openstudio.mjs start --port 4477
```

The CLI prints the local URL and a one-time pairing code. Open the URL, pair, and use the UI — or run `scripts/dev.sh` (builds UI + starts with the fixture adapter).

Without `OPENSTUDIO_VAULT_PASSPHRASE`, the daemon uses the OS keychain when available; otherwise the vault stays locked and you unlock it in Settings (or via `POST /v1/vault/unlock`). In WSL (no Secret Service), set the passphrase env var in your shell for CLI access; UI-only flows can unlock in Settings.

## Commands

| Command | Purpose |
|---|---|
| `npm run typecheck` | `tsc --noEmit` over all workspaces + tests |
| `npm run lint` | ESLint + boundary check |
| `npm run boundaries` | Package layer-rule check |
| `npm test` | Vitest unit/contract/integration suite |
| `npm run test:coverage` | Coverage report (core engine/contracts) |
| `npm run build` | `scripts/build.sh`: typecheck + boundaries + `vite build` |
| `npm run build:ui` | Build web UI only |
| `scripts/dev.sh` | Build UI + start daemon with fixture adapter |
| `scripts/doctor.sh` | Node/git/sandbox/keychain/agent CLI diagnostics |
| `node bin/openstudio.mjs …` | CLI (see below) |

## Environment variables

All optional; documented in `.env.example`. Key ones:

| Variable | Effect |
|---|---|
| `OPENSTUDIO_DATA_DIR` | Engine data directory (default: OS app-data path) |
| `OPENSTUDIO_PORT` | Fixed loopback port (default 0 = ephemeral) |
| `OPENSTUDIO_HOST` | Loopback bind host (default `127.0.0.1`; non-loopback needs `OPENSTUDIO_ALLOW_REMOTE=1`) |
| `OPENSTUDIO_VAULT_PASSPHRASE` | Unlock/create the vault (headless/CLI flows) |
| `OPENSTUDIO_DEVICE_TOKEN` | Bearer token for CLI/automation (otherwise read from vault) |
| `OPENSTUDIO_ENABLE_FIXTURE` + `OPENSTUDIO_FIXTURE_BEHAVIOR` | Enable deterministic test adapter (dev/test only) and choose behavior (`complete`, `commit`, `dirty`, `usage`, `need_approval`, `fail`, `hang`, `sleep:<ms>`) |
| `OPENSTUDIO_BWRAP` | Explicit bwrap path |
| `OPENSTUDIO_STOP_GRACE_MS` | Per-stage grace for kill escalation (default 5000) |
| `OPENSTUDIO_DEV_ORIGIN` | Extra allowed Origin for local Vite dev |

## CLI

```
openstudio start [--port N] [--host addr] [--data-dir path] [--fixture]
openstudio status | doctor | pair | halt [--reason "..."] | resume
openstudio unlock [--passphrase p]
openstudio workspaces | agents | tasks | runs | approvals | adapters
openstudio stop <runId>
openstudio export | import <directory>
openstudio version | help
```

CLI token resolution: `OPENSTUDIO_DEVICE_TOKEN`, else the vault's `device_token` secret (requires vault unlocked via keychain or `OPENSTUDIO_VAULT_PASSPHRASE`).

## Working on the UI

`src/ui` is a Vite/React app. `npm run build:ui` writes `src/ui/dist`, which the daemon serves at `/`. For hot-reload development, run `npm run dev -w @openstudio/ui` (proxies `/v1` to `127.0.0.1:4319` — start the daemon with `--port 4319`) and set `OPENSTUDIO_DEV_ORIGIN=http://localhost:5173`. The production CSP allows only self-hosted scripts; no inline script is used (theme bootstrap is `/theme.js`).

Design tokens and primitives live in `src/ui-kit` (`tokens.css`, `index.tsx`). Follow the Kovina Design Playbook: dark-first, one accent (`#B45309`), pill buttons, hierarchy through type and space, no card-grid dashboards, ≥44px targets, keyboard focus visible.

## Adding an adapter

See `docs/Adapters.md`. In short: implement `AgentAdapter` in `src/adapters/<id>`, register it in `src/daemon/src/main.ts` and in the test harness, add unit tests asserting argv never contains permission-bypass flags and that stream parsing normalizes events, and document harness paths (`harnessPaths()`), support files (`supportFiles()`), bridge env/args, and resume behavior.

## Adding an API route or event

1. Add/extend the schema in `src/contracts/src/schemas.ts` (and `EVENT_TYPES` in `events.ts`).
2. Implement the engine method and emit events inside `commit()` (state + event atomic).
3. Add the route in `src/transport/src/server.ts`; update `src/contracts/openapi/openstudio-v1.yaml`.
4. Add contract/integration tests; update the UI API client and `docs/Contracts.md`.
5. Run `npm run boundaries` — engine must not import infrastructure.

## Gotchas

- `npm` 11 requires approving install scripts for native packages (`node-pty`, `esbuild`); this is recorded in `package.json` → `allowScripts`. If a fresh install skips them, run `npm rebuild node-pty esbuild`.
- The test harness runs the daemon in-process; never use synchronous child-process waits (`execFileSync`) against it in tests (deadlock) — use async `execFile`/`fetch`.
- A fresh clone needs `npm run build` (or `npm run build:ui`) before `npm test`, because `tests/integration/ui.test.ts` serves `src/ui/dist`. CI runs build before test.
- `bwrap` is required for T1 tests; the sandbox tests skip with a message when unavailable (CI installs bubblewrap on Ubuntu).
- When stopping the daemon gracefully, active runs are cancelled and process trees killed; after a hard crash, the next startup reconciles orphans and marks runs interrupted.
- Never enable the fixture adapter in production: it is a test harness, not a simulated product feature; all real agent paths use real harness CLIs.
