# Adapters

An **adapter** runs an agent harness (Claude Code, Hermes, Codex…) as a real subprocess and normalizes its behavior for the engine. A **provider profile** is separate: it describes how a model is reached (Anthropic, OpenRouter, DeepSeek, OpenAI-compatible, local). The engine never names a provider or a harness.

## Contract (`src/contracts/src/runtime.ts` → `AgentAdapter`)

```ts
interface AgentAdapter {
  id: string;                 // "claude-code" | "hermes" | "codex" | "fixture"
  name: string;
  contractVersion: 1;
  capabilities: {
    structuredEvents: boolean;    // machine-readable stream (enables managed mode)
    approvalBridge: 'native' | 'hook' | 'pty-heuristic' | 'none';
    usageReporting: boolean;      // reported vs estimated
    sessionResume: boolean;
    modelSelection: boolean;
    providerSelection: boolean;
    interactivePty: boolean;      // can run with node-pty
  };
  probe(): Promise<AdapterProbe> | AdapterProbe;           // --version only, never spends money
  buildStart(spec: SessionStartSpec, mode: 'managed' | 'interactive'): ProcessSpec;
  buildResume?(handle: string, spec: SessionStartSpec, mode): ProcessSpec;
  parseOutput(chunk: AdapterOutputChunk): AdapterEvent[]; // normalized events
  encodeInput?(message: string): string;                   // operator message → stdin/PTY
  initialInput?(spec: SessionStartSpec): string;           // written to stdin/PTY after spawn
  harnessPaths(): string[];                                // host paths mounted rw in T1 sandbox
  supportFiles?(): string[];                               // extra files mounted ro in T1 sandbox
}
```

`SessionStartSpec` carries run/session/task/workspace/agent ids, worktree path, repo path, git dir, agent instructions, task title/description, assembled `contextPrompt`, model, provider profile + resolved provider secrets (memory only), the per-run `bridgeToken`, `apiBaseUrl`, `bridgeServerCommand`, `bridgeCliPath`, the selected `mode`, and `sandboxed` (true for T1 — adapters must use sandbox-visible paths like `/home/agent/...`).

Normalized `AdapterEvent` types: `status`, `assistant_message`, `tool_call`, `tool_result`, `usage` (`inputTokens`, `outputTokens`, `costUsd?`, `model?`, `source: adapter_reported|estimated`), `approval_request`, `terminal_output`, `raw_output`, `session_handle`, `error`, `completed`. Non-JSON output is surfaced as `raw_output` and terminal chunks are always streamed/persisted by the engine regardless of adapter parsing.

### Execution modes

- **Managed** (`structuredEvents: true`): headless process with pipes. The engine splits stdout into lines and passes each to `parseOutput`. The UI labels the terminal panel “Process stream (managed mode)” — it is not a TTY. Operator input is encoded with `encodeInput` on stdin.
- **Interactive**: `node-pty` process. Full `xterm.js` terminal; operator input is raw PTY bytes. Adapter parsing sees raw PTY chunks.
- Engine defaults: Claude Code/Codex → managed for orchestrated tasks; Hermes → interactive. Mode is capability-checked (`unsupported_mode` error otherwise) and recorded on the Session/Run.

### Agent bridge

Every run gets a scoped random bridge token (only its SHA-256 hash is held in memory) and two bridge entry points mounted/readable to the harness:

- MCP stdio server `src/bridge/mcp-server.mjs` — tools `task_complete`, `request_input`, `propose_task`, `propose_knowledge`, `report_progress`, `approve`.
- CLI fallback `src/bridge/agent-cli.mjs` — `node agent-cli.mjs <tool> '<json>'` or `--key value`.
- `approve` accepts both `{request, summary, risk}` and Claude Code's `{tool_name, input}` payload; unknown/extra output from adapters is surfaced as `raw_output` events (never silently dropped).

Env injected into the harness and its children: `OPENSTUDIO_API_URL`, `OPENSTUDIO_BRIDGE_TOKEN`, `OPENSTUDIO_RUN_ID`, `OPENSTUDIO_SESSION_ID`, `OPENSTUDIO_TASK_ID`, `OPENSTUDIO_BRIDGE_CLI`. The token can only call `/v1/bridge/*` for its run; it cannot approve requests, spawn runs, or read the vault.

Completion rule: a run completes when `task_complete` is called (summary recorded) and the process exits (or the operator marks it complete). Zero exit without completion → `needs_attention`. Uncommitted changes at exit → `needs_commit`. Session handles from `session_handle` events are stored for resume.

## Built-in adapters

### Claude Code (`claude-code`) — `claude` 2.1.x

- Probe: `claude --version`; `harnessPaths`: `~/.claude`, `~/.claude.json`.
- Managed argv: `claude --print --verbose --output-format stream-json --input-format stream-json --permission-mode default --permission-prompt-tool mcp__openstudio__approve --append-system-prompt <instructions+bridge> [--mcp-config <inline JSON>] [--model <m>] [--resume <handle> | --session-id <sessionId>]`.
- Initial input: a stream-json user message containing the context bundle; `encodeInput` encodes messages the same way.
- Approval bridge: permission prompts are answered by the `openstudio` MCP `approve` tool. Claude Code invokes it with its permission-prompt payload (`tool_name`, `input`); the bridge forwards that to `/v1/bridge/approve`, the engine normalizes it (`normalizeBridgeApprovalArgs`): Bash `command` is tokenized into argv for policy classification, Write/Edit `file_path` outside the run worktree is flagged `outsideWorktree`; policy allows/denies immediately or creates a pending approval the bridge long-polls, and the tool returns `{behavior:"allow", updatedInput}` or `{behavior:"deny", message}`. **No `--dangerously-skip-permissions` / `bypassPermissions`.**
- Interactive mode: `claude --permission-mode default --append-system-prompt … --mcp-config … [--model] [--resume]` in a PTY; prompt written as plain text + CR (stream-json blobs are used only in managed mode).
- Parsing (stream-json): `system/init` → `session_handle`; `assistant` content text → `assistant_message`; `tool_use` → `tool_call`; `user.tool_result` → `tool_result`; `result` → `session_handle`, `usage` (input_tokens/output_tokens, `total_cost_usd` → reported cost) or `error` when `is_error`/subtype error.

### Hermes Agent (`hermes`) — `hermes` 0.22+

- Probe: `hermes --version`; `harnessPaths`: `~/.hermes`.
- Interactive PTY argv: `hermes --tui [-m <model>] [--provider <kind>] [--resume <handle>]`; provider kind mapping maps `openai-compatible` → `openai`. Provider env (OPENAI_API_KEY/BASE_URL or ANTHROPIC_*) is mapped from the provider profile like other adapters.
- **Never** uses `-z/--oneshot` or `--yolo` for gated runs: both auto-bypass Hermes approvals. It also avoids `--worktree` because OpenStudio owns worktrees. Structured/ACP mode (`hermes acp`) is a documented evaluation for a future iteration.
- Prompt + bridge instructions (including how to call the bridge CLI) are written as the initial PTY input. Structured events are not parsed (raw terminal is streamed by the engine); usage is recorded as unavailable/estimated unless reported through bridge extensions.
- Hermes has its own `hermes pause`; OpenStudio's halt is authoritative and kills the process tree regardless.

### Codex CLI (`codex`) — `codex-cli` 0.141+

- Probe: `codex --version`; `harnessPaths`: `~/.codex`.
- Managed argv: `codex exec --json --sandbox workspace-write --cd <worktree> [--model <m>] [<prompt + bridge instructions>]`; resume uses `codex exec --json … resume <handle>` (prompt omitted). Interactive: `codex --cd <worktree> [--model] [resume <handle>]` in a PTY with prompt as initial input.
- Parsing: `thread.started` → `session_handle`; `turn.completed` usage → `usage`; `item.completed` agent_message → `assistant_message`; `error`/`turn.failed` → `error`.
- `approvalBridge: 'none'` — Codex runs under its own `workspace-write` sandbox inside OpenStudio's outer T1 sandbox; native approval wiring is future work.

### DeepSeek Harness (`deepseek-harness`) — `dsh` 0.4.x (developer preview)

- Probe: `dsh --version` (override binary with `OPENSTUDIO_DSH_BIN`); `harnessPaths`: `~/.dsh`.
- Managed-only argv: `dsh headless --json --permission-mode workspace-write --approval-policy never [--add-dir <gitDir>] [--session-id <handle>] <contextPrompt + bridge instructions>`.
- Fail-closed: `--approval-policy never` rejects any tool call needing human approval rather than auto-approving it; no permission-bypass flags and never `danger-full-access`.
- Credentials: `DEEPSEEK_API_KEY` from the resolved provider secret only; no model selection flag (headless defaults to `deepseek-flash`; profile patch can change it).
- Parsing: NDJSON events — `session` → `session_handle`; `text` → `assistant_message`; `tool_call`/`tool_result` → matching events; `final` with `reason.kind === "completed"` → `completed`, otherwise `error`; `error` → `error`; everything else → `raw_output` (never dropped).
- Usage reporting is marked unavailable (`usageReporting: false`); token/cost accounting for autonomous runs is recorded by the Kovina Operations ledger from DeepSeek session data (estimated when provider usage is not exposed).

### Fixture (`fixture`) — dev/test only

Enabled only with `OPENSTUDIO_ENABLE_FIXTURE=1` (or `--fixture`). Behaviour chosen by `OPENSTUDIO_FIXTURE_BEHAVIOR`: `complete` (default), `commit`, `dirty`, `usage`, `usage_tokens_only`, `need_approval`, `fail`, `hang`, `sleep:<ms>`. It is a real node process using the real bridge, sandbox, worktree and ledger — but makes **no model calls**. Never enable in production.

## Writing an adapter

1. Create `src/adapters/<id>/src/index.ts` exporting `create<Name>Adapter(): AgentAdapter`.
2. Use helpers from `@openstudio/adapters-sdk`: `safeProbe`, `baseEnv`, `providerEnv`, `bridgeEnv`, `bridgeInstructions`, `mcpConfigJson`, `createJsonLineParser`.
3. Decorate `buildStart` argv with bridge access: Claude-style MCP servers get `mcpConfigJson(spec)` plus the approval tool; others get prompt/CLI instructions with `spec.bridgeCliPath`.
4. Never pass permission-bypass flags; add a unit test asserting the banned flags never appear in argv.
5. Declare `harnessPaths()` and `supportFiles()` accurately for the T1 sandbox.
6. Normalize stream output in `parseOutput`; put unknown JSON/text into `raw_output` (never drop silently). Emit `usage` only with real numbers; mark estimates as `estimated`.
7. Register the adapter in `src/daemon/src/main.ts` and `tests/fixtures/engine-harness.ts`; add it to `docs/Contracts.md`/settings UI capability display automatically (adapter list is dynamic).
8. Add unit tests for argv (managed/interactive/resume), parsing fixtures, and (if possible) an opt-in real probe test (`--version` only). Live model calls are never part of CI.
9. Update `src/adapters/sdk/src/index.ts` provider env mapping if the harness expects new provider env vars.
