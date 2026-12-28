# OpenStudio Desktop (Tauri 2) — Scaffolding Only

This directory is **prepared, not implemented** (design §7). Nothing here is built by the default build or CI.

## Responsibilities when implemented (Phase 6)

- Load the built web UI (`src/ui/dist`) in a Tauri 2 webview.
- Supervise the local OpenStudio daemon: start it (bundled sidecar or system-installed `openstudio`), detect its `runtime.json`, stop it gracefully on app exit (prompt if runs are active / halt if requested).
- Read the device token from the OS keychain and pass it to the webview via the secure Tauri command bridge (never `localStorage`).
- Handle `openstudio://` deep links with an in-app confirmation that shows the target URL.
- Windows: DPI-aware title-bar/window icons (`GetDpiForWindow`, never hard-code 16×16 — see Kovina lesson).
- Packaging: Windows installer, macOS `.app` (notarization notes), Linux AppImage/deb as practical. On Windows, document that the daemon may run inside WSL2 as the primary topology; the shell can connect to it over WSL2 localhost forwarding.

## Contract

No engine code changes are required for the desktop shell: it is simply another client of `/v1` REST + WebSocket using the same pairing/session model as the browser.
