# Future Clients (scaffolding only — not implemented)

This document fulfils the design's prepared surface (`docs/superpowers/specs/2026-12-28-openstudio-design.md` §7). Nothing here is built in v0.1.0; `src/clients/README.md`, `src/visualization3d/README.md` and `src/desktop/README.md` are pointer scaffolds only.

## Client rule

Every future surface is a **pure client of the same `/v1` contracts** — never a fork of the engine:

- REST `/v1/*` (JSON), WebSocket `/v1/events` (event envelope `openstudio.event/1`, replay from `sinceSeq`, topic filters) and `/v1/terminals/:sessionId` (history, live chunks, input/resize frames).
- Auth: pairing code → HttpOnly session cookie for browsers; device bearer token for native clients (stored in the OS credential store, never `localStorage` or plaintext files).
- The local daemon binds loopback only (`127.0.0.1`/`::1`). A phone or remote device cannot reach it by default, and OpenStudio will never expose the daemon publicly without a separate, explicitly approved secure-tunnel design. No hosted backend or cloud sync exists.

## Mobile client (post-v1.0 scoping)

- Use cases: monitoring the floor/workstations, reading the Call sheet and approving/denying pending approvals, sending messages, viewing run summaries/logs/costs, managing budgets and halt/resume. No local daemon runs on the phone and no agent processes execute on it.
- Must reuse `@openstudio/contracts` schemas (JSON Schema) for payload validation and follow Kovina Mobile/Platform standards when a design is approved.
- Remote connectivity would require a new design + operator approval (e.g., user-initiated secure tunnel or companion bridge) with authentication, loopback-default preservation and explicit threat model; not part of v0.1.0 or the near-term roadmap.
- Reference note: `src/clients/README.md`.

## 3D office visualization (optional, post-v1.0)

- Another client consuming the same engine layout API (`GET/PUT /v1/layout` workstation positions/labels/zones) and live event stream; it must render only state backed by real events, never simulated activity.
- Renderer choice is deferred; no code exists. Reference note: `src/visualization3d/README.md`.

## Tauri 2 desktop shell (Phase 6 scaffold)

- Loads the built web UI (`src/ui/dist`); supervises a local daemon (bundled/installed sidecar or connects to a WSL2-hosted daemon on Windows); stores the device token in the OS keychain and passes it via the secure Tauri command bridge (never `localStorage`); handles `openstudio://` deep links with an in-app confirmation showing the target URL; graceful shutdown/halt prompt; DPI-aware Windows title-bar icons (`GetDpiForWindow`); packaging/notarization per platform standards.
- No engine changes required — the shell is another `/v1` client. Reference note: `src/desktop/README.md`.

## What must not change for future clients

- Security boundaries in `docs/Security.md` (loopback-only daemon, pairing/session auth, CSP, vault write-only, T0 disclosure/opt-in, sandbox tiers recorded per run).
- Approval requirements (human-only decisions; no bypass flags; fail-closed TTL/auto-deny).
- Contract versioning policy (`docs/Contracts.md`): additive within v1, breaking changes require `/v2`.
