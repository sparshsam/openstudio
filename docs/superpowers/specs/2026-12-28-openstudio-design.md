# OpenStudio — Design Document

| | |
|---|---|
| **Status** | Proposed — awaiting approval |
| **Date** | 2026-12-28 |
| **Project** | OpenStudio (Kovina Open family) |
| **Repo** | `sparshsam/openstudio` (to be created) |
| **Standards** | Kovina Standards v1.2.0 |
| **Lifecycle stage** | Prototype → Experimental (version `0.x`) through delivery |

---

## 1. Intent and Why

OpenStudio is Kovina's **open-source, privacy-first, local-first operating environment for running an AI-native software studio**. It gives one operator — Sparsh — a single place to oversee, communicate with, coordinate and manage multiple AI agents working across Kovina projects.

It is inspired by xQc's virtual AI development office: agents have workstations, presence and visible activity. The difference that defines OpenStudio is that **every pixel reflects real engine state**. Nothing is simulated, no status is decorative, and no number is invented.

OpenStudio is **long-lived operational infrastructure for Kovina**, not an experimental dashboard. It will be used to run real projects with real money and real code behind it, so reliability, recoverability, security, auditability and human oversight are first-order requirements — not polish.

### Success looks like

- One operator can run several agents in parallel across several Kovina projects, in isolated git worktrees, with live visibility into every terminal and action.
- Claude Code and Hermes agents are first-class, and swapping in another harness or model provider is a config/adapter change — not an engine rewrite.
- A crashed daemon, killed laptop or restarting OS never silently loses work or spends money: sessions recover to a truthful state and ask the human what to do next.
- No agent can spend beyond its budget, run outside its permissions, touch credentials it wasn't given, or keep working after the operator hits the stop control.
- The operator's data (tasks, knowledge, history, costs) lives locally, is exportable in documented formats, and never leaves the machine except for the networks the operator explicitly enabled.
- The codebase is calm, boring and readable; a competent developer can understand every layer and replace any one of them.

---

## 2. Goals, Non-Goals, Anti-Goals

### 2.1 Goals (v1.0)

| # | Goal |
|---|---|
| G1 | Local orchestration daemon owns all state, schedules work, spawns real agent processes in isolated workspaces, and exposes a versioned local API. |
| G2 | Interactive virtual office with real agent workstations and truthful live state. |
| G3 | Agent creation, specialization templates, delegation, messaging and lifecycle management. |
| G4 | Model-agnostic adapter layer: Claude Code and Hermes first; Codex, DeepSeek, OpenRouter, local models and future harnesses without engine changes. |
| G5 | Project workspaces with git worktree isolation and parallel execution. |
| G6 | Live terminals (real PTYs), activity logs, progress tracking and agent communication. |
| G7 | Task dependencies (DAG), persistent sessions, shared project knowledge and context handoffs. |
| G8 | Token consumption, cost tracking, editable price table and configurable spending limits with hard enforcement. |
| G9 | Human approval gates, permission policies, process isolation, OS-level sandboxing where available, and reliable per-agent/per-run/global emergency stops. |
| G10 | GitHub and Vercel integrations, opt-in, credential-gated, action-gated. |
| G11 | Strict layer separation and versioned, runtime-independent contracts so any component (e.g. the process host or scheduler) can migrate to Rust later. |
| G12 | Full Kovina repository, documentation, design, testing, security and release standards compliance. |

### 2.2 Non-Goals (explicitly out of scope for v1.0)

- Not a hosted or multi-tenant cloud service. No user accounts, no cloud sync backend, no server-side component.
- Not a model provider and not a replacement for agent CLIs (Claude Code, Hermes, Codex remain the agent runtimes).
- Not a code editor or IDE; terminals are real but editing happens in the user's tools.
- Not a CI/CD platform or replacement for GitHub Actions.
- Not autonomous unattended operation: the human stays in the loop by design.
- No native desktop build, mobile app or 3D office in the first delivery (scaffolding and contracts only — see §7).
- No hosted website in the early phases; when built it is a static showcase only.
- No telemetry of any kind, not even opt-in, in v1.0.
- No agent-to-agent direct terminal access or unsupervised agent self-replication.

### 2.3 Anti-Goals (failure even if it technically works)

| Anti-goal | Why it is failure |
|---|---|
| Simulated or decorative functionality (fake progress, mock terminals, dummy cost numbers) | Destroys trust; the product's core promise is truthful state. |
| Hosted website or any cloud component reaching local terminals, credentials or the daemon | Violates the privacy and security model outright. |
| Provider or harness lock-in; hidden network calls | Violates Manifesto (avoid lock-in, privacy-respecting). |
| Agent able to bypass approval gates, budgets, permissions or the emergency stop | Defeats human oversight — the reason the product exists. |
| Crash, shutdown or reboot losing sessions, tasks or history without truthful recovery | This is infrastructure; data loss makes it unusable. |
| Data trapped in a proprietary store with no export | Violates Data Storage Standard and user ownership. |
| Operator needing to read source code to know what agents are doing | Visibility is the product. |
| Unbounded dependency tree, native build fragility, or undocumented behavior | Violates maintainability and longevity. |

---

## 3. Constraints

### 3.1 From the operator (fixed requirements)

- **TypeScript-first architecture (Option A):** Node orchestration service + React web UI; native wrapper later.
- **Strict separation** between orchestration engine, agent adapters, persistence, transport and visualization layers.
- **Versioned, runtime-independent contracts** so individual engine components can migrate to Rust later if justified.
- **Real subprocesses and PTYs** with Windows, WSL, Linux and macOS compatibility considered from day one.
- **Claude Code and Hermes first**, without coupling the architecture to any provider or harness.
- **Persistent sessions, crash recovery, process isolation, resource limits, secure credential management and reliable emergency stops.**
- **Local orchestration service independent of Vercel.** The hosted website must never expose local terminals or credentials publicly.
- **Prepare Tauri 2 desktop scaffolding and future mobile and 3D visualization capabilities without prematurely implementing them.**
- **Five-star hospitality management standards** across architecture, UX, security, performance, documentation, QA and maintenance.
- Preserve human oversight throughout; build incrementally; validate every milestone before moving on.

### 3.2 From Kovina Standards v1.2.0 (owning documents)

| Area | Owning standard | Key obligations for OpenStudio |
|---|---|---|
| Philosophy, principles, license, AI accountability | Manifesto | AGPLv3 or MIT; local-first; no telemetry; docs are part of the product; tests are part of shipping. |
| Brand, naming, voice | Brand Guidelines | `OpenStudio` (PascalCase, "Open" prefix); calm editorial voice; wordmark-only Kovina parent; repo `openstudio`. |
| Design system | Design Playbook | Machine metaphor; hierarchy over borders; dark-first true black; one accent hex; pill buttons; no card-grid dashboard; agent checklist. |
| Spatial architecture | Product Architecture Playbook | Fixed spacing scale (16/32/56/120/180/240px); fixed containers; 12/8/4 grid; one decision per screen; museum test. |
| Repository layout | Project Structure Standard | Required root files, `assets/`, `docs/`, `scripts/`, `tests/`, `.github/`, `src/`, CLAUDE.md standards block, branch naming. |
| Docs & releases | Documentation, Release Process | Showroom README; keep-a-changelog; SemVer; release checklist; tags; `0.x` while Experimental. |
| Testing | Testing Standard | Unit/component/integration/build tests; ≥80% core coverage; CI blocks merge; flaky tests are bugs. |
| Security & privacy | Security & Privacy Standard | No telemetry by default, no ads, no dark patterns, safe defaults, secrets in OS credential store, no tokens in localStorage/plaintext, encryption at rest via platform keystore + standard crypto, data minimization, threat model. |
| Data | Data Storage Standard | Local-first; documented open formats; export/import in standard directory format; schema versioning + idempotent migrations; cache ≠ user data. |
| Performance | Performance Standard | Startup budgets, interaction latency, bundle limits, low dependency count, lazy loading, profiling evidence. |
| Accessibility | Accessibility Standard | Keyboard, screen reader, contrast, focus, reduced motion, ≥44px targets (desktop UI too), testing checklist. |
| Navigation | Navigation Standard | Three-tier navigation; predictable back behavior; state survives interruptions. |
| Website (later) | Website Standard | Archetype B (Showcase/Companion); `studio.kovina.org`; static, no tracking. |
| App icon (later) | App Icon Standard | Canonical 1024×1024 master; generated sizes by script. |
| Localization | Localization Standard | String externalization where practical; English first; no hard-coded user-facing strings in components. |

### 3.3 Platform baseline (observed 2026-12-28 on the operator machine)

- Node.js **v26.3.0** (LTS line), npm 11, git 2.43.
- Claude Code **2.1.358** — supports `--print`, `--input-format stream-json`, `--output-format stream-json`, `--resume`, `--session-id`, `--permission-mode`, `--permission-prompt-tool`, `--append-system-prompt`, `--model`, `--settings`.
- Hermes Agent **v0.22.2** — CLI/TUI, `-z/--oneshot` (auto-bypasses approvals — see §5.6), `--usage-file PATH` JSON usage report, `--provider`, `-m/--model`, `--resume`, `acp` server, `hooks`, `serve`, `pause`/`resume`.
- Codex CLI **0.141.0** — `codex exec --json`, `exec resume`, sandbox modes (future adapter).
- Environment: WSL2 Linux primary, Windows native secondary; macOS supported by design.
- **Primary runtime topology for 0.x (design call):** the daemon runs **inside WSL2/Linux** (the operator's working environment), with the Windows browser reaching it through WSL2 localhost forwarding. Data dir, worktrees and PTYs live in the Linux filesystem (fast, native Linux PTY, no `/mnt/c` caveats). Linux Secret Service is used for the keychain when present; in WSL2 it is often absent, so the passphrase vault unlock is the expected path there (clearly warned, not hidden). **Windows-native daemon** is built for and CI-tested from Phase 1, but real-agent validation and the desktop shell's default daemon location (inside WSL) arrive in Phase 6; **macOS** is design-supported and validated only when hardware is available — never claimed otherwise. This is recorded in `docs/Platforms.md`.

---

## 4. Approaches Considered

### 4.1 Runtime / stack (decided: Option A)

| Option | Description | Trade-off | Verdict |
|---|---|---|---|
| **A. TypeScript-first (chosen)** | Node/TS local daemon + React/Vite web UI; agent CLIs spawned as real subprocesses; Tauri wrapper later. | Fast iteration, one language across engine/adapters/UI, every agent CLI is a subprocess anyway. Costs: Node memory footprint; desktop build must host/bundle Node. | **Chosen by operator.** |
| B. Rust core + Tauri 2 now | Matches OpenTime/OpenForge desktop pattern; compact binaries. | Much slower to cover the feature surface; every adapter written in Rust. | Rejected — delivery speed and adapter breadth matter more now. |
| C. Python orchestrator + React | Fastest AI-provider integration. | Second runtime, diverges from Kovina stack, packaging pain. | Rejected. |

**Migration hedge:** strict hexagonal layering + versioned contracts + JSON Schema/OpenAPI mean the process host, scheduler or whole engine can be reimplemented in Rust later behind the same ports and API.

### 4.2 Sub-approaches (design calls made here, open to correction)

| Decision | Chosen | Rejected alternatives |
|---|---|---|
| Engine ↔ client transport | Local HTTP/JSON REST (`/v1`) + WebSocket (`/v1/events`, terminal channels) on loopback with token auth | stdio JSON-RPC (unusable from browser); MCP-only (no browser UI); gRPC (heavier) |
| Persistence | SQLite (WAL) as engine store + documented JSON export/import | JSON files (no transactions/concurrency); external DB (lock-in, ops burden) |
| Daemon binding | `127.0.0.1` (+ `::1`) only, ephemeral port recorded in data dir, never `0.0.0.0` | Fixed public port (collision, exposure risk) |
| Auth | First-run pairing code → HttpOnly `SameSite=Strict` session cookie for web; device token in OS keychain for CLI/Tauri | No auth on localhost (any local process/website could drive agents); localStorage token (prohibited by Security Standard) |
| Secrets | OS keychain holds master key; secrets AES-256-GCM encrypted in vault; injected only into scoped child env | `.env` files (Standard prohibits); plaintext DB; per-agent copies |
| PTY | `node-pty` (ConPTY on Windows, native PTY on POSIX) behind a `ProcessHost` port | Shelling out without PTY (breaks interactive CLIs); custom native PTY per OS now |
| Package layout | npm workspaces rooted at `src/` (matches Kovina's root `src/` + `tests/` structure) | Separate repos per package (coordination overhead) |
| UI | React 19 + Vite + TypeScript + Tailwind v4 + `xterm.js` + own `ui-kit`, no component library | Next.js (server runtime inappropriate for local desktop client); component kit (generic dashboard look) |
| Website | Deferred static showcase (Archetype B) on Cloudflare Pages at `studio.kovina.org` | Hosting the app on Vercel (contradicts local-first + requirement) |

---

## 5. System Architecture

### 5.1 Layers and dependency rule

```
┌───────────────────────────────────────────────────────────────────────┐
│  Clients (visualization layer)                                        │
│  ┌────────────────────┐  ┌───────────────┐  ┌──────────────────────┐  │
│  │ apps/web (now)     │  │ desktop/Tauri │  │ mobile · 3D (later)  │  │
│  └─────────┬──────────┘  └───────┬───────┘  └──────────┬───────────┘  │
└────────────┼─────────────────────┼─────────────────────┼──────────────┘
             │   HTTP/JSON + WebSocket  ·  contracts/v1 │
┌────────────▼─────────────────────▼─────────────────────▼──────────────┐
│  Transport layer — loopback HTTP + WS server, auth, origin allowlist  │
├───────────────────────────────────────────────────────────────────────┤
│  Engine (orchestration core — no I/O, no transport, no UI)            │
│  Domain  ←  Application services (commands/queries/use cases)         │
│  Scheduler · Policy · Approvals · Ledger · Context · Recovery · Halt  │
│  Ports (interfaces): Repository · ProcessHost · PtyHost · Vault ·     │
│  GitService · AdapterHost · EventBus · Clock · IntegrationClient      │
├───────────────────────────────────────────────────────────────────────┤
│  Infrastructure adapters (replaceable implementations)                │
│  SQLite repo+migrations │ node-pty process host │ git CLI worktrees   │
│  keychain vault │ adapters: claude-code · hermes (…codex, openai-compat) │
│  integrations: github · vercel                                        │
└───────────────────────────────────────────────────────────────────────┘
```

**Dependency rule (enforced in CI via dependency-cruiser/ESLint boundaries):**

- `contracts` depends on nothing.
- `engine` imports only `contracts` and its own ports — never `persistence`, `transport`, `adapters`, `process-host`, `vault`, `ui`.
- Infrastructure packages implement engine ports; they never import each other directly.
- `transport` depends on `contracts` + engine application services (never infrastructure internals).
- `ui` depends only on `contracts` (via a typed API client) — never on engine code.
- Wiring happens in one composition root (`src/cli` / `src/daemon` bootstrap).

**Migration seams to Rust:** `engine` ports, the SQLite schema, the adapter wire contract, and the REST/WS contracts are all runtime-neutral. A future Rust `ProcessHost` sidecar or Rust engine implements the same ports/contracts without touching clients.

### 5.2 Contracts and versioning (`src/contracts`)

The contract package is the runtime-independent source of truth:

| Artifact | Format | Notes |
|---|---|---|
| REST API | OpenAPI 3.1 (`openapi/openstudio-v1.yaml`) | `/v1` prefix in path; additive changes only inside v1. |
| Event catalog | JSON Schema 2020-12 per event type + envelope | Envelope: `{ "contract": "openstudio.event/1", "seq": number, "ts": ISO-8601, "type": "run.started", "data": {...} }`. |
| Domain DTOs | JSON Schema 2020-12 | Types generated to TS; validator at runtime; usable by Rust/Python/mobile. |
| Adapter stream protocol | JSON Schema + documented mapping | Normalized adapter events independent of CLI output formats. |
| Error model | RFC 9457 problem+json | Error codes stable and documented. |

- **Versioning policy:** SemVer for the contracts package; breaking change → `/v2` (or new event major) with parallel running period; additive optional fields allowed in v1; every event has `seq` (monotonic per stream) enabling resume from `Last-Event-Seq`.
- **Contract tests:** generated schema examples validated in CI; every REST handler tested against the OpenAPI spec; no handler may emit an event not in the catalog.
- **Runtime independence:** JSON Schema files are committed artifacts; TypeScript types are generated, never hand-edited.

### 5.3 Engine — domain model

#### Entities

| Entity | Key fields | Notes |
|---|---|---|
| **Workspace** (project) | `id`, `name`, `repoPath`, `repoUrl?`, `defaultBranch`, `runtimeTarget` (`native`/`wsl:<distro>`), `createdAt` | A registered Kovina project repo. Repos are never modified by OpenStudio except branches/worktrees. |
| **Agent** | `id`, `name`, `roleTemplate`, `instructions`, `adapterId`, `providerProfileId?`, `model`, `permissionPolicyId`, `budgetPolicyId`, `workspaceIds[]`, `status`, `createdAt`, `archivedAt?` | Persistent identity; an agent can work on many tasks over time. |
| **Workstation** (layout) | `id`, `agentId`, `label`, `position{x,y}`, `zone?` | Presentation metadata stored by engine so web/mobile/3D share the floor layout. Positions are data, not engine logic. |
| **Session** | `id`, `agentId`, `workspaceId`, `adapterId`, `adapterSessionHandle?`, `status`, `cwd`, `startedAt`, `endedAt?`, `lastHeartbeatAt`, `recoveryState` | A live or historical conversation/runtime with an agent. |
| **Task** | `id`, `workspaceId`, `title`, `description`, `acceptanceCriteria`, `status`, `assigneeAgentId?`, `priority`, `dependsOn[]`, `budgetLimitUsd?`, `createdAt`, `completedAt?` | Work item; dependencies form a DAG (cycle detection on create/update). |
| **Run** (attempt) | `id`, `taskId`, `agentId`, `sessionId`, `worktreePath`, `branch`, `status`, `startedAt`, `endedAt?`, `exitCode?`, `costUsd`, `tokens{in,out,cache?}`, `error?`, `recoveryOutcome?` | One execution attempt of a task in an isolated worktree. |
| **Approval** | `id`, `runId?`, `agentId?`, `actionType`, `request` (command/path/network/spend/action), `risk`, `summary`, `status` (`pending`/`approved`/`denied`/`expired`/`auto_denied`), `decidedBy?`, `decidedAt?`, `expiresAt?` | Human decision record; immutable audit trail. |
| **Policy** | `id`, `name`, `scope`, `rules[]` (allow/ask/deny matchers), `version` | Permission policy assigned to agents. |
| **Budget** | `id`, `scope` (`global`/`agent`/`workspace`/`task`/`run`), `window` (`run`/`day`/`month`/`total`), `limitUsd`, `actionOnBreach` (`pause`/`halt`) | Enforced by engine; editable in UI. |
| **LedgerEntry** | `id`, `runId?`, `agentId`, `providerProfileId?`, `model?`, `inputTokens`, `outputTokens`, `costUsd`, `source` (`adapter_reported`/`estimated`), `ts` | Append-only. |
| **KnowledgeEntry** | `id`, `workspaceId`, `title`, `bodyMarkdown`, `tags[]`, `sourceRunId?`, `createdBy` (`human`/`agent`), `createdAt`, `updatedAt` | Shared project knowledge. |
| **ContextBundle** | `id`, `runId`, `taskId`, `knowledgeSnapshot[]`, `handoffSummaries[]`, `tokenEstimate`, `hash` | Immutable snapshot of context given to an agent for a run (reproducibility). |
| **ProviderProfile** | `id`, `name`, `kind` (`anthropic`/`openai-compatible`/`openrouter`/`deepseek`/`local`/`custom`), `baseUrl?`, `credentialRef?`, `defaultModel?` | Model access config; secrets referenced, never inline. |
| **Integration** | `id`, `kind` (`github`/`vercel`), `status`, `credentialRef?`, `config` | Disabled until configured. |
| **Event** | `seq`, `type`, `ts`, `payload`, `sessionId?`, `runId?`, `taskId?` | Append-only log powering UI and audit/export. |
| **ProcessRecord** | `pid`, `startedAt`, `platform`, `pgid?`, `runId`, `sessionId`, `ownerPid` (daemon) | Used to find and kill orphans after crash. |

#### State machines

```
Agent:   draft → idle ⇄ working ⇄ waiting_approval
                 ↕ paused        ↘ error → idle
                 → archived (terminal, history kept)

Run:     queued → preparing_worktree → starting → running
                                 ↓            ├→ waiting_approval → running
                                 ↓            ├→ completed
                                 ↓            ├→ needs_commit (uncommitted work at exit)
                                 ↓            ├→ failed
                                 ↓            ├→ interrupted (crash)
                                 ↓            └→ cancelled / halted / budget_stopped

Task:    backlog → ready (deps satisfied) → assigned → in_progress
                → review → done
                ↘ blocked / failed / cancelled

Session: connecting → live → detached/interrupted → closed
```

Rule: **every state transition is a command** validated by the engine and written atomically with its event(s).

#### Application services (engine)

`WorkspaceService`, `AgentService`, `SessionService`, `TaskService`, `Scheduler`, `RunService`, `PolicyService`, `ApprovalService`, `LedgerService`, `ContextService`, `IntegrationService`, `RecoveryService`, `ControlService` (halt/resume), `EventLog`.

#### Event catalog (initial, illustrative)

`agent.created|updated|archived`, `session.started|resumed|interrupted|closed`, `run.queued|started|output|status|completed|failed|cancelled|interrupted`, `terminal.data` (stream-only; persisted with caps), `approval.requested|decided|expired`, `task.created|updated|completed`, `ledger.entry`, `budget.threshold|crossed`, `integration.status`, `engine.halted|resumed`, `recovery.completed`.

### 5.4 Persistence and crash recovery

**Storage location (OS conventions, 0700 on POSIX):**

| OS | Data dir |
|---|---|
| Linux / WSL | `~/.local/share/openstudio/` (respect `XDG_DATA_HOME`) |
| macOS | `~/Library/Application Support/OpenStudio/` |
| Windows | `%LOCALAPPDATA%\OpenStudio\` |

Contents: `openstudio.db` (SQLite, WAL, `synchronous=NORMAL`), `runtime.json` (port, pid, boot id — 0600), `logs/`, `worktrees/<workspace>/<run>/`, `vault/` (encrypted secrets + metadata). Never in the project repo; repo only receives branches under `openstudio/*`.

**SQLite setup:**
- One writer connection (engine event loop) + read-only connections for queries; WAL mode; foreign keys on.
- Schema migrations: integer `schema_version`, forward (`up`) and, where practical, `down` migrations committed in `src/persistence/migrations/`; run at startup before any data access; idempotent; failure blocks startup with an explicit error; no destructive migration deletes user data. Migration performance tested.
- Driver choice (builder call): Node built-in `node:sqlite` if stable/lock-free on the pinned Node LTS, else `better-sqlite3` prebuilt; hidden behind `Repository` port either way.

**Atomicity:** every command runs inside a transaction that writes the state change + its event(s); a crash leaves either both or neither.

**Crash recovery sequence on daemon start:**

1. Acquire single-instance lock (lockfile with pid + boot id; stale lock detection). Refuse to start a second engine.
2. Run migrations.
3. Verify DB integrity (quick check); if corrupt → do not auto-delete; start in read-only recovery mode and tell the user where the DB is.
4. Reconcile processes: for every `ProcessRecord` whose pid + process start time still exists and is not the current daemon, terminate the process tree (orphans from the dead engine).
5. Mark all runs/sessions that were live as `interrupted`; record `recovery.completed`.
6. Re-attach what can be re-attached: sessions with an `adapterSessionHandle` and adapter capability `resume` are listed as **recoverable**; PTYs cannot survive daemon restart — their scrollback up to the last flushed chunk is persisted and shown, then the terminal is marked ended.
7. **Never auto-restart a run** (it may spend money). The UI shows a "Recovery needed" call-out listing each interrupted run with: last activity, cost so far, worktree state (uncommitted changes?), and actions **Resume session** (adapter resume) / **Re-run task** (new worktree or same) / **Mark cancelled**. Resume is a human action.
8. Heartbeats: engine writes a heartbeat every 5 s; UI connection status uses this. If the daemon dies, the web UI shows "engine unreachable" rather than stale data.

**Export / Import (Data Storage Standard §8):** Settings → Export produces `export-openstudio-<date>/` with `data.json` (all user-meaningful entities: workspaces, agents, tasks, knowledge, ledger, approvals, settings — excluding secrets, caches, operational state), `assets/` if any, and `EXPORT.md` documenting the format and schema version. Import validates schema version and migrations; conflict policy: import into empty store or merge by id with explicit user choice. Export runs fully offline and target ≤30 s for typical datasets.

**Retention:** engine event log and terminal scrollback are pruned by age/size policy (default: full text logs 30 days, cost ledger kept indefinitely, approvals kept indefinitely); visible and editable in Settings; never pruned automatically while a run is live.

### 5.5 Process host (subprocesses, PTYs, isolation, limits, stop)

`ProcessHost` port — the only package allowed to spawn OS processes.

```ts
interface ProcessHost {
  spawn(spec: ProcessSpec): ManagedProcess;      // PTY-backed
  sample(pid: number): ProcessSample;            // tree CPU/mem
  killTree(pid: number, signal: 'INT'|'TERM'|'KILL', opts?: {graceMs?: number}): Promise<void>;
  which(cmd: string): Promise<string | null>;    // PATH resolution incl. wsl
  capabilities(): ProcessHostCapabilities;       // sandbox levels, pty, job objects, cgroups
}

interface ProcessSpec {
  argv: string[];                  // never shell-interpolated
  cwd: string;
  env: Record<string, string>;     // allowlisted, not inherited wholesale
  pty: { cols: number; rows: number } | null;
  runtime: RuntimeTarget;          // native | wsl:<distro>
  limits?: { wallClockMs?: number; idleMs?: number; memoryMb?: number; cpuPercent?: number; outputRateBytesPerSec?: number };
  secrets?: Record<string,string>; // resolved from vault; memory only, never logged
}
```

**Platform backends:**

| Platform | Spawn | Kill | Limits / sandbox |
|---|---|---|---|
| Linux (native, WSL2) | `node-pty` (forkpty) | process group `kill(-pgid)` SIGINT→TERM→KILL | cgroups v2 where available (memory/CPU), `rlimit` fallback; optional bubblewrap/namespaces later |
| macOS | `node-pty` | process group | `rlimit` + tree sampling; `sandbox-exec` optional later |
| Windows native | `node-pty` ConPTY | Job Object termination preferred; `taskkill /PID <pid> /T /F` fallback | Job Objects memory/CPU limits; tree sampling |
| WSL2 (from Windows daemon or Linux daemon) | Linux daemon runs inside WSL (preferred), or Windows daemon launches `wsl.exe -d <distro> --cd <path> -- env ... <argv>` | inside-WSL process groups; via wsl kill | same as Linux; document `/mnt/c` vs ext4 performance; prefer worktrees inside WSL filesystem |

**Sandbox tiers (decided 2026-12-28 — operator chose Option 1):**

| Tier | Platform | Enforcement | Status |
|---|---|---|---|
| **T1 `linux-namespaces`** | Linux, WSL2 | OS-enforced via bubblewrap (`bwrap`) user namespaces: mount namespace exposing only runtime system dirs (ro), the run's worktree (rw, `/work` path preserved), the repo's `.git` dir (rw, needed for commits), the harness's own config dir (rw for the selected adapter: `~/.claude`/`~/.hermes`), private writable `$HOME`/tmp, `/proc`; **data dir, vault, `~/.ssh`, `~/.aws`, other repos and other worktrees are not mounted**; `--die-with-parent`, new session/PID namespace; network is shared for model API calls (loopback API remains protected by auth; per-run bridge token is scoped) with optional `--unshare-net` "network: none" policy. | **Phase 2 primary — required by default on Linux/WSL.** |
| **T2 `macos-sandbox-exec` / `windows-appcontainer`** | macOS, Windows native | OS-enforced filesystem/credential boundary; macOS `sandbox-exec` profile limited to worktree + harness dir; Windows AppContainer/Job Object isolation (resource limits available now; FS boundary phase later). Not claimed until implemented and tested. | Later phase; until then these platforms are **T0**. |
| **T0 `none` (unsandboxed)** | Any platform lacking a sandbox backend | Harness-cooperative policy/approval gates + process tree + worktree isolation only. **Never silent:** UI and API show "Unsandboxed — harness-cooperative gates only"; the operator must give **explicit opt-in** (`allowUnsandboxed`) once per workspace/agent before a run can start, recorded as an event + approval; runs are labeled T0 in the floor/terminal. | Fallback only with explicit opt-in. |

- **Default policy:** on Linux/WSL, `sandbox_unavailable` (no `bwrap`/usable user namespaces) blocks run start with a clear fix-it message (`apt install bubblewrap` or enable user namespaces) until the operator explicitly opts into T0 for that workspace. Non-Linux platforms require the same explicit opt-in on first run and display the limitation on the Floor and in the run header.
- The sandbox backend sits behind `ProcessHost` (`capabilities().sandboxTier`, `spawn` wraps argv with the sandbox launcher); the engine records the actual tier on every run for audit. Adapter setup notes which harness config paths are mounted (read from vault-free host paths only).
- `ProcessHost` tests include a real sandbox integration test (marker files outside the allowed mounts are unreadable; worktree writable; git commit works; kill tree works) that runs where the backend is available and is reported as skipped-with-reason where it is not — never faked.

**Cross-platform rules:**
- No shell interpolation anywhere; `argv` arrays only. Shell availability is a property of the adapter/command, not the host.
- Path handling via `path.win32`/`path.posix` per target; runtime target stored per workspace; WSL path translation explicit and tested.
- `which` resolution per platform; adapters probe required binaries and report "not installed / not authenticated" clearly.
- Environment: whitelist base (`PATH`, `HOME`/`USERPROFILE`, `TEMP`, locale, `SHELL`, platform essentials) + per-run extras; everything else (including parent process secrets) stripped.
- Terminal resize (SIGWINCH / ConPTY resize), flow control: PTY output buffered with bounded ring + backpressure; if client too slow, drop/replace with "output truncated" marker rather than growing memory.

**Process isolation and guarantees:**
- Every run is its own process tree; its cwd is its own git worktree; no agent has write access via engine to another run's worktree.
- Kill is always full-tree (process group on POSIX, Job Object / `taskkill /T` on Windows); escalation SIGINT → grace 5 s → SIGTERM → grace 5 s → SIGKILL, with an event logged at each step.
- Process registry persisted before spawn and cleared on confirmed exit; on startup orphans are terminated (see §5.4).
- Filesystem boundary: engine operations never `cat`/execute inside worktrees via shell; git operations use argv arrays.
- Optional stronger sandboxes (Phase 5+): Linux cgroups/namespaces, macOS `sandbox-exec`, Windows AppContainer — implemented behind `ProcessHost`, never required for core function; capability advertised in UI.

**Resource limits enforcement:**
- Wall-clock timeout per run (default configurable, e.g. 2h) → stop with `timed_out`.
- Idle timeout (no PTY output and no API activity for N minutes) → pause/stop per policy.
- Memory/CPU: sample tree every 5 s; soft threshold → event + UI warning; hard threshold → pause run (SIGSTOP-like or terminate per config). Where OS hard limits are available, set them at spawn.
- Concurrency caps: global, per-workspace, per-agent (defaults 2/1/1; parallel runs within a workspace allowed because each gets its own worktree; configurable).
- Output rate and storage caps: per-run log cap (e.g. 50 MB) → truncate oldest with marker; terminal scrollback cap.

### 5.6 Agent adapters and model providers

**Two independent axes:** an **adapter** is the harness that runs an agent (Claude Code, Hermes, Codex…); a **provider profile** is how a model is reached (Anthropic, OpenRouter, DeepSeek, local OpenAI-compatible endpoint…). The engine never names a provider or a CLI.

#### Adapter contract (in-process TS now; out-of-process JSON-RPC later)

```ts
interface AgentAdapter {
  id: string;                         // "claude-code" | "hermes" | …
  contractVersion: 1;
  capabilities: {
    structuredEvents: boolean;        // machine-readable stream
    approvalBridge: 'native' | 'hook' | 'pty-heuristic' | 'none';
    usageReporting: boolean;          // token/cost reported vs estimated
    sessionResume: boolean;
    modelSelection: boolean;
    providerSelection: boolean;
    interactivePty: boolean;
  };
  probe(): Promise<AdapterProbe>;     // { installed, version, authStatus, executablePath, notes }
  buildStart(spec: SessionStartSpec): ProcessSpec;   // argv/env/cwd; never bypass-permission flags
  buildResume?(handle: AdapterSessionHandle, spec: SessionStartSpec): ProcessSpec;
  parseOutput(chunk: StreamChunk): AdapterEvent[];   // normalized events (contracts)
  encodeInput(msg: OperatorMessage): ProcessInput;   // PTY write or stream-json input
  buildApprovalResponse?(decision: ApprovalDecision): AdapterControl; // resolve pending permission tool/hook
  describePermissions?(policy: PermissionPolicy): AdapterPermissionConfig;
}
```

Normalized `AdapterEvent` types: `status`, `assistant_message`, `tool_call`, `tool_result`, `usage`, `approval_request`, `terminal_output`, `session_handle`, `error`, `completed`. Unknown output is never discarded silently — it is surfaced as `raw_output` and visible in the activity log.

**Runtime independence:** adapters are loaded by the engine through `AdapterHost`; the adapter↔engine message shape is a versioned contract, so an adapter can later be a standalone executable speaking JSON-lines over stdio (needed if codex/hermes are wrapped in another language).

#### Execution model: sessions, runs, and process modes

- **Agent** = persistent identity and configuration (lives forever in the engine).
- **Session** = a long-lived conversation/runtime record bound to one agent and workspace. It can span many runs and stores the adapter's resume handle so the harness can `--resume` across processes and restarts.
- **Run** = one task attempt executed by **exactly one OS process tree**, bound to a session and a worktree. A run's process does not outlive the daemon (crash recovery re-attaches via session resume as a human action). Completion of a task ends the run; the session record stays and can be resumed for follow-up work.
- **Two execution modes** (per session, chosen by adapter capability and task policy; both use real subprocesses):
  - **Managed mode** — the harness runs headless with JSON or line-based structured I/O over **pipes** (e.g. Claude Code `--print --input-format stream-json --output-format stream-json`). There is no PTY: the terminal view labels itself "Process stream" and shows real live stdout/structured events; the operator's input is sent as structured messages on stdin when the harness accepts mid-run input, otherwise queued with a visible "delivered at turn end" state. Best for orchestration, approvals and usage reporting.
  - **Interactive mode** — the harness runs in a **real PTY** (`node-pty`) with a full xterm.js terminal; the operator types directly, resizes, interrupts. Structured events (approvals, usage) are captured through the agent bridge and adapter hooks where the harness supports them; what cannot be captured is labeled `estimated`/`unavailable`, never presented as exact.
- **Defaults per adapter:** Claude Code orchestrated tasks → Managed (structured); hands-on sessions → Interactive. Hermes → Interactive PTY with the agent bridge; ACP server mode evaluated in Phase 2 as a structured option. The operator can choose per session where the adapter supports both.
- **Operator input:** Managed → structured message via stdin (queued if mid-run input unsupported); Interactive → PTY write. No mode pretends to be the other.

#### Agent bridge (how an agent reports completion and requests things)

OpenStudio provides a per-run **agent bridge**: a local MCP server (`openstudio mcp-bridge`) plus a tiny CLI wrapper (`openstudio-agent`), authenticated with a scoped per-run token injected into the run's environment and adapter config (Claude Code `--mcp-config`; Hermes `mcp` config). Tools:

| Tool | Effect |
|---|---|
| `task_complete(summary, artifacts?)` | Marks the current task run's work done and records the handoff summary. Run ends; task moves to `review` (never straight to `done` without the human or a configured auto-review policy). |
| `request_input(question, options?)` | Creates a pending input item shown to the operator (same surface as approvals); agent blocks or continues per its own logic. |
| `propose_task(title, description, suggestedAgent?)` | Creates a **proposed** task in backlog needing human assignment — agents cannot self-dispatch. |
| `propose_knowledge(title, body, tags?)` | Saves a draft knowledge entry with `createdBy: agent`, pending human acceptance. |
| `report_progress(status, note)` | Updates the workstation's current activity (visibility, never a fake progress bar). |

**Completion rule:** a run is complete when `task_complete` is called (with summary) and the process exits; if an adapter has no bridge (capability `no bridge`), a zero-exit in Managed mode or an explicit operator "Mark complete" in Interactive mode completes the task. Completion is never inferred from output heuristics; at most the engine suggests "agent appears idle — mark complete?" using process state. The bridge token can only act on its own run/agent — it cannot approve requests, spawn runs, change policies or budgets, or read the vault.

**Model-agnostic guarantee:** provider profiles are data. Adapters that accept provider/model overrides get them via args/env mapped by the adapter; CLI-bound providers ignore unsupported profiles and report why. API keys are pulled from the vault for the selected profile at spawn and never persisted in the agent record. DeepSeek, OpenRouter and local models are reachable through OpenAI-compatible provider profiles (used by Hermes today; by a direct `openai-compatible` adapter later if justified). No provider is hard-coded in engine or contracts.

#### First adapters (Phase 2)

**Claude Code adapter** (`claude` 2.1.x)
- Probe: `claude --version`, auth status surfaced from CLI (`claude auth status` if available, else first-run hint).
- Headless structured mode: `claude -p --input-format stream-json --output-format stream-json --verbose` plus `--session-id`/`--resume`, `--model`, `--append-system-prompt` (context bundle), `--settings`/`--mcp-config` for the OpenStudio approval bridge.
- Approval bridge: use `--permission-prompt-tool` (or permission hooks) wired to OpenStudio's local bridge so every non-allowlisted tool permission becomes an `approval_request` event → Approval in engine → approve/deny response. **Never** use `--dangerously-skip-permissions` / `bypassPermissions`.
- Interactive PTY mode supported for the live terminal view; structured mode preferred for orchestrated tasks (both can be offered per session).
- Usage: parse `stream-json` usage fields (tokens/cost where reported); mark as `adapter_reported` or `estimated`.

**Hermes adapter** (`hermes` 0.22.x)
- Probe: `hermes --version`, `hermes doctor` summary (read-only).
- Interactive TUI via PTY is the primary mode for gated work. `hermes acp` (Agent Client Protocol server) and `hermes hooks` are evaluated in a Phase 2 spike as the structured/approval bridge; PTY prompt heuristics only as last resort.
- **Security constraint:** Hermes `-z/--oneshot` and `--yolo` auto-bypass approvals. OpenStudio must **not** use them for any run where approvals apply; one-shot mode may only be used for explicitly non-privileged helper calls (e.g. probe) — recorded as a policy rule.
- Provider/model: pass `--provider` and `-m` from the provider profile; credentials supplied through Hermes' own config/env sourced from the vault at spawn.
- Usage: `--usage-file PATH` in one-shot mode; in PTY/ACP mode parse Hermes usage/status or mark estimated; never invent numbers.
- `--resume SESSION` for session resume; `--worktree` avoided because OpenStudio owns worktrees.
- Note: Hermes has its own `hermes pause` emergency stop — OpenStudio's global halt is authoritative and also calls Hermes' pause where applicable.

**Future adapters (documented, not built now):** Codex (`codex exec --json`, `exec resume`, sandbox flags mapped to policy), generic `openai-compatible` direct adapter (DeepSeek/OpenRouter/local), MCP-callable adapter.

### 5.7 Workspaces, git worktrees, scheduler

- **Workspace registration:** user adds a local repo path (or clones from URL later). Engine records repo root, default branch, remote, runtime target. Validates it is a git repo and clean enough to branch.
- **Worktree per run:** `git worktree add <worktreePath> -b openstudio/<task-slug>-<shortId> <baseRef>`; worktree path under data dir (`worktrees/<workspaceId>/<runId>`), never inside the repo. One run = one worktree = one branch. Parallel runs on the same task are separate runs/worktrees (rare; explicit).
- **Branch/commit and code flow between tasks:** OpenStudio never commits or pushes silently. Agents are instructed to commit their work to their run branch; at run end the engine inspects `git status --porcelain` and the branch log and reports branch name, commit count, and diff stat.
  - If uncommitted changes remain, the run ends in **`needs_commit`** (not `completed`); the task does not advance and dependents stay blocked. The operator can choose "Ask agent to commit" (resume session) or the explicit, human-approved **"Snapshot commit"** action (engine commits with a generated message, attributed to `openstudio`, and records an approval). 
  - **Stacked branches for dependencies:** a dependent task's run worktree is created from the **latest completed dependency run's branch head**, so reviewers/testers/tests see the upstream changes. If the dependency completed without commits (no changes), the dependent branches from the dependency's base ref.
  - **Push / PR:** only committed branch commits are pushed; the PR base is the workspace default branch (or the dependency branch when the operator chooses stacked PRs). Both actions are approval-gated integration actions (§5.13).
- **Cleanup:** completed run worktrees kept until task done + retention window; cleanup refuses to delete worktrees with uncommitted changes or unmerged commits without explicit approval; `git worktree prune` on maintenance; user can delete from UI.
- **Canonical repo untouched:** main working tree is never used by agents; OpenStudio checks out branches only inside worktrees.
- **Scheduler:** DAG resolution (task becomes `ready` when all `dependsOn` are `done`); priority queue; assigns to the agent bound to the task (human delegates by assigning an agent; agent-to-agent delegation = human-approved reassignment or engine-created follow-up task). Concurrency limits enforced globally/workspace/agent. Dispatch is a single serialized loop — no double-dispatch races. On dependency failure, dependents become `blocked` and surface in UI; no automatic retries by default (auto-retry is opt-in per task and budget-checked).
- **Delegation model:** the human assigns tasks to agents; agents can *propose* tasks/messages (e.g. "needs review by another agent") which become tasks requiring human assignment — preventing autonomous agent spawning/spending loops.

### 5.8 Local transport and authentication

**Binding:** `127.0.0.1` and `::1` only, ephemeral port by default (recorded in `runtime.json`, configurable via `OPENSTUDIO_PORT`). Daemon refuses to bind non-loopback unless an explicit, clearly-warned dev flag is set (never used by UI). No TLS on loopback (browsers treat `http://127.0.0.1` as a secure context for localhost); remote exposure is out of scope.

**Pairing and sessions:**
1. First launch (CLI) prints the UI URL and a short-lived one-time pairing code (or the UI shows the pairing screen and the operator copies the code from the CLI).
2. Browser posts the code to `/v1/auth/pair`; daemon verifies TTL (5 min), single-use, returns a 256-bit session token as `HttpOnly; SameSite=Strict; Path=/` cookie (same-site loopback), and stores only its hash in DB.
3. Subsequent visits use the cookie; Settings → Sessions lists active sessions and allows revoke.
4. CLI/Tauri use a device token from the vault (keychain) sent as `Authorization: Bearer`; CLI can also read the runtime file for port. Tokens are never in `localStorage`.
5. Every request checks `Origin`/`Host` allowlist (`http://127.0.0.1:<port>`, `http://localhost:<port>`, later `tauri://localhost`, `app://`), CSRF double-submit for state-changing cookie requests, and rejects missing/unknown origins with 403. WebSocket handshake requires cookie or token; unauthenticated upgrade rejected.
6. The hosted website never connects to the daemon; `studio.kovina.org` origins are not allowlisted. Deep-link `openstudio://` (later, Tauri) requires an explicit in-app confirmation showing the URL.

**Rate/abuse limits (localhost hygiene):** request body cap (1 MB JSON, 16 MB export/import), WS frame cap, per-session concurrent terminal attach limits, binding failure if port held by another process (verify via health endpoint identity).

**API surface (v1, illustrative):**

| Group | Endpoints |
|---|---|
| Auth | `POST /v1/auth/pair`, `GET /v1/auth/session`, `DELETE /v1/auth/session`, `GET /v1/sessions` (revoke) |
| System | `GET /v1/health`, `GET /v1/version`, `POST /v1/control/halt`, `POST /v1/control/resume`, `GET /v1/control/state`, `POST /v1/maintenance/export`, `POST /v1/maintenance/import` |
| Workspaces | `GET/POST /v1/workspaces`, `GET/PATCH/DELETE /v1/workspaces/{id}` |
| Agents | `GET/POST /v1/agents`, `GET/PATCH/DELETE /v1/agents/{id}`, `POST /v1/agents/{id}/archive`, `POST /v1/agents/{id}/messages`, templates `GET /v1/agent-templates` |
| Tasks | `GET/POST /v1/tasks`, `GET/PATCH /v1/tasks/{id}`, `POST /v1/tasks/{id}/assign`, `POST /v1/tasks/{id}/cancel` |
| Runs/Sessions | `GET /v1/runs`, `GET /v1/runs/{id}`, `POST /v1/runs/{id}/stop`, `POST /v1/runs/{id}/resume` (recovery), `GET /v1/runs/{id}/diff`, `GET/POST /v1/sessions`, `POST /v1/sessions/{id}/stop`, `POST /v1/sessions/{id}/resume` |
| Terminals | `WS /v1/terminals/{sessionId}?lastSeq=` (binary/text frames) |
| Approvals | `GET /v1/approvals?status=pending`, `POST /v1/approvals/{id}/decide` |
| Policy/Budgets | `GET/POST/PATCH /v1/policies`, `/v1/budgets` |
| Ledger | `GET /v1/ledger?groupBy=`, `GET /v1/ledger/summary` |
| Knowledge | `GET/POST /v1/workspaces/{id}/knowledge`, `PATCH/DELETE /v1/knowledge/{id}` |
| Providers/Vault | `GET/POST/PATCH/DELETE /v1/providers`, `PUT /v1/vault/secrets/{ref}` (write-only), `GET /v1/vault/secrets` (metadata only) |
| Adapters | `GET /v1/adapters`, `POST /v1/adapters/{id}/probe` |
| Integrations | `GET/PUT/DELETE /v1/integrations/{kind}`, `POST /v1/integrations/{kind}/actions` |
| Layout | `GET/PUT /v1/workspaces/{id}/layout` (workstations) |
| Events | `WS /v1/events?topics=...&sinceSeq=...` |

### 5.9 Credential vault

- **Interface:** `Vault { set(ref, secret); get(ref); list(); delete(ref); rotateKey() }` — `get` is engine-internal only; no API ever returns a secret after write (metadata + last 4 chars only).
- **Storage:** master key generated with CSPRNG and stored in the OS credential store (Windows Credential Manager, macOS Keychain, Linux Secret Service via libsecret). Secrets encrypted with AES-256-GCM using standard `node:crypto`; ciphertext + nonce + metadata in vault file/DB; file perms 0600; directory 0700.
- **Keychain library** (builder call): a maintained cross-platform keyring binding with prebuilt binaries (e.g. `@napi-rs/keyring`) wrapped behind the `Vault` port.
- **Fallback:** if no OS keychain (headless Linux), vault requires an operator-set passphrase (scrypt KDF) to unlock at startup; UI clearly warns of the reduced guarantee. Never silently fall back to plaintext.
- **Secret lifecycle:** set/rotate/delete in Settings; deleting a secret references stops dependent providers/integrations until reconfigured; rotation emits an event; logs/events run through a redaction filter of known secret values; agent terminal output is stored with best-effort redaction (documented limitation: a CLI itself printing a secret to stdout can still reach the live viewer — policy discourages exposing secrets to agents at all; agents get per-run env injection, not a vault handle).
- **Vault contents:** provider API keys, GitHub token, Vercel token, device token (or in keychain directly), Webhook secrets if any. Never exported.
- **At-rest scope (deliberate):** the vault is application-level encrypted (OS keychain + AES-256-GCM). The SQLite database, event log, knowledge entries and terminal scrollback are stored **plaintext** and rely on **OS full-disk encryption** (BitLocker / FileVault / LUKS), which Security & Privacy Standard §12 names as the baseline for all user data, with application-level encryption reserved for sensitive data (secrets). This is documented in `PRIVACY.md` and `docs/Security.md`; optional database encryption is a future enhancement, not v1. Terminal scrollback can contain anything an agent printed (including mistakes) — retention limits apply, and users are told this plainly.

### 5.10 Policies, permissions and approval gates

**Three enforcement layers:**

1. **Engine gates (before actions):** dispatch checks budget, halt state, workspace policy; integration actions (push, PR, deploy, rollback) always require approval unless an explicit "always allow this exact action for this workspace" rule exists; agent creation with elevated permissions requires approval; credential/profile changes require approval.
2. **Adapter gates (during runs):** adapter reports `approval_request` (Claude Code permission-prompt-tool/hooks; Hermes ACP/hooks) → engine creates an Approval → UI call sheet + notification → decision returned to adapter. **Fail-closed:** if the approval channel is unavailable/dies or the adapter can't pause, the action is denied, not allowed.
3. **Policy pre-check:** declarative rules classify proposed commands/actions as `allow` / `ask` / `deny` before they reach the adapter; deny wins; unmatched defaults to `ask`.

**Policy rule shape (stored as JSON, versioned):**

```json
{
  "id": "pol_default",
  "rules": [
    { "match": { "kind": "command", "argv0": ["git"], "subcommand": ["status","diff","log","branch"] }, "action": "allow" },
    { "match": { "kind": "command", "argv0": ["rm","del","format","mkfs"] }, "action": "deny" },
    { "match": { "kind": "command", "matchAny": "*" }, "action": "ask" },
    { "match": { "kind": "path_write", "outside": ["worktree"] }, "action": "ask" },
    { "match": { "kind": "git", "op": ["push","merge","reset --hard"] }, "action": "ask" },
    { "match": { "kind": "integration", "action": ["vercel.deploy","github.pull_request"] }, "action": "ask" }
  ]
}
```

- Role templates supply default policies: e.g. **Implementer** (write in worktree, ask for shell outside allowlist), **Reviewer** (read-only + ask), **Researcher** (read-only, no writes), **Test runner** (allow test commands, ask others). Custom policies editable via UI with plain-language explanations and JSON view.
- **Approvals:** persisted before being shown; expire after TTL (default 30 min, configurable) → status `expired` (treated as denied); emergency halt auto-denies all pending; each decision records who/when (local operator) and the exact request; approvals are immutable audit records and included in export.
- **UI:** Approvals view ("Call sheet") shows pending count in header; each item shows agent, run, exact action, risk rationale, and Approve/Deny; keyboard accessible; never auto-focus destructive approval.

### 5.11 Cost tracking and budgets

- **Pricing:** editable table per provider/model (input/output USD per million tokens, optional cache rates). Ships with sensible defaults but every default is labeled with "verify pricing" and editable; no cost is presented as exact when estimated.
- **Usage ingestion:** adapter-reported `usage` events (e.g. Claude Code stream-json usage; Hermes `--usage-file`) → `adapter_reported`; otherwise parsed/estimated → `estimated`; UI always distinguishes. For unattributable/unknown pricing, ledger records tokens and zero/unknown cost — never fabricates dollars.
- **Ledger:** append-only `LedgerEntry` per usage event; aggregations by agent/workspace/task/day/month; visible in Ledger view with per-run drill-down.
- **Budgets:** scopes global/agent/workspace/task/run; windows run/day/month/total. Defaults on first-run setup: run $5, agent/day $20, global/month $100 (all editable; user confirms during onboarding).
  - **Enforcement is a guardrail with bounded overshoot:** usage arrives from the harness *after* a model turn, so one in-flight turn can cross a limit before the engine sees the numbers. The guarantee is therefore "no further work is dispatched or continued after a breach, with at most one in-flight turn's overshoot" — not zero overshoot.
  - **Soft threshold** (e.g. 80%) → event + UI badge only.
  - **Hard breach** → engine immediately blocks new dispatch for that scope, interrupts/stops the affected run (graceful interrupt request → grace period → process-tree kill; there is no portable mid-turn "pause", so the run ends as **`budget_stopped`**, never frozen with SIGSTOP), auto-denies its pending approvals, and records the event. Resume/continue requires a human action: raise the budget, or approve a one-time override (both recorded as approvals). Agent-level "pause" in the UI means "stop dispatching new runs to this agent" — it does not freeze a running process.
  - Engine re-checks budgets on every usage event and before every dispatch; budgets cannot be changed or bypassed by an agent.
  - **Strict zero-overshoot** is out of scope for v1: it would require proxying all model calls through the engine (breaking the "harness owns model calls" adapter model) or provider-side spend limits. `docs/Security.md` recommends setting provider-side limits as a belt-and-suspenders measure; the UI flags this clearly.
- No payment provider, no billing, no subscription — cost tracking is local accounting only.

### 5.12 Persistent context and shared knowledge

- **Knowledge store per workspace:** markdown entries with title/tags/provenance (human or agent-created), versioned (`updatedAt`), editable/deletable by user, exportable. Agents do not write directly to other agents' sessions; proposed knowledge from an agent is saved with `createdBy: agent` and shown distinctly (user can accept/edit/reject in UI; default: saved as draft until accepted).
- **Context bundle builder:** at run start, engine assembles an immutable `ContextBundle`: agent instructions/persona, role policy summary, task + acceptance criteria, dependency handoff summaries, selected knowledge entries (auto-ranked by tags/keywords + user pinning; token budget enforced), workspace facts (repo, branch, runtime). Delivered to adapter via system-prompt append / temp context file / env-described path (never by mutating repo files). Snapshot hash stored for reproducibility.
- **Handoffs:** on run completion, adapter summary (or human note) is stored as a handoff summary linked to the task; dependent tasks automatically receive upstream handoffs (bounded by token budget). The operator can edit before downstream dispatch.
- **Session persistence:** adapter session handles stored so Claude Code/Hermes can `--resume`; chat/activity history persisted; new session with same context bundle can be started explicitly.
- **Token budget:** configurable per context bundle; if exceeded, oldest/lowest-priority knowledge is trimmed and the UI notes what was included.

### 5.13 Integrations (opt-in, independent of hosting)

- **Core independence:** integrations are optional adapter packages loaded only when configured. Nothing in engine or daemon depends on Vercel or GitHub being present. No hosted component; OpenStudio's own hosting is not Vercel.
- **GitHub:** authenticate with a fine-grained PAT (stored in vault; scopes shown at config time; minimal `repo` scope per workspace). Capabilities: link repo/remote, show PRs and checks status for a run's branch, push branch (approval), open PR with generated description (approval), comment (approval), fetch issue context for tasks. All network calls from the daemon via explicit client; no agent has direct token access unless a policy explicitly grants it (default: engine performs git push/API on the agent's behalf after approval).
- **Vercel:** authenticate with a scoped token (vault). Capabilities: list projects/deployments, show deployment status/logs link for a workspace, trigger deploy/rollback/promote (always approval-gated), manage env var names only if explicitly enabled (values write-only, never displayed). All actions recorded in approvals + events (audit).
- **Outbound network policy:** integrations make outbound HTTPS only when configured and enabled; UI shows exactly what hosts are contacted; no background sync/polling unless a view is open or user refreshes (or configurable interval with consent).

### 5.14 Emergency stops

- **Global HALT** (`POST /v1/control/halt`, CLI `openstudio halt`, UI always-visible control with confirm):
  1. Atomically sets engine state `halted` — dispatch loop refuses new runs/spawns (spawn guard checks state inside the same transaction as process registration).
  2. Sends stop to every live run: SIGINT → 5 s → SIGTERM → 5 s → kill tree (Job Object on Windows).
  3. Auto-denies all pending approvals (`auto_denied`); detaches sessions; records `engine.halted` with reason and timestamp.
  4. Persists everything; UI shows halted banner on every view.
  5. **Resume** requires an explicit human action (`POST /v1/control/resume`), returns engine to idle; interrupted runs appear in Recovery needed — nothing auto-restarts.
- **Per-run / per-agent stop:** interrupt current run, kill tree, mark `cancelled` (or `halted` if global); same escalation.
- **Reliability requirements:** halt must work when the UI is closed (CLI), must be idempotent, must not be blockable by an agent, must complete even if adapters are unresponsive (timeout then force-kill), and must be tested against hung/ignoring-signal child processes in CI.
- **Heartbeat/watchdog:** if the daemon runs above a configured RSS or detects event-loop lag, it logs and surfaces a warning; a failed daemon is detected by clients (no heartbeat) and the recovery flow applies on restart.

---

## 6. Visualization Layer — Web UI (Phase 4, skeleton in Phase 2)

### 6.1 App Identity Card (Design Playbook §9)

| Property | Definition |
|---|---|
| **Core metaphor** | **The studio floor and its control room** — a live production studio where each workstation is an agent's desk and the operator is the director. |
| **Primary brand color (accent)** | `#B45309` (studio brass). One hex, both modes; contrast with white text ≈5:1; verify against AA in Phase 1 tokens. |
| **Typography** | Inter (300–900) + Geist Mono for terminals, hashes, costs, IDs. |
| **Emotional tone** | Calm, attentive, operational. |
| **Main user action** | **Direct** — assign work, approve, stop. |
| **Tagline (≤8 words)** | "Your studio. Your agents. Your terms." |
| **Success state** | Run completes → review card: branch, diff stat, cost, approval record; clear next actions. |
| **Empty state** | "No workstations yet — create your first agent to open the studio floor." |
| **Navigation (≤5)** | Floor · Projects · Approvals · Ledger · Settings |
| **Dark-first** | True black `#000000`, light mode designed independently per playbook tokens. |

### 6.2 Views

- **Onboarding / Pairing:** daemon URL + pairing code (if not paired), first-run setup: data dir notice, budget defaults, add first workspace, create first agent, adapter probe results. Real connectivity verification before proceeding.
- **Floor (virtual office):** grid/layout of workstations (position data from engine). Each workstation shows real state: agent name/role, status (Working / Waiting for approval / Idle / Paused / Stopped / Error), current task title, live activity ticker derived from events (last tool call, latest message), small live terminal preview (opt-in), cost so far this session, budget bar. Click/Enter opens the Workstation. No fake avatars, no idle animation implying activity; motion only when state actually changes. Includes a **list/table alternative view** (same data) for accessibility and dense work.
- **Workstation:** agent profile & instructions, policy/budget summary, current run (branch, worktree, diff stat), **live terminal** (`xterm.js`, attach/detach, scrollback, resize), activity timeline (events), approvals pending for this agent, messages composer (deliver to agent), controls (pause/resume/stop/recover), cost breakdown.
- **Projects:** workspace list; per workspace: repo info, tasks (list + dependency DAG view), runs history, worktrees/branches, knowledge entries, layout.
- **Approvals (Call sheet):** pending approvals queue with exact action, risk, agent/run, TTL countdown; approve/deny; history with decisions.
- **Ledger:** spend by day/agent/workspace/provider, tokens vs cost, `estimated` flags, budgets status and editing.
- **Settings:** providers & credentials (write-only secrets, last4, test connection), adapters (probe results), policies (templates + editor), budgets, integrations (GitHub/Vercel), data export/import, sessions/revoke, danger zone (reset — requires confirm + typed phrase).
- **Global header:** KOVINA wordmark → back to floor, nav (≤5), pending-approvals indicator, engine connection status/heartbeat, **Stop** control (distinct color, two-step confirm), theme toggle.

### 6.3 UI rules and architecture

- Follow Kovina Design Playbook + Architecture Playbook: hierarchy via typography and spacing (16/32/56/120/180/240 scale), no card-grid dashboards, pill buttons, barely-visible borders (`rgba(…,0.06)`), no gradients, no decorative animation, one accent, `prefers-reduced-motion` respected, focus visible, keyboard operable, ≥44px targets, status as text not badge clutter, intentional empty/loading/error states (loading = simple pulse, not skeleton shimmer).
- **Desktop-oriented** (primary 1280–1920), responsive down to 768 per Architecture Playbook translation rules; mobile app is out of scope (web client remains functional at narrow widths where practical, but no mobile-specific design in early phases).
- **Architecture:** React 19 + Vite + TS strict; Tailwind v4 tokens in `src/ui/tokens.css`; `src/ui-kit` (Button, Pill, Input, DataRow, Terminal, StatusText, etc. — extracted only when used twice); typed API client generated from contracts; WebSocket event store with reconnect + `sinceSeq` replay; `xterm.js` terminal component; no global state library unless needed (builder call: context/Zustand); i18n-ready strings module.
- **Truthfulness rules:** every displayed value comes from API/events; optimistic UI only for user's own form submissions; when daemon unreachable, all live data is marked stale/unreachable — never continue showing a fake "live" state.

---

## 7. Prepared, Not Implemented (native desktop, mobile, 3D, hosted website)

These are scaffolding only — directories with README/interface notes, excluded from the production build until their phase:

| Surface | What exists after Phase 0 | Later phase |
|---|---|---|
| **Tauri 2 desktop** (`src/desktop/`) | `README.md` describing shell responsibilities (load built web UI, spawn/supervise bundled/installed local daemon, store device token in OS keychain, deep-link `openstudio://`, graceful shutdown), `tauri.conf` template placeholder + notes on sidecar packaging per OS; excluded from CI build. | Phase 6: implement shell, packaging, installers; same engine/contracts untouched. |
| **Mobile client** (`docs/FutureClients.md` + `src/clients/README.md`) | Contract guidance: mobile is a pure API/WS client (approvals, monitoring, messaging; no local daemon on phone; connect via user-initiated secure tunnel/loopback bridge later — design note only). No code. | Post-v1.0 scoping. |
| **3D office** (`src/visualization3d/README.md`) | Notes: consumes the same `/v1` layout + event contracts; renderer choice deferred; workstation positions stored in engine layout API so 3D is a client, not a fork. No code. | Optional, post-v1.0. |
| **Hosted website** (`studio.kovina.org`) | Placement in roadmap; site spec: **Archetype B showcase** — static, no daemon connection, no credential forms, no embedded terminals, no analytics/telemetry, strict CSP, links to GitHub repo, docs, download/install instructions, privacy & terms pages. Built on Cloudflare Pages (consistent with kovina.org). | Phase 6 (static pages only). |
| **Vercel** | Nothing in the OpenStudio hosting path. Vercel appears only as an optional user integration inside the local daemon. | Phase 5 integration. |

---

## 8. Repository, Tooling, and Quality

### 8.1 Repository layout (Kovina Project Structure Standard + monorepo)

```
openstudio/
├── assets/
│   ├── app-icon/icon-source.png        # canonical 1024×1024 master (Phase 1)
│   ├── branding/                        # OpenStudio wordmark/brand assets
│   ├── screenshots/{dark,light}/        # real screenshots only
│   └── hero/{hero-dark.png,hero-light.png}
├── docs/
│   ├── Architecture.md                  # system architecture, layers, diagrams
│   ├── Development.md                   # setup, commands, env vars
│   ├── Deployment.md                    # install/run, packaging, release mechanics
│   ├── Contributing.md
│   ├── Testing.md  (or testing/STRATEGY.md)
│   ├── Security.md                      # threat model, secrets, permissions
│   ├── Contracts.md                     # API + event version policy
│   ├── Adapters.md                      # adapter contract + how to write one
│   ├── Operations.md                    # recovery, backup/export, halt, maintenance
│   ├── Platforms.md                     # Windows/WSL/macOS/Linux matrix
│   ├── ADR/                             # architecture decision records
│   └── superpowers/specs/               # this design document
├── scripts/
│   ├── build.sh   test.sh   lint.sh     # required by standard
│   ├── dev.sh     doctor.sh             # convenience (all with --help)
│   └── generate-icons.js                # when icon source exists
├── src/                                 # all source (npm workspaces)
│   ├── contracts/                       # schemas, OpenAPI, generated types
│   ├── engine/                          # domain + services + ports + scheduler
│   ├── persistence/                     # SQLite repo + migrations
│   ├── process-host/                    # node-pty, platform, limits, kill tree
│   ├── vault/                           # keychain + encrypted vault
│   ├── git-workspace/                   # worktree manager (git CLI, argv only)
│   ├── adapters/
│   │   ├── sdk/                         # AgentAdapter types + helpers
│   │   ├── claude-code/
│   │   └── hermes/
│   ├── integrations/{github,vercel}/    # optional, disabled by default
│   ├── transport/                       # local HTTP + WS server, auth, origin
│   ├── daemon/                          # composition root (wiring, lifecycle)
│   ├── cli/                             # openstudio CLI (start/status/halt/...)
│   ├── ui/                              # React/Vite web client
│   ├── ui-kit/                          # shared Kovina UI primitives/tokens
│   ├── desktop/                         # Tauri 2 scaffolding only (README/config)
│   ├── visualization3d/                 # README only
│   └── clients/                         # README only (mobile placeholder)
├── tests/
│   ├── unit/                            # mirrors src packages
│   ├── contract/                        # schema + OpenAPI conformance
│   ├── integration/                     # real PTY, worktree, crash, auth
│   ├── e2e/                             # Playwright against local daemon
│   └── fixtures/                        # fake adapter harness, sample repos
├── .github/{workflows,ISSUE_TEMPLATE,PULL_REQUEST_TEMPLATE.md}
├── .gitignore  .nvmrc  .prettierrc  eslint.config.*  tsconfig.base.json
├── .env.example                         # documented vars, no values
├── CHANGELOG.md  CODE_OF_CONDUCT.md  CONTRIBUTING.md  LICENSE (AGPL-3.0)
├── PRIVACY.md  README.md  ROADMAP.md  SECURITY.md  SUPPORT.md
├── CLAUDE.md                            # starts with Kovina standards block
└── AGENTS.md                            # pointer to CLAUDE.md
```

### 8.2 Stack decisions

| Concern | Choice | Reason |
|---|---|---|
| Runtime | Node.js ≥22 LTS (dev on 26), TypeScript strict, ESM | Standard, installed, agent CLIs are Node/native. |
| Workspaces | npm workspaces | Boring, zero extra tooling; matches Kovina repos. |
| Daemon HTTP | Node `http`/`hono`-style tiny router or `fastify` — builder call (prefer minimal deps) | Few deps; OpenAPI-validated handlers. |
| WebSocket | `ws` | Standard, works with terminal + events. |
| PTY | `node-pty` | Proven, cross-platform ConPTY. |
| SQLite | `node:sqlite` or `better-sqlite3` behind port (builder call) | Transactions, WAL, low ops. |
| Validation | Schema validator driven by JSON Schema (Ajv or TypeBox) | Contracts are source of truth. |
| UI | React 19, Vite, Tailwind v4, `xterm.js` | Matches Kovina web/desktop apps. |
| Tests | Vitest, Testing Library, Playwright | Established; fast. |
| Lint/format | ESLint 9 flat + Prettier + dependency-cruiser boundaries | Standard; enforce layering. |
| CI | GitHub Actions matrix (ubuntu, macos, windows) + CodeQL | Real cross-platform validation. |

### 8.3 Required documentation & files

All root files required by Documentation/Project Structure Standards: README (showroom style), LICENSE (AGPL-3.0), CHANGELOG (Keep-a-Changelog format), CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, SUPPORT, PRIVACY.md (no data collection statement + local data handling), ROADMAP.md (this phased roadmap summarized), CLAUDE.md (Kovina standards reference block + project notes), AGENTS.md pointer, `.env.example`, `.gitignore`, `docs/` set above. Every public API/event and every platform limitation documented in `docs/`.

**Environment variables (`.env.example`, all optional):** `OPENSTUDIO_DATA_DIR`, `OPENSTUDIO_PORT`, `OPENSTUDIO_LOG_LEVEL`, `OPENSTUDIO_HOST` (loopback only; dev warning), `OPENSTUDIO_HALT_ON_START`, `OPENSTUDIO_DISABLE_KEYCHAIN` (passphrase fallback). Validated at startup; fail fast with clear error.

### 8.4 Testing & QA strategy

| Layer | Scope | Tooling |
|---|---|---|
| Unit | Domain rules, state machines, DAG, policy matching, budget math, context bundle, redaction, migration functions | Vitest; ≥80% on state machines and scheduler. |
| Contract | Every REST route vs OpenAPI; every event vs schema; envelope/versioning; adapter event normalization fixtures | Vitest + schema validator. |
| Integration | Real PTY sessions, process-tree kill (including hung children), worktree create/cleanup, crash recovery (SIGKILL daemon mid-run → restart → reconciliation), orphan kill, vault round-trip, auth (pairing, origin/CSRF rejections, rate limits) | Vitest + fixture "fake agent" CLI (small deterministic CLI speaking the adapter protocol, echoing commands, optionally ignoring signals). Real Claude Code/Hermes runs are marked manual/opt-in (`OPENSTUDIO_REAL_ADAPTER_TESTS=1`) and documented checklists. |
| E2E | Pair → add workspace → create agent → assign task fixture run → observe terminal/events → approve → halt; accessibility (axe), keyboard navigation; reconnect after daemon restart; 1024–1920 viewport checks | Playwright against local daemon on temp data dir. |
| Build | `npm run build` all packages + web bundle size budget | CI. |
| Manual | Windows native + WSL2 + macOS validation checklists for PTY, kill, recovery, keychain, paths | `docs/Platforms.md` checklists per release. |

Rules: CI failure blocks merge/release; flaky tests are bugs; every security-sensitive path (auth, vault, halt, orphan kill, approvals) has explicit negative tests; no test writes outside temp dirs; coverage report published.

### 8.5 Performance budgets (measured in CI/manual profile)

| Metric | Budget |
|---|---|
| Daemon cold start to healthy | ≤ 1.5 s |
| REST local read p95 | ≤ 50 ms |
| Event delivered to UI p95 | ≤ 100 ms |
| Terminal input → echo p95 (local) | ≤ 50 ms |
| Web UI LCP (local daemon, cold load) | ≤ 2 s |
| Idle daemon RSS | ≤ 150 MB |
| Web JS initial bundle (gzip) | ≤ 300 KB (xterm chunk lazy-loaded) |
| Event log write | batched, never blocks PTY read loop; bounded queues |

Profile before Phase 4 exit; document evidence in `docs/` (Performance Standard requires profiling evidence).

### 8.6 Security & threat model summary (detailed in `docs/Security.md` in Phase 0)

| Threat | Mitigation |
|---|---|
| Malicious website/other local app drives local daemon | Loopback bind + Origin allowlist + CSRF + pairing/session token in HttpOnly cookie; no wildcard CORS; CSP on UI. |
| Credential theft from disk/UI | OS keychain-wrapped master key + AES-256-GCM; write-only API; last4 only; redaction; no secrets in export/logs/repo; env injected per run only. |
| Agent exfiltrates secrets or pushes without permission | Vault not mounted into agent FS; env allowlist; approval-gated push/deploy; deny rules for sensitive paths; terminal output redaction caveat documented. |
| Prompt injection from repo content causes harmful action | Every privileged action goes through policy + approval; fail-closed; default `ask`; no auto-approve for destructive ops. |
| Runaway spending | Budgets enforced in engine on every usage event/dispatch; default caps; kill/pause on breach; human resume. |
| Hung/malicious process ignores signals or forks | Full process-tree kill, escalation, Job Objects on Windows, `ProcessRecord` + orphan sweep on startup. |
| Daemon crash/data loss | WAL + atomic commands/events, migrations, recovery flow, no auto-restart, truth-first UI. |
| Dependency/supply chain | Minimal deps; lockfile; `npm audit`/Dependabot; pinned Node; review native modules; no postinstall scripts where avoidable. |
| Data loss on uninstall | Export/import standard format; documented data dir; nothing hidden. |

No telemetry, no analytics, no crash-upload, no remote logging — ever in v1.0.

---

## 9. Phased Roadmap

Release mapping (SemVer, Kovina Release Process — Experimental `0.x`): Phase 1 → `v0.1.0`, Phase 2 → `v0.2.0`, Phase 3 → `v0.3.0`, Phase 4 → `v0.4.0`, Phase 5 → `v0.5.0`, Phase 6 → `v1.0.0`. Each phase ends with **validation gates**; a phase does not start until prior gates pass and the operator has seen the evidence.

### Phase 0 — Foundation & Standards
**Goal:** A compliant, buildable skeleton with contracts-first discipline and zero product logic.
**Deliverables:**
- Initialize git repo `/home/spars/repos/openstudio` (local only; no push until operator says so), branch strategy `main` protected once remote exists.
- Required root files: README (showroom draft), LICENSE AGPL-3.0, CHANGELOG (Unreleased), CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, SUPPORT, PRIVACY (local-only data statement), ROADMAP, CLAUDE.md (standards block), AGENTS.md, `.gitignore`, `.nvmrc`, `.env.example`, `.prettierrc`, `eslint.config.mjs`, `tsconfig.base.json`, `package.json` (npm workspaces).
- `src/` package skeletons with dependency-boundary config; only `contracts` and `engine/ports` types populated; placeholder READMEs for desktop/mobile/3D/website per §7.
- `docs/` initial: Architecture.md (this design summarized), Development.md, ADR/0001-typescript-first-architecture.md, ADR/0002-local-transport-and-auth.md, ADR/0003-contracts-versioning.md, Security.md (threat model), Platforms.md, Operations.md (recovery/halt semantics), Contracts.md, Adapters.md (contract draft), Testing.md, Deployment.md.
- Scripts: `build.sh`, `test.sh`, `lint.sh`, `dev.sh`, `doctor.sh` (all `--help`).
- CI: GitHub Actions matrix lint/typecheck/test/build on ubuntu/macos/windows + CodeQL workflow; `.github` templates (issue, PR) from Kovina templates.
- Brand: OpenStudio app icon master direction + accent token `#B45309` contrast-verified; wordmark/README assets drafted with operator review; assets folder structure.
- Design tokens in `src/ui-kit/tokens.css` (dark/light per playbook).
**Validation gates:** `npm run lint`, `npm run typecheck`, `npm test` (smoke), `npm run build` pass on all three OS in CI; repo structure checklist against Project Structure Standard passes; dependency-cruiser reports zero boundary violations; docs links resolve; operator reviews repo tree, icon direction, tokens.
**Explicitly not in Phase 0:** no daemon, no UI screens, no adapters, no native builds.

### Phase 1 — Local Engine Core, Persistence, Transport, CLI (`v0.1.0`)
**Goal:** A secure, crash-safe local daemon that manages workspaces/agents/tasks/runs and process lifetime, operated via CLI and raw API — no full UI yet.
**Deliverables:**
- `contracts`: v1 JSON Schemas + OpenAPI for system, auth, workspaces, agents, tasks, runs, events; event envelope; error model; generated TS types; contract tests.
- `engine`: domain entities + state machines + validators; command bus + queries; event log; services (workspace, agent, task, run lifecycle, scheduler basic, control/halt, recovery); ports defined.
- `persistence`: SQLite setup (WAL), schema v1, migrations runner (up/down, idempotent, startup gate), repositories; atomic write (state + event).
- `process-host`: native + WSL spawn with `node-pty`, argv-only, env allowlist, resize, flow control, process-tree kill escalation, `ProcessRecord` registry, orphan sweep, resource sampling (CPU/mem), wall-clock/idle timeout, output caps, mock test executables.
- `vault`: keychain-backed master key + AES-256-GCM store; passphrase fallback; write-only API; redaction filter.
- `git-workspace`: register repo, worktree add/remove/prune, branch naming, cleanliness checks.
- `transport`: loopback server, dynamic port + `runtime.json`, pairing flow, HttpOnly cookie sessions, Bearer device token, Origin/Host allowlist, CSRF, WS events with `sinceSeq` resume, body/frame limits, health/version identity.
- `cli`: `openstudio start|status|doctor|pair|halt|resume|export|import|workspaces|agents|tasks|runs|stop`, `--help` for each.
- `daemon` composition root: locking, startup order, graceful shutdown, heartbeat.
- Tests: unit + contract + integration (PTY, kill tree incl. signal-ignoring child, crash recovery via SIGKILL + restart, auth negatives, vault, worktree, migration idempotency). Manual platform checklist on WSL + Windows native (if accessible) + macOS (note if not runnable locally → documented as pending, not claimed).
**Validation gates:** full CLI flow: pair → add temp git repo workspace → create agent record → create task → dispatch a **fixture executable** run in a worktree → live terminal over WS → kill daemon mid-run → restart → orphan killed, run `interrupted`, recovery list correct → halt works with hung process → export/import round-trip; crash/auth/security tests green; coverage ≥80% on engine domain; all CI matrix green; no secrets in logs (grep test).
**Not in Phase 1:** real agent adapters, Studio UI screens, approvals/budgets UI, integrations, native shell.

### Phase 2 — First Adapters (Claude Code, Hermes), Tasks, Worktrees, Minimal Web UI (`v0.2.0`)
**Goal:** Real agents doing real work in isolated worktrees, visible in a real (minimal) web UI with live terminals.
**Deliverables:**
- `adapters/sdk`: AgentAdapter contract implementation helpers, adapter event normalization, approval bridge interface, capability detection, adapter contract tests with fixture CLI.
- `adapters/claude-code`: probe/version/auth status; stream-json headless mode + PTY interactive mode; session id/resume; model override; context bundle via `--append-system-prompt`/temp file; permission bridge via `--permission-prompt-tool`/hooks wired to engine approvals (no bypass flags); usage parsing (`adapter_reported`/`estimated`).
- `adapters/hermes`: probe/doctor; PTY TUI primary; evaluate + implement approval/structured path (ACP server or hooks) in a spike documented in ADR; never `-z`/`--yolo` for gated runs; provider/model args from provider profile; `--usage-file` where applicable; `--resume`; `--worktree` off.
- Provider profiles + vault wiring: add providers in CLI/API; spawn env injection scoped per run.
- Scheduler: DAG dependencies, ready/blocked transitions, concurrency caps, per-run worktree isolation, parallel runs across worktrees, cancellation, stop escalation, run diff-stat reporting; delegation (assign agent, human-approved follow-ups).
- Session persistence: session records, adapter handles, recovery/resume flow in engine.
- Agent bridge (local MCP server + CLI wrapper, scoped per-run token): `task_complete`, `request_input`, `propose_task`, `propose_knowledge`, `report_progress`; adapter wiring (`--mcp-config`, Hermes MCP config); completion rule per §5.6.
- Stacked-branch dependency flow and `needs_commit` handling (§5.7); "Snapshot commit" approval action.
- **OS-enforced sandbox T1 on Linux/WSL** (§5.5): `bwrap` launcher, mount allowlist (worktree, repo `.git`, harness config, system ro), private HOME/tmp, `--die-with-parent`; probe + capability reporting; `sandbox_unavailable` policy error; explicit `allowUnsandboxed` opt-in flow for T0 platforms (approval + event + UI disclosure); sandbox integration tests (marker-file negative test, write/commit positive test).
- Minimal `ui`: pairing screen, Floor list view (real statuses), Workstation view with live terminal (xterm.js in Interactive mode / live Process stream in Managed mode) + activity timeline, Projects/tasks basic CRUD, run detail, halt control; typed API client from contracts; reconnect + replay; truthful disconnected state.
- Tests: adapter contract tests with fixture; opt-in real-adapter smoke test documented; integration: parallel worktree runs with two fixture agents; **sandbox negative/positive tests** (data dir, vault and `.ssh` markers unreadable inside T1 run; worktree writable; `needs_commit` and stacked branches exercised); e2e Playwright; accessibility smoke (keyboard, axe) on the new views.
**Validation gates:** operator-assisted end-to-end on local machine (temp sandbox repo first): create agent → assign task → Claude Code and Hermes sessions launch in own worktrees, terminal streams, session survives UI reload and daemon restart (resume flow), parallel runs do not collide, stop kills trees; fixture e2e green in CI; no permission-bypass flag present in adapter argv (test asserting argv never contains bypass flags); operator reviews a real run recording/screens.
**Not in Phase 2:** full Floor visual design, approval UI polish, budgets enforcement, integrations, Tauri.

### Phase 3 — Safety & Governance: Approvals, Policies, Budgets, Vault UX, Hard Limits (`v0.3.0`)
**Goal:** The operator can trust agents with real projects because every privileged action is gated, cost is bounded and everything is auditable.
**Deliverables:**
- Policy engine: rule matcher (command/path/network/git/integration/spend), allow/ask/deny precedence, role templates (Implementer, Reviewer, Researcher, Test runner), policy editor API + UI with plain-language + JSON views.
- Approvals: full flow (adapter bridge + engine gates), persisted before display, TTL expiry, auto-deny on halt, immutable audit, approvals UI (call sheet) with pending counter + keyboard flow; fail-closed behavior tests.
- Budgets & ledger: pricing table (editable, defaults flagged), usage ingestion for both adapters, estimated vs reported flagging, ledger entries + aggregations, budget scopes/windows, enforcement per §5.11 (soft warning; hard breach = interrupt/stop → `budget_stopped`, human resume with budget raise/override approval — bounded single-turn overshoot documented), UI ledger views, onboarding budget defaults, provider-side-limit guidance surfaced.
- Vault UX: settings page (write-only secrets, test connection, rotate, delete), session list/revoke, passphrase fallback flow.
- Resource limits completion: memory/CPU sampling enforcement, concurrency controls in UI, optional OS hard limits where available (cgroup v2 / Job Objects) behind ProcessHost with capability display.
- Emergency stop hardening: global/per-agent/per-run tests with unresponsive and fork-bomb-like fixture children; spawn guard race tests; CLI/UI parity; halted-state banner across UI.
- Data: export/import complete (standard directory format + EXPORT.md), retention settings, backup notes; docs/Security.md + Operations.md finalized; threat-model tests.
**Validation gates:** approval required and enforced for (a) non-allowlisted command, (b) git push, (c) Vercel action mock, (d) spend over budget; denying/unavailability blocks action (fail-closed tests); halt auto-denies pending and kills hung processes < 15 s worst case; budget breach pauses at threshold; export/import round-trip fidelity; security test suite green; operator walkthrough of a gated real task.
**Not in Phase 3:** full studio floor visuals, GitHub/Vercel live actions, Codex/direct-model adapters.

### Phase 4 — The Studio Experience: Floor, Workstations, Knowledge, UX Polish (`v0.4.0`)
**Goal:** The virtual office is the calm, truthful, accessible workspace promised in the brief.
**Deliverables:**
- Floor view: workstation grid/room layout driven by engine layout data, real statuses, live activity tickers, mini terminals (opt-in), cost meter per workstation, drag/reposition saved via layout API; list-view alternative; empty/onboarding states.
- Workstation view full: agent profile/persona editing, specialization templates creation wizard with preview, policy/budget summary, terminal (attach/detach, scrollback, copy), activity timeline with filtering, messages to agent, pending approvals inline, recovery actions.
- Task management: dependency DAG view, blockers, handoff summaries, acceptance criteria, review state; delegation flow; run history + diff stat + branch info.
- Shared knowledge: knowledge store UI (create/edit/tag/pin, agent-draft acceptance), context bundle preview before dispatch (what will be sent), handoff editing.
- Design pass: full Kovina Design Playbook + Architecture Playbook compliance — tokens verified, dark/light designed independently, spacing scale, typography scale, pill controls, no card-grid dashboard patterns, motion minimal + reduced-motion, museum test per view, 1024–1920 viewport verification; accessibility audit (keyboard map, screen-reader labels, focus order, contrast, axe clean, 44px targets).
- Performance profiling: measure against §8.5 budgets; optimize (lazy xterm load, event batching, virtualized lists); document evidence.
- Tests: expanded e2e for all views, visual/responsive checks per Architecture Playbook viewports (Playwright + chrome-devtools for wide), accessibility checks in CI.
**Validation gates:** operator usability walkthrough of full studio day-in-the-life on a test repo; all playbook agent checklists pass; accessibility audit findings resolved/waived by operator; performance budgets met or deviations documented; e2e suite green.
**Not in Phase 4:** Codex/direct adapters, GitHub/Vercel live actions, native shell, website.

### Phase 5 — Integrations & Additional Providers (`v0.5.0`)
**Goal:** OpenStudio connects to the operator's real workflow without gaining unsafe reach.
**Deliverables:**
- GitHub integration: fine-grained PAT setup (vault), repo link, PR/checks status per run, push branch (approval), open PR (approval, template-aware), comment (approval), issue context import into tasks; audit events; tests with mocked API + opt-in live test.
- Vercel integration: token setup (vault), list projects/deployments, deployment status in workspace view, deploy/rollback/promote actions (always approval-gated), audit events; mocked + opt-in live tests; explicit note that Vercel is not OpenStudio hosting.
- Codex adapter: probe, `codex exec --json`, JSON event normalization, `exec resume`, sandbox flags mapped to policy/approvals, usage parsing; contract tests + opt-in smoke.
- Direct `openai-compatible` adapter (evaluated): simple worker loop for DeepSeek/OpenRouter/local models within the same adapter contract, approvals via policy; only if justified against CLI harnesses (ADR), else documented as deferred with provider profiles working through Hermes/Codex.
- Integration UI: settings panes, status, permission scopes, what-hosts-are-contacted disclosure.
**Validation gates:** approved push creates branch/PR on a test repo; denied push makes no network call; deploy action requires approval; integration credentials never appear in API responses/logs; adapter contract tests pass for Codex; operator reviews real workflow on one Kovina test repo.
**Not in Phase 5:** desktop shell, website, 3D/mobile.

### Phase 6 — Distribution, Native Shell, Showcase Site, `v1.0.0`
**Goal:** A durable, installable release with the prepared surfaces made real (desktop + static site) and the long-term maintenance regime in place.
**Deliverables:**
- Tauri 2 desktop shell (`src/desktop` implemented): loads built web UI, supervises local daemon (bundled/installed sidecar), stores device token in OS keychain, `openstudio://` deep links (confirm in-app), graceful shutdown/halt prompt, window chrome per platform standards; packaging per OS (Windows installer + WSL detection guidance, macOS `.app`/notarization notes, Linux AppImage/deb as practical); Windows title-bar/icons DPI-aware per Kovina lesson.
- Hosted website `studio.kovina.org` (Archetype B, static Cloudflare Pages): showcase, real screenshots (from real runs, no mockups), install instructions, docs links, privacy/terms; strict CSP; no telemetry; no daemon connection; no credential forms; verified via link check + asset checks (same discipline as kovina.org).
- Release engineering: version 1.0.0, CHANGELOG complete, README showroom final (hero, gallery from real screenshots, features, built with, version journey), tags, GitHub Releases with notes, `docs/Deployment.md`; release checklist per Release Process.
- Long-term operations regime: `Operations.md` maintenance checklist (dependency updates, Dependabot triage cadence, export reminders, DB backup guidance, schema migration policy, security review cadence, OpenAudit run, annual Playbook checklist audit per Architecture Playbook Design Debt), issue templates, support path.
- Mobile and 3D remain documented placeholders; validated only as "contract-compatible future clients" — no code.
**Validation gates:** install from clean build on a clean machine/VM via the desktop shell → pairing → first run; full release checklist passes; website audit passes (all links 200, no secrets/endpoints, CSP); `v1.0.0` tag; operator sign-off. Manual platform validation completed for at least Windows (native + WSL) and Linux; macOS documented as pending or validated when hardware available (never claimed without evidence).
**After v1.0.0:** Maintenance (Mature stage) — critical fixes, periodic audits, roadmap for mobile/3D/direct-model parity as separate approved designs.

---

## 10. Calls Made by This Design (review these)

Where the brief left a choice, this design chose and gives the reason:

1. **AGPL-3.0 license** — matches Open family apps (OpenTime etc.); MIT was the alternative (no reason to diverge).
2. **Accent `#B45309` (studio brass)** — distinct from OpenProof blue and OpenTime crimson; warm, calm, operationally legible; contrast verified at token creation.
3. **Tagline** "Your studio. Your agents. Your terms." — 6 words, fits ≤8 word rule.
4. **Loopback HTTP + pairing-code → HttpOnly cookie; device token in OS keychain** — secure local default without TLS ops; no token in localhost web storage.
5. **SQLite + JSON export** as engine store — satisfies Data Storage Standard while giving transactions/WAL/crash safety.
6. **Ephemeral loopback port recorded in `runtime.json`** — avoids collisions; fixed port only via env.
7. **npm workspaces rooted at `src/`** — reconciles monorepo with Kovina's canonical `src/` + `tests/` structure.
8. **Default budgets on first run** ($5/run, $20/agent/day, $100/month global) editable at onboarding — safe defaults; no surprise spend.
9. **Never auto-restart interrupted runs** — recovery shows choices; humans decide spending.
10. **Hermes `-z`/`--yolo` prohibited for gated work** because they auto-bypass approvals; PTY/ACP + hooks bridge instead.
11. **Claude Code permission bridge via `--permission-prompt-tool`/hooks**, never bypass flags.
12. **Worktrees under data dir, branches `openstudio/...`; no auto-commit/push** — repo stays clean; push/PR are approval-gated integration actions.
13. **Website deferred to Phase 6 as static Archetype B showcase on Cloudflare Pages** at `studio.kovina.org`; never contacts daemon.
14. **No telemetry even opt-in in v1.0** — simpler, stronger privacy promise.
15. **Provider profiles separate from adapters** — the mechanism that makes "model-agnostic" true rather than nominal.
16. **Shell-less spawn (argv only)** — no shell injection surface; adapter decides if a shell is needed and says so explicitly.
17. **Context bundles are immutable snapshots per run** — reproducible; includes token estimate and hash.
18. **Direct `openai-compatible` adapter deferred to Phase 5 evaluation** — Claude Code/Hermes/Codex cover providers via harness settings; avoid building a parallel agent loop prematurely.
19. **Execution model: Agent (identity) → Session (long-lived record + resume handle) → Run (one process tree, one worktree).** Two modes per session: Managed (headless structured pipes) and Interactive (real PTY). No mode pretends to be the other; "live terminal" in Managed mode is labeled "Process stream".
20. **Code flows between tasks via stacked branches** (dependent worktree branched from dependency run's branch head) and a **`needs_commit` run state** when an agent leaves uncommitted work; the only auto-commit path is the explicit human-approved "Snapshot commit".
21. **Agents report through a scoped local agent bridge** (MCP server + CLI wrapper, per-run token): completion, input requests, task proposals, knowledge drafts, progress. Agents cannot approve, spawn or change policy/budget. Completion is never inferred from output heuristics.
22. **Budgets are guardrails with bounded overshoot** (at most one in-flight turn); hard breach stops the run (`budget_stopped`), does not freeze it; strict zero-overshoot is out of scope and provider-side limits are recommended.
23. **0.x primary topology = WSL2/Linux daemon**, Windows-native in CI and Phase 6 validation, macOS when hardware exists; expected WSL passphrase vault fallback when no Secret Service.
24. **At-rest encryption scope:** vault encrypted at application level; DB/logs/scrollback plaintext under OS full-disk encryption, documented plainly in PRIVACY/Security docs.
25. **Security boundary (operator decision, 2026-12-28, Option 1):** OS-enforced sandbox on Linux/WSL from Phase 2 (bubblewrap/namespaces, default-on). Unsupported environments must disclose their security limitations clearly and require explicit opt-in before any unsandboxed execution. Every run records its actual enforcement tier.

## 11. Left to the Builder (decided during implementation, not worth a design question)

- Exact router (`fastify` vs minimal `node:http`), SQLite driver (`node:sqlite` vs `better-sqlite3`), keyring library (`@napi-rs/keyring` or equivalent), state-management choice for UI, exact dependency-cruiser config.
- Package names (`@openstudio/*`), tsconfig details, file-level module split, commit granularity.
- UI component extraction timing (only when used twice), exact icon set choice within a single consistent family.
- Exact pricing default table values (must be flagged "verify" in UI), exact log retention numbers within standard bounds (defaults stated in §5.4).
- Adapter implementation specifics beyond the contract (e.g., which Hermes ACP/hook path wins the Phase 2 spike), fixture CLI design, test helper shapes.
- CI caching, release automation scripts, installer packaging mechanics in Phase 6.

## 12. Approval

**Approved 2026-12-28** with the operator's sandbox decision (Option 1 — §5.5) and standing authorization to execute all phases autonomously end-to-end without further design approvals or phase confirmations. All remaining questions from the builder check were resolved in this document (§10 calls 19–25) and by the operator's decision. External actions involving credentials, external permissions, financial commitments or irreversible actions (e.g. pushing to GitHub, deploying the hosted website) remain subject to the operator's standing rules and are not performed silently.
