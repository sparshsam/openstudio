# ADR 0002 — Loopback transport, pairing and session authentication

- **Status:** Accepted (2026-12-28)
- **Context:** The daemon controls processes and credentials on the operator's machine. Any local process or web page could otherwise drive it.
- **Decision:** Bind `127.0.0.1`/`::1` only, ephemeral port recorded in `runtime.json` (0600). Web UI pairs with a short-lived one-time code and receives an `HttpOnly; SameSite=Strict` session cookie (only its hash stored). CLI/Tauri use a device bearer token stored in the vault/keychain (or `OPENSTUDIO_DEVICE_TOKEN` for automation). Every request validates `Origin`/`Host` against a loopback allowlist; cookie-authenticated mutations require the `x-openstudio-csrf: 1` header; WebSocket handshakes require auth. No token is stored in `localStorage` or plaintext files.
- **Consequences:** No TLS needed on loopback (localhost is a secure context); remote exposure is not supported by design.
