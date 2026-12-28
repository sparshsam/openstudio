# Platforms

OpenStudio targets one operator machine at a time. The daemon runs natively on the host OS; WSL2 is a first-class Linux environment.

## Support matrix

| Platform | Status | Sandbox | PTY / process host | Vault keychain | Notes |
|---|---|---|---|---|---|
| **Linux (native)** | Supported, primary dev | **T1 `linux-namespaces`** via `bwrap` (default on) | `node-pty` + POSIX process groups | Secret Service (`secret-tool`) when a session bus exists, else passphrase | Full test suite runs here. |
| **WSL2 (Ubuntu etc.)** | Supported, operator's primary topology for 0.x | **T1** if `bwrap` installed in the distro | Linux PTY inside WSL | Secret Service usually unavailable → **passphrase** expected (documented warning) | Keep repos/worktrees inside the WSL filesystem (not `/mnt/c`) for speed and correct path semantics. Windows browser reaches `http://127.0.0.1:<port>` via WSL2 localhost forwarding. |
| **Windows (native)** | Built for and compiled/tested in CI; real-agent validation pending | **T0** — AppContainer/Job Object FS boundary not implemented; explicit opt-in required | `node-pty` ConPTY; `taskkill /T /F` for tree kill; no SIGINT/SIGTERM semantics | Passphrase fallback (Windows Credential Manager integration not implemented) | Paths use `path.win32` where relevant; worktree branch names avoid reserved names; ProcessRecord orphan sweep uses `isAlive`+`taskkill`. |
| **macOS** | Design-supported, not yet validated on hardware | **T0** — `sandbox-exec` tier not implemented; explicit opt-in required | `node-pty` + POSIX process groups | Keychain via `security` CLI | CI compiles/tests (matrix). Do not claim validation until run on a Mac. |

Nothing in the local daemon depends on Vercel or any cloud host. The hosted showcase site (`web/`) is static and never connects to a daemon.

## Runtime baseline

- Node.js >= 22 (developed on v26.3.0, npm 11). `node:sqlite` is built in and used directly (no native SQLite dependency).
- `node-pty` is native and built during `npm install`; npm 11's `allowScripts` must approve `node-pty` and `esbuild` (already configured in `package.json`). If scripts were skipped: `npm rebuild node-pty esbuild`.
- git on PATH (worktrees, status, snapshot commits). OpenStudio never invokes a shell for git — argv arrays only.

## Sandbox tiers

| Tier | Enforcement | Where |
|---|---|---|
| `linux-namespaces` | bubblewrap user namespaces; see `docs/Security.md` mount list | Linux, WSL2 with `bwrap` usable |
| `none` | Harness-cooperative policy/approval gates only. Requires explicit per-workspace/agent opt-in; recorded as an approved `sandbox_opt_in` approval + event; shown in UI | Windows native, macOS, Linux/WSL without usable `bwrap` |

`scripts/doctor.sh` and `GET /v1/state` report the detected tier and reason. The engine blocks runs with `sandbox_unavailable` when T1 is unavailable and no opt-in exists.

### WSL2 notes

- Install bubblewrap inside the distro: `sudo apt-get update && sudo apt-get install -y bubblewrap`; verify with `scripts/doctor.sh` (runs a real `bwrap` probe).
- The daemon's data dir defaults to `~/.local/share/openstudio` inside WSL; the browser on Windows uses `http://127.0.0.1:<port>` and stays paired via the cookie stored in the browser (session hashes live in the WSL SQLite DB).
- Because WSL typically has no Secret Service, start the daemon with `OPENSTUDIO_VAULT_PASSPHRASE` set (or unlock in Settings after pairing). The CLI reads the device token from the vault using the same env var; alternatively export `OPENSTUDIO_DEVICE_TOKEN`.
- Worktrees live under the data dir inside ext4; the repository's `.git` is bind-mounted read-write into the sandbox so commits work; the rest of `/home` is not visible except read-only bind mounts of the Node installation directory and the harness executable's real directory (so CLIs installed under `$HOME` via nvm/volta/local bin can run).

### Windows native notes

- PTY via ConPTY through `node-pty`. Tree kill uses `taskkill /PID <pid> /T /F`; POSIX signals map to forced termination.
- Data dir defaults to `%LOCALAPPDATA%\OpenStudio`.
- T0 mode is enforced: runs require explicit opt-in until a native sandbox tier ships.
- Future desktop shell (Tauri 2) should default to connecting to a WSL-hosted daemon when one is running (documented in `src/desktop/README.md`).

### macOS notes

- Keychain storage uses `security find-generic-password` / `add-generic-password`; data dir is `~/Library/Application Support/OpenStudio`.
- Sandbox tier not implemented (T0 opt-in). `sandbox-exec` profile is the intended future tier.
- Validation on real macOS hardware is pending; CI compiles and runs the suite.

## Cross-platform code conventions

- No shell interpolation anywhere in engine/process-host/git code; `argv` arrays only.
- Paths: Node `path` per host for filesystem operations; sandbox uses POSIX paths (T1 is Linux-only).
- Signals: POSIX signal names are used in records/events; on Windows `SIGKILL` maps to forced process termination.
- Branch names use `openstudio/<slug>-<id>` with lowercase ASCII slugs only.
- File permissions (`0600`/`0700`) are applied on POSIX; Windows inherits user-profile ACLs.
- CRLF is tolerated in terminal output (`convertEol` in xterm; line splitting trims `\r`).

## Manual validation checklist (per platform, per release)

- [ ] `node bin/openstudio.mjs start --fixture` prints URL, pairing code, sandbox tier, vault state
- [ ] Pair in browser; UI loads with zero console errors (CSP clean)
- [ ] Register a repo; create an agent; create and dispatch a task; verify run completes in its own worktree branch (fixture behavior `commit`)
- [ ] Live terminal shows process output; sending a message to an interactive session works (`echo-agent` or real harness)
- [ ] Stop a hung run (`hang` behavior) — process tree dies, run shows cancelled
- [ ] Global halt kills hung process tree, auto-denies pending approval, blocks dispatch; resume works
- [ ] Kill daemon hard (`SIGKILL`/Task Manager) mid-run → restart → run interrupted, orphan killed, nothing auto-restarts
- [ ] Vault: set/unlock wrong/right passphrase; keychain path when available
- [ ] Export/import round trip
- [ ] Real harness probe shows installed version (`openstudio adapters` or Settings → Adapters)
- [ ] (Operator opt-in) one real harness run on a scratch repo with provider credentials

Recorded results: see `docs/HISTORY.md`. Validation in this release was performed on **Linux/WSL** only; Windows-native and macOS runs are pending real hardware. The CI matrix is configured for all three platforms but has not been observed green on macOS/Windows yet.
