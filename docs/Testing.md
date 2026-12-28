# Testing

Tests are part of shipping. The suite lives at the repository root under `tests/` (mirroring packages per the Kovina Project Structure Standard) and runs with Vitest.

```bash
npm test                # all unit, contract and integration tests
npm run test:coverage   # v8 coverage for engine + contracts
npx vitest run tests/integration/engine.test.ts
```

Test timeout is 45 s; integration tests spawn real processes and PTYs.

## Layers

| Layer | Location | What it proves |
|---|---|---|
| Unit | `tests/unit/` | Pure domain logic: policy precedence/matching, DAG cycle detection and readiness, budget windows/scopes/thresholds/breach, run/task/agent state transitions, context bundle trimming + deterministic hash, migrations idempotency/rollback, vault encryption/redaction, adapter argv/parsing (including no bypass flags), sandbox argument builder, integration clients with injected fetch, architecture boundaries. |
| Contract | `tests/contract/` | Entity/event/approval/policy/budget/adapter/error schemas validate valid data and reject invalid data; envelope contract id + seq/ts; OpenAPI document contains core routes. |
| Integration | `tests/integration/` | Real SQLite files, real git repositories/worktrees, real PTY/pipe processes, real `node-pty`, real `bwrap` sandbox, real HTTP/WebSocket transport, real daemon, real CLI child processes, real MCP bridge stdio. Includes daemon config (`daemon.test.ts`) and UI serving (`ui.test.ts`). |
| Serving | `tests/integration/ui.test.ts` | Built UI is served with CSP, hashed assets, SPA fallback, API 404s as problem+json, no path traversal; requires `npm run build:ui` first (CI runs build before test). |
| Manual browser | Recorded in `docs/HISTORY.md` | Live daemon + real browser: pairing, workspace registration, agent creation, task creation, dispatch, sandboxed fixture run committing to an isolated branch, cost ledger, budgets, settings, CSP console clean. |
| Manual platform | `docs/Platforms.md` | Windows native / WSL / macOS checklists for PTY, kill, keychain, paths (to be performed on real hardware). |

## Key integration scenarios

- **Engine (`engine.test.ts`)** — fixture agent in T1 sandbox commits in its worktree and completes; ledger records reported usage; task moves to review; uncommitted → `needs_commit` → approval-gated snapshot commit; approval bridge approve/deny; halt kills the full descendant tree (sandboxed inner bwrap + agent PIDs captured before halt are all dead) and auto-denies approvals; budget breach stops run and blocks dispatch; missing sandbox requires explicit opt-in (workspace and agent opt-ins both record approval+event); parallel tasks in distinct worktrees; stacked dependent branch from completed dependency; DAG validation; startRun dependency enforcement and auto-dispatch; concurrent startRun race with awaited provider credential; spawn failure settles as failed; approval TTL expiry; stop auto-denies pending approvals; local pricing estimate marked `estimated`; locked-vault device token persistence.
- **Recovery (`recovery.test.ts`)** — orphaned process killed, active run marked interrupted with recoverable session state, task blocked, pending approval auto-denied, no auto-restart; re-run creates a new run; resume refused without an adapter session handle; PID reuse with mismatched start time is not killed.
- **Process host (`process-host.test.ts`)** — PTY echo, pipe stdin/stdout, tree kill against a child that ignores SIGINT/SIGTERM (escalation to SIGKILL; Windows uses taskkill), spawn failure emits an exit with an error, T0 opt-in guard, `which`/`sample`, a **real bwrap sandbox test** proving a marker file outside the allowed mounts is unreadable while the worktree is writable, a **real bwrap tree-kill test** killing inner bwrap/agent descendants, and `readOnlyHostPaths` visibility.
- **Transport/auth (`auth.test.ts`)** — public health, 401 unauthenticated, 403 foreign Origin and Host, single-use pairing code → HttpOnly SameSite=Strict cookie, CSRF requirement for cookie mutations, bearer device token, unauthenticated WS rejection, authenticated WS event stream, malformed cookie/path requests return 401/400 without crashing the daemon, session listing and revocation by short id.
- **API (`api.test.ts`)** — full HTTP flow with the daemon (workspace → agent → task → run → completed → diff/terminal/ledger), WS events for halt/resume, adapter probes, write-only vault metadata, providers, integration approval gating (denied so no network), export/import with conflict policy and schema validation, editable pricing table, CLI status/help child process.
- **Bridge (`bridge.test.ts`)** — MCP stdio handshake, tools, fixture approval shape, and Claude Code `--permission-prompt-tool` payload (`tool_name`/`input`) forwarding with `updatedInput` response.
- **Daemon (`daemon.test.ts`)** — environment validation (port/log level/halt flag), `OPENSTUDIO_HALT_ON_START`, corrupt database refusal, engine readiness after recovery.
- **UI serving (`ui.test.ts`)** — index + assets + favicon + CSP + SPA fallback + problem+json API 404 + traversal rejection.

## Fixtures

- `tests/fixtures/engine-harness.ts` — in-process engine + real store/vault/process-host/git + a tiny HTTP server exposing `/v1/bridge/*` so fixture agents call the real bridge; collects events; temp dirs cleaned up.
- `tests/fixtures/echo-agent.mjs` — deterministic PTY/pipe echo process.
- `tests/fixtures/ignore-term.mjs` — process tree that ignores SIGINT/SIGTERM (kill escalation tests).
- `src/adapters/fixture/` — development/test adapter enabled only with `OPENSTUDIO_ENABLE_FIXTURE=1`; behaviors: `complete`, `commit`, `dirty`, `usage`, `need_approval`, `fail`, `hang`, `sleep:<ms>`. It makes **no model calls**; it exercises the same process, sandbox, bridge, git and ledger paths real harnesses use.

## Coverage

Current suite: **119 tests across 24 files** all passing locally on Linux/WSL (with real `bwrap` T1 sandbox). `npm run test:coverage` targets v8 coverage over `src/engine` and `src/contracts`; the engine/domain suites aim for ≥80% on state machines, scheduler/DAG, policy and budget logic. CI test failures block merge; flaky tests are bugs.

## CI

`.github/workflows/ci.yml` is configured for Ubuntu, macOS and Windows with Node 22: install (Ubuntu installs `bubblewrap`), `npm run typecheck`, `npm run lint` (ESLint + boundary check), `npm run build` (typecheck + boundaries + Vite UI), `npm test`. CodeQL runs separately (`.github/workflows/codeql.yml`). **Note:** only Linux/WSL has been exercised in this session; the macOS and Windows runners have not been observed green yet. Sandbox-specific tests skip when `bwrap` is unavailable, and fixture tests opt into unsandboxed execution on T0 hosts.

## What CI does not run

- Real model calls through Claude Code/Hermes/Codex (would spend real money and needs provider credentials). Adapter probes (`--version`) run; argv construction, parsing and bridge behavior are unit/integration tested. Live harness validation is an operator checklist item.
- Automated browser E2E (Playwright). The UI is verified by the serving test, TypeScript, build, and live browser manual validation; the live browser session also exercised CSP and console cleanliness.
- Windows-native sandbox (not implemented → T0 opt-in path tested via a host stub) and macOS hardware.

## Test isolation rules

- Never call synchronous child-process APIs (`execFileSync`) against the in-process daemon from tests — it deadlocks the event loop; use async `execFile`/`fetch`/WebSocket.
- Every integration test owns a temp directory and a fresh store; temp dirs are removed in `finally`.
- Set `OPENSTUDIO_STOP_GRACE_MS=120` in tests that exercise stop/halt escalation so suites stay fast; production default is 5000 ms per stage.
- Do not use real repositories or the operator's real data dir in tests.
