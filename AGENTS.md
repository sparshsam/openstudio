# OpenStudio — Agent Operating Notes

`CLAUDE.md` is the single source of truth for project context, architecture and rules. Read it first.

- Design authority: `docs/superpowers/specs/2026-12-28-openstudio-design.md`
- Implementation plan: `docs/superpowers/plans/2026-12-28-openstudio-implementation.md`
- Kovina standards: https://github.com/sparshsam/kovina/tree/main/standards (v1.2.0)

Key invariants for every agent session:
1. Layer boundaries are enforced by `scripts/check-boundaries.mjs`.
2. Tests are part of shipping; run `npm test` and `npm run typecheck` before claiming done.
3. Never add telemetry, never bind the daemon publicly, never pass permission-bypass flags to harnesses.
4. Prefer boring, minimal dependencies; every new dependency is a risk.
