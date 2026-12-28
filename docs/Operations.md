# Operations

Day-to-day running, recovery and maintenance of a local OpenStudio daemon.

## Data directory

Default locations:
- Linux/WSL: `${XDG_DATA_HOME:-~/.local/share}/openstudio`
- macOS: `~/Library/Application Support/OpenStudio`
- Windows: `%LOCALAPPDATA%\OpenStudio`

Override with `OPENSTUDIO_DATA_DIR` or `--data-dir`.

| Path | Contents |
|---|---|
| `openstudio.db` (+ `-wal`, `-shm`) | SQLite engine state: entities, append-only events, settings, schema migrations |
| `vault.json` | AES-256-GCM encrypted secrets + verifier + metadata (never plaintext secrets) |
| `runtime.json` | Live daemon info: pid, port, url, startedAt/updatedAt (0600; removed on stop) |
| `daemon.lock` | Single-instance lock (pid) |
| `logs/<sessionId>.log` | Redacted terminal/process output per session (capped 2 MB) |
| `worktrees/<workspaceId>/<runId>/` | Per-run git worktrees (branches live in the repo) |
| `exports/export-openstudio-<date>-<ts>/` | Portable exports (`data.json`, `EXPORT.md`) |

## Starting and stopping

```bash
OPENSTUDIO_VAULT_PASSPHRASE='…' node bin/openstudio.mjs start [--port 4477]
# or scripts/dev.sh (builds UI and enables the fixture adapter for a no-cost demo)
```

- A second daemon on the same data dir refuses to start (`already_running`).
- `Ctrl+C` / `SIGTERM` performs a graceful stop: active runs are cancelled and their process trees killed, transport closed, runtime file and lock removed, DB closed.
- `openstudio status` shows engine state, active runs, sandbox tier and vault lock state.

## Health and observability

- `GET /v1/health` — liveness + version + contract version (public).
- `GET /v1/state` — halted state/reason, active run count, sandbox `{tier, reason, platform}`, vault lock state, per-agent activity.
- `GET /v1/events` (HTTP, supports `runId`, `sinceSeq`, `limit`) and `WS /v1/events` (with replay) — the event log is the audit trail: run lifecycle, approvals, budgets, ledger, recovery, halt, integrations.
- Logs are local files only; there is no telemetry or remote logging.

## Emergency stop

- UI header **Stop** (two-step confirm) → `POST /v1/control/halt`.
- CLI: `openstudio halt --reason "…"` → CLI: `openstudio resume`.
- Effect: persisted halted state; no new dispatch (`engine_halted`); pending approvals auto-denied; active runs marked `halted`; every process tree (including sandboxed inner bwrap and agent descendants) killed (SIGINT → grace → SIGTERM → grace → SIGKILL, descendants tracked before the first signal). Stop and budget-breached stops auto-deny that run's pending approvals too. Resume requires an explicit human action.

## Crash recovery

If the daemon dies hard (power loss, `SIGKILL`, OOM):
1. Start the daemon again. Startup runs `PRAGMA quick_check` before migrations; startup reconciliation kills still-alive recorded PIDs only when their recorded process start time matches (PID reuse from an unrelated program is left alone), marks active runs `interrupted`, sessions `interrupted` (`recoverable` when the adapter supports resume and a session handle was stored, otherwise `needs_attention`), tasks `blocked`, agents idle, pending approvals `auto_denied`. The HTTP transport returns `503 engine_not_ready` until recovery finishes.
2. **Nothing restarts automatically.** Open the workstation/projects view; each interrupted run offers:
   - **Resume session** (`POST /v1/runs/:id/recover {action:"resume"}`) — requires a stored adapter session handle; reuses the existing worktree/branch and calls the adapter's resume path.
   - **Re-run task** (`action:"rerun"`) — fresh run in a fresh worktree from the same base ref; the interrupted run is marked with `recoveryOutcome: "rerun"`.
   - **Mark cancelled** (`action:"cancel"`) — cancels the run and task.
3. Terminal output up to the crash is preserved in `logs/<sessionId>.log` and replayed in the terminal view. PTY processes themselves do not survive a restart.

Bridge tokens are in-memory only: an agent process that survived a crash cannot call the bridge (its token is gone) and is killed during reconciliation.

## Stuck runs / cleanup

- Stop a run: UI button or `openstudio stop <runId>` (`POST /v1/runs/:id/stop`). If a process ignores signals, escalation kills the tree within ~2× `OPENSTUDIO_STOP_GRACE_MS` (default 5 s per stage).
- Worktrees and branches are kept for history/review. Completed worktrees can be removed manually after tasks are done; remove with `git worktree remove` (refuses dirty trees unless `--force`) and `git worktree prune`. Branches are named `openstudio/<task-slug>-<shortId>`.
- `needs_commit` runs: commit via the agent ("Ask agent to commit") or request an approval-gated **Snapshot commit** from the run/workstation; it commits with author `OpenStudio` and resolves the run.
- `needs_attention` runs (process exited without `task_complete`): inspect the terminal/log and press **Mark complete** if the work is done, or cancel/re-run.

## Backup and migration

- **Export** (Settings → Export data, `POST /v1/export`, `openstudio export`) writes all user-meaningful entities as portable JSON into `exports/export-openstudio-<date>-<ts>/data.json` plus `EXPORT.md`. Secrets, auth sessions, terminal logs, events and caches are excluded.
- **Import** (`POST /v1/import {dirPath, mode}`): `schemaVersion` must be 1 and every entity is validated against its contracts schema before anything is written (invalid exports are rejected with `invalid_import`). Importing into a non-empty studio requires an explicit `mode`: `merge` (overwrite by id) or `empty` (replace all studio data); a non-empty target without a mode returns `409 import_conflict`. Prefer `merge` only when you mean to overwrite existing ids.
- **Database backup:** stop the daemon, then copy `openstudio.db` (with any `-wal`/`-shm` files) and `vault.json`. For automated backups prefer scheduled exports.
- **Schema migrations** run at startup before any data access; they are idempotent and failure blocks startup with an error (no silent partial migration). Never edit `openstudio.db` by hand.

## Maintenance checklist

**Weekly / per use**
- Review the Call sheet history and Ledger; raise or tighten budgets as needed.
- Export data after meaningful milestones; keep a copy off-machine.

**Monthly**
- `npm audit` / Dependabot triage; update `node-pty`, `ws`, `vite`, React as needed; re-run `npm run build && npm test`.
- Check `git worktree list` in active repositories; prune stale worktrees/branches.
- Review vault secrets (`GET /v1/vault/secrets` metadata) and rotate provider/GitHub/Vercel tokens that are no longer needed; review/revoke browser sessions in Settings → Browser sessions (`GET /v1/auth/sessions`, `DELETE /v1/auth/sessions/:id`).
- Review the Ledger's pricing table when provider prices change.

**Per release**
- Follow the release checklist in `docs/Deployment.md` (tests, build, CHANGELOG, version bump, local tag, notes).
- Re-run the Kovina Playbook agent checklists (Design + Architecture) on the UI after visual changes.
- Review `docs/Security.md` limitations against current platforms and update the threat model if new integrations/adapters were added.

**Incident response**
- Suspected credential leak: rotate the provider token at the provider, update the vault secret, delete the old secret, review events/ledger, revoke sessions.
- Suspected agent misbehavior: press Stop (halt), inspect the run's event log, terminal log, and worktree diff (`GET /v1/runs/:id/diff`); tighten the policy to `deny` and re-run after review.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `Sandbox: none` or `sandbox_unavailable` | Install `bubblewrap` (`apt install bubblewrap`); verify with `scripts/doctor.sh`. Until then runs need explicit unsandboxed opt-in (never silent). |
| `Vault is locked` / CLI unauthorized | Start daemon with `OPENSTUDIO_VAULT_PASSPHRASE` or unlock in Settings; CLI reads `device_token` from the vault or `OPENSTUDIO_DEVICE_TOKEN`. |
| UI shows “Disconnected” | Daemon stopped or restarting; check `openstudio status`, `runtime.json`, and the daemon terminal output. |
| Run `needs_commit` | Agent left uncommitted changes; ask it to commit or approve a snapshot commit. |
| Run `needs_attention` | Process exited 0 without calling `task_complete`; inspect log, then mark complete or re-run. |
| `budget_exceeded` on dispatch | A budget scope is exhausted; raise the budget or wait for the window to roll. |
| `worktree_failed` | Repo moved/deleted, branch exists in a conflicting worktree, or path permissions. Check `git -C <repo> worktree list`. |
| CSP console errors | Ensure daemon is serving the current `src/ui/dist` (rebuild UI); CSP is emitted by the daemon, not the bundle. |
