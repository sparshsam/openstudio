# OpenStudio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. The operator has authorized autonomous end-to-end execution with no further phase confirmations.

**Goal:** Build OpenStudio — a local-first, privacy-first, TypeScript operating environment where one operator manages multiple AI agents (Claude Code, Hermes, Codex) across Kovina projects through a secure local orchestration daemon, a virtual office web UI, and a Kovina-standards-compliant repository.

**Architecture:** npm-workspaces monorepo under `src/`. A loopback-only Node daemon (`daemon` + `transport` + `cli`) composes a hexagonal `engine` (domain, services, scheduler, policies, approvals, budgets, recovery, halt) over ports implemented by `persistence` (SQLite via `node:sqlite`), `process-host` (node-pty + bwrap sandbox), `vault` (OS keychain/passphrase + AES-256-GCM), `git-workspace`, `adapters`, and `integrations`. `contracts` holds versioned TypeBox/JSON-Schema types and OpenAPI. `ui` is a React/Vite client that talks only to `/v1` REST + WebSocket. `desktop`, `visualization3d`, `clients` are documentation/scaffolding only.

**Tech Stack:** Node 26 (>=22 engines), TypeScript strict ESM via `tsx`, npm workspaces, `node:sqlite`, `ws`, `node-pty`, `@sinclair/typebox`, `node:crypto`, React 19 + Vite + `@xterm/xterm`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-28-openstudio-design.md`

## Global Constraints

- License AGPL-3.0; repo name `openstudio`; display name `OpenStudio`; accent `#B45309`; dark-first true black.
- No telemetry, no analytics, no cloud component; daemon binds loopback only (`127.0.0.1`/`::1`).
- Kovina standards v1.2.0: required root files (`README.md`, `LICENSE`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `CLAUDE.md`, `PRIVACY.md`, `ROADMAP.md`, `.env.example`, `.gitignore`), `assets/`, `docs/`, `scripts/` (with `build.sh`, `test.sh`, `lint.sh`, each `--help`), `tests/`, `.github/`.
- Layer rule: `contracts` depends on nothing; `engine` imports only `contracts` + own ports; infrastructure never imports each other; `ui` imports only `contracts` shape via its own API client.
- Never use adapter permission-bypass flags (`--dangerously-skip-permissions`, Hermes `-z`/`--yolo` for gated work).
- Sandbox T1 (`bwrap`) default on Linux/WSL; `allowUnsandboxed` opt-in required for T0; every run records its enforcement tier.
- No remote git push, no external deployment, no spending on real model calls (CLI `--version` probes only).
- Tests: Vitest, ≥80% coverage target on engine domain/scheduler/policy/budget; CI matrix ubuntu/macos/windows.
- Commits locally after each task; no push.

## Review Focus

- An agent process that ignores SIGTERM or forks children: halt/stop must kill the whole tree within the escalation budget and record `halted`.
- Daemon killed (SIGKILL) mid-run: restart must terminate orphan processes, mark runs `interrupted`, never auto-restart, and expose recovery actions.
- Request from a foreign `Origin` or without session/token: must get 403/401 without side effects; cookie mutations without CSRF header rejected.
- Sandbox escape attempt: inside a T1 run, reading a marker file in the data dir, `~/.ssh` or another repo must fail; writing the worktree and committing must succeed.
- Budget breach arriving in a usage event after a turn: engine must stop the run, block further dispatch for the scope, record `budget_stopped`, and require human raise/override.
- Uncommitted agent changes at exit: run ends `needs_commit`, dependents stay blocked, no silent commit; explicit approval-gated snapshot commit works.

---

### Task 1: Repository foundation (Phase 0)

**Files:**
- Create: root files (`package.json`, `tsconfig.base.json`, `.gitignore`, `.nvmrc`, `.env.example`, `.prettierrc`, `eslint.config.mjs`, `LICENSE`, `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `PRIVACY.md`, `ROADMAP.md`, `CLAUDE.md`, `AGENTS.md`), `scripts/{build,test,lint,dev,doctor}.sh`, `scripts/check-boundaries.mjs`, `scripts/generate-icons.js`, `vitest.config.ts`, `assets/` tree, `docs/*.md` skeleton, `.github/workflows/{ci,codeql}.yml`, `.github/ISSUE_TEMPLATE/*`, `.github/PULL_REQUEST_TEMPLATE.md`, scaffold READMEs (`src/desktop`, `src/visualization3d`, `src/clients`), `src/contracts/package.json` etc. workspace manifests.
- Test: `tests/unit/boundaries.test.ts` (check-boundaries reports zero violations), smoke test importing each workspace package.

**Interfaces:**
- Produces: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` scripts at root; workspace names `@openstudio/*`.

Steps: init git; write root files; workspace `package.json` stubs with `src/index.ts`; `npm install`; write scripts; test; commit.

### Task 2: Contracts (`src/contracts`)

**Files:**
- Create: `src/contracts/src/{version,schemas,events,errors,index}.ts`, `src/contracts/openapi/openstudio-v1.yaml`, `tests/contract/schemas.test.ts`.
- Test: `tests/contract/schemas.test.ts`.

**Interfaces:**
- Produces: `CONTRACT_VERSION`, TypeBox schemas + `Static` types for all entities (`Workspace`, `Agent`, `Workstation`, `Session`, `Task`, `Run`, `Approval`, `Policy`, `Budget`, `LedgerEntry`, `KnowledgeEntry`, `ContextBundle`, `ProviderProfile`, `Integration`, `EventEnvelope`, `AdapterEvent`, `ProcessSpec` wire shape); `EVENT_TYPES` constants; `validate(schema, value)`; `ProblemError` shape.

Steps: write failing schema tests (valid/invalid entity, envelope); implement TypeBox schemas; export; run tests; commit.

### Task 3: Engine domain, policy, DAG, budgets, context (`src/engine`)

**Files:**
- Create: `src/engine/package.json`, `src/engine/src/{ports,policy,dag,budget,context,templates,state,errors,index}.ts`; tests `tests/unit/{policy,dag,budget,state,context}.test.ts`.

**Interfaces:**
- Produces: `PolicyEngine.classify(rules, action): 'allow'|'ask'|'deny'`; `validateDag(tasks): Result`; `isTaskReady(task, tasks)`; `BudgetManager` pure evaluation (`evaluate(usage, budgets) -> {breach, threshold}`); `buildContextBundle(input)`; `ROLE_TEMPLATES`; state transition validators; port interfaces (`Store`, `ProcessHost`, `VaultPort`, `GitPort`, `AdapterPort`, `IntegrationPort`, `EventSink`).

Steps: failing tests for policy precedence (deny > ask > allow, default ask), cycle detection, budget window math + breach, state machine legality; implement; commit.

### Task 4: Persistence (`src/persistence`)

**Files:**
- Create: `src/persistence/package.json`, `src/persistence/src/{db,migrations,store,index}.ts`; tests `tests/unit/migrations.test.ts`, `tests/integration/store.test.ts`.

**Interfaces:**
- Consumes: `Store` port from engine.
- Produces: `openDatabase(path)`; `runMigrations(db)` (idempotent, up/down); `SqliteStore` implementing `Store` (CRUD per entity, `appendEvent`, `listEvents(sinceSeq, topics?)`, `transaction(fn)`, `exportData()`, settings KV).

Steps: failing migration test (apply twice idempotent); CRUD + event seq test; implement; commit.

### Task 5: Vault (`src/vault`)

**Files:**
- Create: `src/vault/package.json`, `src/vault/src/{vault,keychain,crypto,index}.ts`; tests `tests/unit/vault.test.ts`.

**Interfaces:**
- Produces: `createVault({dataDir, keychain?, passphrase?})` with `isLocked()`, `unlock(passphrase)`, `setSecret(ref, value)`, `getSecret(ref)`, `listMeta()`, `deleteSecret(ref)`, `redactText(text)`; `detectKeychain()` (secret-tool / security / null); AES-256-GCM, scrypt fallback.

Steps: failing tests (round-trip, wrong passphrase fails, metadata last4, redaction, encrypted file does not contain plaintext); implement; commit.

### Task 6: Process host + sandbox + PTY (`src/process-host`)

**Files:**
- Create: `src/process-host/package.json`, `src/process-host/src/{host,sandbox,pty,pipe,kill,sample,index}.ts`, `tests/fixtures/{echo-agent,ignore-term,spawner}.mjs`; tests `tests/unit/sandbox-args.test.ts`, `tests/integration/process-host.test.ts`.

**Interfaces:**
- Produces: `createProcessHost({bwrapPath?})` implementing `ProcessHost`: `capabilities(): {pty, sandboxTier, sandboxReason}`, `spawn(spec): ManagedProcess`, `killTree(pid, signal, {graceMs})`, `sample(pid)`, `which(cmd)`. Sandbox specs: `{tier:'linux-namespaces', worktreePath, gitDir, harnessPaths[], allowNetwork}`; T0 requires `spec.allowUnsandboxed === true`.

Steps: failing sandbox argv test; real node-pty echo/pipe test; kill-tree test against `ignore-term.mjs`; real bwrap negative/positive test (marker outside unreadable, worktree writable); implement; commit.

### Task 7: Git workspace (`src/git-workspace`)

**Files:**
- Create: `src/git-workspace/package.json`, `src/git-workspace/src/{worktree,index}.ts`; tests `tests/integration/git-workspace.test.ts`.

**Interfaces:**
- Produces: `createGitPort()`: `isRepo(path)`, `info(repoPath)`, `createWorktree({repoPath, worktreePath, branch, baseRef})`, `status(worktreePath, baseRef)`, `snapshotCommit(worktreePath, message)`, `removeWorktree(repoPath, worktreePath, {force})`, `prune(repoPath)`, `resolveGitDir(repoPath)`.

Steps: failing test creating temp repo + worktree + uncommitted status + snapshot commit; implement; commit.

### Task 8: Adapters + agent bridge (`src/adapters`, `src/bridge`)

**Files:**
- Create: `src/adapters/sdk/src/{types,index}.ts`, `src/adapters/claude-code/src/index.ts`, `src/adapters/hermes/src/index.ts`, `src/adapters/codex/src/index.ts`, `src/adapters/fixture/src/index.ts`; `src/bridge/src/{mcp-server,agent-cli,index}.ts`; tests `tests/unit/adapters.test.ts`.

**Interfaces:**
- Produces: `AgentAdapter` interface per spec §5.6; `createClaudeCodeAdapter()`, `createHermesAdapter()`, `createCodexAdapter()`, `createFixtureAdapter({ script })`; adapter registry. Bridge MCP server (JSON-RPC over stdio) with tools `task_complete`, `request_input`, `propose_task`, `propose_knowledge`, `report_progress`, `approve`; agent CLI wrapper. `parseOutput` normalizes claude stream-json (`system/init`, `assistant`, `result` usage/cost, `session_id`), codex `--json` lines, hermes/fixture raw terminal.

Steps: failing tests asserting no bypass flags in argv, stream-json normalization (usage, session handle, assistant), probe shape; implement; commit.

### Task 9: Integrations (`src/integrations`)

**Files:**
- Create: `src/integrations/github/src/index.ts`, `src/integrations/vercel/src/index.ts`; tests `tests/unit/integrations.test.ts` (mocked fetch).

**Interfaces:**
- Produces: `createGitHubClient({token, fetchImpl})` (`listPrs`, `createPr`, `comment`, `push` via git port), `createVercelClient({token, teamId?, fetchImpl})` (`listProjects`, `listDeployments`, `triggerDeploy`, `rollback`); every mutating call tagged `requiresApproval: true`.

Steps: failing tests with injected fetch verifying auth header/endpoint and no-call when unauthorized; implement; commit.

### Task 10: Engine orchestration service (`src/engine` services)

**Files:**
- Create: `src/engine/src/{engine,recovery,halt,approvals,ledger,knowledge,integrations-service,export}.ts`; tests `tests/integration/engine.test.ts`, `tests/integration/recovery.test.ts`.

**Interfaces:**
- Consumes: all ports above.
- Produces: `createEngine({store, processHost, vault, git, adapters, integrations, clock, bus})` with methods for workspaces, agents, tasks, runs (start/stop/complete/resume), sessions, terminal write/resize/subscribe, approvals decide, budgets/policies/ledger/knowledge/providers/vault metadata, integrations/actions, control halt/resume, events list/subscribe, export/import, layout, adapters probe, recovery on startup.

Steps: failing integration tests with fixture adapter: add workspace → create agent → task → dispatch → process runs under bwrap → terminal output → task_complete bridge/simulated event → completed + ledger; halt kills ignore-term child; crash recovery marks interrupted + orphan cleanup + no auto-restart; budget breach stops run; approvals gate snapshot commit; commit.

### Task 11: Transport, daemon, CLI (`src/transport`, `src/daemon`, `src/cli`)

**Files:**
- Create: `src/transport/src/{server,auth,router,ws,static,index}.ts`, `src/daemon/src/{main,runtime,index}.ts`, `src/cli/src/{main,commands}.ts`, root `bin` entries; tests `tests/integration/auth.test.ts`, `tests/integration/api.test.ts`.

**Interfaces:**
- Produces: HTTP `/v1/*` per spec table, WS `/v1/events`, WS `/v1/terminals/:sessionId`, static UI serving from `src/ui/dist`; pairing code flow, HttpOnly session cookie, bearer device token, Origin/CSRF checks; daemon single-instance lock + `runtime.json` + heartbeat + startup order (migrations, recovery, listen); CLI `openstudio start|status|doctor|pair|halt|resume|workspaces|agents|tasks|runs|stop|export|import`.

Steps: failing auth tests (no auth 401, bad origin 403, CSRF missing 403, pairing works); API flow test; implement; commit.

### Task 12: Web UI (`src/ui-kit`, `src/ui`)

**Files:**
- Create: `src/ui-kit/src/{tokens.css,primitives.tsx,index.ts}`, `src/ui/{index.html,vite.config.ts,src/{main.tsx,api.ts,ws.ts,App.tsx,styles.css,components/*,views/{Pairing,Floor,Workstation,Projects,Approvals,Ledger,Settings,Onboarding}.tsx}}`; `tests/e2e/` script using curl/HTTP; build via `vite build`.

**Interfaces:**
- Consumes: `/v1` REST + WS only.
- Produces: built static bundle `src/ui/dist` served by daemon; views per spec §6.2 with real API data, dark-first brass design, accessible keyboard/labels, truthful disconnected state, halt control, terminal via xterm.

Steps: write UI; `npm run build -w @openstudio/ui`; smoke test static serving + API integration; optionally browser check via chrome-devtools; commit.

### Task 13: Docs, site, scaffolding, release prep, final validation

**Files:**
- Create/complete: all `docs/*.md`, `web/` static showcase (`index.html`, `styles.css`, `privacy.html`, `terms.html`), `docs/Deployment.md`, `CHANGELOG.md` entries, `README.md` showroom, `.github/workflows/ci.yml`, local release checklist; final verification script.
- Tests: full `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, real daemon run + sandbox tests + UI served; commit and tag `v0.1.0`? (Experimental release tag local).

Steps: complete docs; run full validation; fix failures; commit; final report.

---

## Self-Review

- **Spec coverage:** all 25 decisions map to Tasks 1–13; website/Vercel actions stay local-config/tested-mock only (no external deploy) per standing rule; Tauri/mobile/3D remain scaffolding in Task 1/13.
- **Review Focus tests:** kill-tree/orphan/halt (Task 6/10), crash recovery (Task 10), origin/CSRF/auth negatives (Task 11), sandbox negative/positive markers (Task 6), budget breach stop (Task 10), needs_commit + snapshot commit (Task 7/10).
- **Types:** contracts are single source; ports in `src/engine/src/ports.ts` consumed by Tasks 4–11; adapter events typed in contracts.
