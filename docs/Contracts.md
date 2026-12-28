# Contracts

`@openstudio/contracts` (`src/contracts`) is the single source of truth for every boundary in OpenStudio. Schemas are TypeBox definitions that compile to JSON Schema, so clients in other runtimes (Rust, Python, mobile) can validate the same payloads without TypeScript.

## Versioning policy

- REST routes are prefixed `/v1`. Additive optional fields are allowed inside v1; removing/renaming fields or changing semantics requires `/v2` with a parallel-running period.
- Events use the envelope contract id `openstudio.event/1`. Breaking event payload changes bump the envelope contract or add a new event type.
- The adapter stream protocol is normalized through `AdapterEvent` (see `schemas.ts`) and is versioned with the adapter's `contractVersion: 1`.
- `CONTRACT_VERSION = '1'` is returned by `GET /v1/health` and `/v1/version`.
- The OpenAPI document lives at `src/contracts/openapi/openstudio-v1.yaml`.

## Event envelope

```json
{
  "contract": "openstudio.event/1",
  "seq": 42,
  "ts": "2026-12-28T11:12:15.000Z",
  "type": "run.completed",
  "data": { "runId": "…", "taskId": "…", "agentId": "…", "summary": "…", "commits": 1 },
  "runId": "…",
  "sessionId": "…",
  "taskId": "…",
  "agentId": "…",
  "workspaceId": "…"
}
```

- `seq` is monotonic from the append-only SQLite `events` table (except transient `terminal.data` pushed live with `seq: 0`; terminal history is replayed per session via the terminal WebSocket).
- `WS /v1/events?sinceSeq=N&topics=run,approval` replays up to 500 stored events after N matching the topics (prefix match: `run` matches `run.*`) and then streams live events.
- `GET /v1/events?runId=&sinceSeq=&limit=` returns stored events as JSON.

### Event types

`workspace.created|updated|removed`, `agent.created|updated|archived|message|activity`, `task.created|updated|completed|cancelled`, `run.queued|started|output|status|completed|failed|cancelled|halted|needs_commit|needs_attention|interrupted|budget_stopped`, `session.started|ended|interrupted`, `terminal.data` (live only), `approval.requested|decided|expired`, `ledger.entry`, `budget.threshold|crossed`, `knowledge.created|updated|deleted`, `context.bundle_created`, `integration.updated|action`, `vault.secret_set|secret_deleted|unlocked`, `engine.halted|resumed`, `recovery.completed`, `adapter.probed`, `sandbox.opt_in`, `workstation.updated`, `layout.updated`, `snapshot.commit`, `data.imported`.

## REST surface (v1)

| Group | Endpoints |
|---|---|
| System | `GET /v1/health`, `/v1/version`, `/v1/state`, `/v1/control/state`; `POST /v1/control/halt {reason?}`, `/v1/control/resume`; `POST /v1/export`, `/v1/import {dirPath}`, `/v1/maintenance/export`, `/v1/maintenance/import`; `GET /v1/events` |
| Auth | `POST /v1/auth/pair {code}` (public; sets HttpOnly cookie); `GET/DELETE /v1/auth/session`; `GET /v1/auth/pairing-code`; `GET /v1/auth/sessions`; `DELETE /v1/auth/sessions/:id` |
| Workspaces | `GET/POST /v1/workspaces`; `GET/PATCH/DELETE /v1/workspaces/:id` |
| Agents | `GET /v1/agent-templates`; `GET/POST /v1/agents`; `GET/PATCH/DELETE /v1/agents/:id`; `POST /v1/agents/:id/archive`; `POST /v1/agents/:id/messages {message}` |
| Tasks | `GET/POST /v1/tasks`; `GET/PATCH /v1/tasks/:id`; `POST /v1/tasks/:id/assign {agentId}`; `POST /v1/tasks/:id/cancel` |
| Runs | `GET/POST /v1/runs` (`{taskId, agentId?, mode?}`); `GET /v1/runs/:id`; `POST /v1/runs/:id/stop`; `POST /v1/runs/:id/complete {summary?}`; `POST /v1/runs/:id/snapshot-commit`; `POST /v1/runs/:id/recover {action:"resume"|"cancel"|"rerun"}`; `GET /v1/runs/:id/diff` |
| Sessions | `GET /v1/sessions`; `GET /v1/sessions/:id`; `POST /v1/sessions/:id/stop`; `POST /v1/sessions/:id/resume`; `GET /v1/sessions/:id/terminal` |
| Approvals | `GET /v1/approvals?status=pending`; `GET /v1/approvals/:id`; `POST /v1/approvals/:id/decide {decision:"approve"|"deny", note?}` |
| Policies/Budgets | `GET/POST /v1/policies`; `PATCH/DELETE /v1/policies/:id`; `GET/POST /v1/budgets`; `PATCH/DELETE /v1/budgets/:id` |
| Ledger/Knowledge | `GET /v1/ledger`; `GET /v1/ledger/summary`; `GET/POST /v1/knowledge`; `PATCH/DELETE /v1/knowledge/:id` |
| Providers/Vault/Adapters | `GET/POST /v1/providers`; `PATCH/DELETE /v1/providers/:id`; `GET /v1/vault/secrets`; `PUT/DELETE /v1/vault/secrets/:ref`; `POST /v1/vault/unlock {passphrase}`; `GET /v1/adapters`; `POST /v1/adapters/:id/probe` |
| Integrations/Layout/Pricing | `GET/PUT/DELETE /v1/integrations/:kind`; `POST /v1/integrations/:kind/actions {action, params?}`; `GET/PUT /v1/layout`; `GET/PUT /v1/pricing` (`{pricing: {model|"default": {inputPerMillion, outputPerMillion}}}`) |
| Import/Export | `POST /v1/export` → `{dirPath, files}`; `POST /v1/import {dirPath, mode?: "merge"|"empty"}` — `mode` is required when the target studio is non-empty (`409 import_conflict`); every entity is validated against its schema (`400 invalid_import`) |
| Bridge (per-run token) | `POST /v1/bridge/{task_complete,request_input,propose_task,propose_knowledge,report_progress,approve}` |
| WebSockets | `WS /v1/events`; `WS /v1/terminals/:sessionId` (frames: `{type:"input",data}`, `{type:"resize",cols,rows}` → server sends `{type:"history",data}` and `{type:"data",data}`) |

Errors use RFC 9457 `application/problem+json` with `{type, title, status, detail, code}` and stable `code` values (`unauthorized`, `forbidden_origin`, `csrf_required`, `not_found`, `bad_request`, `conflict`, `engine_halted`, `sandbox_unavailable`, `budget_exceeded`, `vault_locked`, `vault_wrong_passphrase`, `invalid_pairing_code`, `worktree_failed`, `invalid_request`).

## Auth summary

- `POST /v1/auth/pair` is public but still checks `Host` (loopback) and `Origin` (allowlist when present). It sets `os_session=<token>; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`.
- `GET /v1/auth/sessions` lists hashed sessions (12-char prefixes, kind, createdAt); `DELETE /v1/auth/sessions/:id` revokes by prefix/full hash and returns 404 when nothing matched.
- All other `/v1/*` routes require a valid session cookie or `Authorization: Bearer <device token>`.
- Cookie-authenticated non-GET requests require `x-openstudio-csrf: 1`.
- `/v1/bridge/*` accepts only a per-run bridge bearer token (no cookie session).

## Runtime-independent port types

`src/contracts/src/runtime.ts` defines shared interfaces consumed by the engine and infrastructure: `ProcessSpec` / `SandboxSpec` / `ProcessLimits`, `ProcessHost`, `AgentAdapter` / `SessionStartSpec` / `AdapterOutputChunk`, `VaultPort`, `GitPort`, `Store`, `EventBus`, `IntegrationPort`. A component re-implemented in Rust implements these contracts without touching clients or other packages.

## Compatibility expectations

- Clients must tolerate unknown fields in responses/events (forward compatibility).
- Clients must ignore unknown event types.
- Server never removes an event type or response field inside v1.
