# Contributing (Developer Guide)

See the root `CONTRIBUTING.md` for the short version. This document covers repository mechanics.

## Workspace layout

npm workspaces under `src/`:
- `contracts` → types/schemas/OpenAPI (no internal deps)
- `engine` → domain + services + ports (imports only `contracts`)
- infrastructure: `persistence`, `vault`, `process-host`, `git-workspace`, `adapters/*`, `bridge`, `integrations/*`, `transport`, `daemon`, `cli`
- clients: `ui-kit`, `ui`

The dependency rule is enforced by `node scripts/check-boundaries.mjs` (run via `npm run boundaries` or `npm run lint`). If you need a new allowed edge, change the design first and update the script deliberately.

## Branches & commits

- Branch names: `feat/…`, `fix/…`, `refactor/…`, `chore/…`, `docs/…`, `release/…`.
- Commits: conventional style (`feat(engine): …`, `fix(process-host): …`).
- Never commit secrets, `.env` files, databases or build output.

## Testing

Run `npm test` (Vitest). Tests live at the repository root under `tests/{unit,contract,integration,e2e}` mirroring packages — not inside package `src/`. See `docs/Testing.md`.
