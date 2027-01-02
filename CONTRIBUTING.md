# Contributing to OpenStudio

Thanks for helping improve OpenStudio. The project is calm, local-first infrastructure — contributions are judged on correctness, readability and long-term maintainability.

## Getting set up

```bash
npm install
npm run typecheck
npm test
npm run build
```

Node.js >= 22 (LTS), npm workspaces. `scripts/doctor.sh` checks sandbox/keychain/agent-CLI availability on your machine.

## Ground rules

1. Read `CLAUDE.md`, the design document (`docs/superpowers/specs/2026-12-28-openstudio-design.md`) and the Kovina standards it references.
2. Respect package boundaries: `npm run boundaries` must pass. `engine` imports only `contracts` and its own ports; `ui` talks only through `/v1` contracts.
3. Tests are part of shipping. Add tests for every behavior change; run the full suite before opening a PR.
4. Never add telemetry, analytics, or a hosted dependency to the local daemon.
5. Never pass permission-bypass flags to agent harnesses (`--dangerously-skip-permissions`, Hermes `-z`/`--yolo` for gated work). Approvals fail closed.
6. Keep dependencies minimal; justify any new dependency in the PR.
7. Use branches `feat/…`, `fix/…`, `refactor/…`, `chore/…`, `docs/…`, `release/…`; commit messages follow Conventional Commits style.

## Pull requests

- Describe what changed and why; link the design section or issue.
- Include tests and note any manual validation performed (especially platform-specific behavior — never claim validation that did not happen).
- Update `CHANGELOG.md` under `[Unreleased]` for user-visible changes.
- Docs drift is a bug: update `docs/` when behavior or interfaces change.

## Code style

TypeScript strict, ESM, `tsx` for running sources. Prettier + ESLint are configured; run `npm run format` and `npm run lint`.

By contributing you agree your contributions are licensed under GPL-3.0-only.
