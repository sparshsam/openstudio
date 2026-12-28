# Testing Strategy

See `docs/Testing.md` for the working guide. This note records the strategy choices.

- **Test the seams with real implementations.** The engine integration tests use real SQLite, real git worktrees, real `node-pty`/pipe processes, real `bwrap` sandbox and real HTTP to the bridge, with only the model provider replaced by the deterministic fixture adapter. This catches the failures unit tests miss: orphaned processes, signal-ignoring children, worktree/commit plumbing, sandbox mount mistakes, cookie/CSRF/origin auth, and bridge HTTP contracts.
- **Deterministic fixture agent instead of mocked model calls.** No test spends money or depends on network. The fixture adapter uses the exact same process/sandbox/bridge/worktree/ledger paths as real harnesses.
- **Fail-closed security tests are explicit negatives.** Unauthenticated, wrong origin/host, reused pairing code, missing CSRF, unauthenticated WebSocket, sandbox-unavailable without opt-in, approval deny path, halt auto-deny, budget pre-check refusal.
- **Real-harness tests are probe-only in automation.** Adapters are checked for `--version` and argv/behavior by unit tests; live model runs are manual/operator-validated because they require credentials and incur cost. This is stated honestly rather than faking a passing real-harness test.
- **Browser validation is a manual gate.** The UI is built and served in tests (CSP, assets, routes); an operator/agent browser session validates interaction, console cleanliness and visuals and records what was done in `docs/HISTORY.md`.
- **Keep tests fast and hermetic.** Temp dirs per test; stop grace shortened in tests via env; no reliance on the host's real data dir or repos.
