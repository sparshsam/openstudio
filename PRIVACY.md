# Privacy Policy

OpenStudio is local-first software. OpenStudio does not collect, transmit, sell or share your data.

## What OpenStudio stores (on your machine only)

- **Engine data:** workspaces, agents, tasks, runs, sessions, approvals, policies, budgets, ledger entries, knowledge entries, settings and event logs — stored in a local SQLite database under your OS application-data directory (`~/.local/share/openstudio` on Linux/WSL, `~/Library/Application Support/OpenStudio` on macOS, `%LOCALAPPDATA%\OpenStudio` on Windows).
- **Terminal output and logs:** stored locally for the visible history and active sessions, subject to retention settings.
- **Secrets (API keys, tokens):** encrypted at rest with AES-256-GCM; the master key is stored in your operating system's credential store where available, otherwise derived from a passphrase you set. Secrets are never written to logs, events or exports.
- **Local server state:** a port/process file in the data directory for the local daemon.

## Encryption at rest

- Secrets vault: application-level encrypted.
- Database, event log, knowledge and terminal history: stored in plaintext locally and protected by your operating system's full-disk encryption (BitLocker, FileVault, LUKS). We recommend keeping full-disk encryption enabled.

## Network activity

- OpenStudio collects **no telemetry, analytics, crash reports or usage data** — not even opt-in.
- The local daemon binds only to loopback (`127.0.0.1` / `::1`) and is never exposed to the network by itself.
- Outbound connections happen only when you configure them:
  - **Agent harnesses** (Claude Code, Hermes, Codex) connect to the model providers you configure. Those providers' privacy policies apply to what you send them.
  - **Optional integrations** (GitHub, Vercel) contact their official APIs using tokens you supply, only for actions you request or approve.
- The OpenStudio showcase website (`studio.kovina.org`) is static and never connects to your local daemon; it contains no analytics or credential forms.

## Your control

- Export all user data as portable JSON (`Settings → Export` or `openstudio export`).
- Import an export into a fresh installation.
- Delete your data by removing the data directory after stopping the daemon.

## Third parties

OpenStudio does not operate any server that receives your data. When you use an AI model provider through a harness, that provider processes the prompts and files you send according to its own terms.

## Contact

Questions: open an issue at https://github.com/sparshsam/openstudio/issues.
