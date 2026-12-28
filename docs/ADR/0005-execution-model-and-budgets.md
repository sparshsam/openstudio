# ADR 0005 — Execution model, completion signaling and budget enforcement

- **Status:** Accepted (2026-12-28)
- **Decision:**
  - An **Agent** is persistent identity; a **Session** is a long-lived conversation record storing the adapter resume handle; a **Run** is one task attempt = exactly one OS process tree in one worktree.
  - Sessions run in **Managed mode** (headless structured pipes) or **Interactive mode** (real PTY via node-pty). Managed terminal view labels itself "Process stream".
  - Agents report lifecycle via a scoped local **agent bridge** (MCP stdio server + CLI): `task_complete`, `request_input`, `propose_task`, `propose_knowledge`, `report_progress`; `approve` long-polls an engine approval (used by harness permission-prompt tools). Completion is never inferred from output heuristics; zero-exit without completion leaves the run `needs_attention` for explicit operator completion.
  - **Code flow:** dependent task worktrees branch from the latest completed dependency run's branch head (stacked branches); uncommitted work at exit → `needs_commit`; the only auto-commit is the explicit human-approved "Snapshot commit".
  - **Budgets:** guardrails with bounded overshoot (at most one in-flight turn). Hard breach interrupts/stops the run (`budget_stopped`), blocks further dispatch for the scope, and requires human budget raise/override — no SIGSTOP freezing. Strict zero-overshoot is out of scope; provider-side limits are recommended.
