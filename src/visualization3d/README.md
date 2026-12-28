# 3D Office Visualization — Scaffolding Only

Prepared, not implemented (design §7). Future 3D visualization is **another client**, never a fork of the engine.

It consumes the same `/v1` REST + WebSocket contracts:

- `GET /v1/layout` and `GET /v1/workspaces/{id}/layout` — workstation positions/zones, shared with the 2D Floor view.
- `WS /v1/events` — real agent/session/run state and progress.
- Never renders activity that is not backed by an event; no simulated motion.

Renderer choice is deliberately deferred; no code lives here yet.
