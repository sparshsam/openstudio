# ADR 0003 — Contracts and versioning

- **Status:** Accepted (2026-12-28)
- **Decision:** `@openstudio/contracts` is the single source of truth: TypeBox schemas compile to JSON Schema for entities, adapter events and the event envelope (`{contract:"openstudio.event/1", seq, ts, type, data}`); REST is `/v1` documented in `src/contracts/openapi/openstudio-v1.yaml`. Additive optional fields are allowed within v1; breaking changes require `/v2` with a parallel-period plan. Every state change is persisted with its event in one transaction, and events carry monotonic `seq` for replay.
- **Consequences:** Rust/Python/mobile clients can validate payloads without TypeScript; contract tests guard schema and route compliance.
