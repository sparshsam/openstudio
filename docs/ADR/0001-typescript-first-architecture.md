# ADR 0001 — TypeScript-first architecture with runtime-independent contracts

- **Status:** Accepted (2026-12-28)
- **Context:** OpenStudio must orchestrate agent CLIs and provide a web UI quickly, while keeping the option to migrate components (e.g. process host, scheduler) to Rust later.
- **Decision:** Node/TypeScript monorepo (`src/*` npm workspaces). Engine is hexagonal: domain + services depend only on ports and on `src/contracts`, which holds JSON-Schema (TypeBox) types and an OpenAPI v1 document. Infrastructure packages implement ports. Clients use only `/v1` REST + WS.
- **Consequences:** One language across engine, adapters and UI; clear seams (ports, SQLite schema, contracts, adapter wire protocol) for a Rust migration; Node memory footprint accepted for now.
