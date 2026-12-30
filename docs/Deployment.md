# Deployment

OpenStudio is local software. There is no hosted backend, no cloud database, no account system and no Vercel dependency for the local daemon. "Deployment" means installing the CLI/daemon on your machine, building the UI, and (optionally) publishing the static showcase website and preparing the future Tauri shell.

## Local installation

```bash
git clone <your-openstudio-remote> openstudio   # or use the existing local checkout
cd openstudio
npm install
npm run build                                  # typecheck + boundaries + web UI into src/ui/dist
sudo apt-get install -y bubblewrap             # Linux/WSL: for the T1 sandbox (recommended)
node bin/openstudio.mjs start --port 4477
```

Run `scripts/doctor.sh` for diagnostics (Node, git, sandbox tier, keychain, harness CLIs). Options:
- Link the CLI globally: `npm link` then `openstudio start`.
- Keep the daemon running under your process supervisor of choice (systemd user unit, tmux) — remember the daemon binds loopback only and holds a single-instance lock in the data dir.
- Production-like headless start (CLI/auto-login friendly):

```bash
OPENSTUDIO_VAULT_PASSPHRASE='…' node bin/openstudio.mjs start --port 4477
```

## Release process (Kovina Release Process)

Versioning is SemVer. This release is **v0.1.0** (Experimental), tagged locally at `0c909d0`; the repository currently has no remote configured, and nothing has been pushed or deployed. Before every release:

- [ ] `npm run typecheck` clean
- [ ] `npm run lint` clean (ESLint + layer boundaries)
- [ ] `npm run build` succeeds (UI bundle emitted)
- [ ] `npm test` all green (unit, contract, integration, UI serving)
- [ ] `CHANGELOG.md` updated under the new version with date
- [ ] `package.json` version (root; and `src/daemon/src/main.ts` `VERSION`) bumped consistently
- [ ] `README.md` reflects current state and screenshots are current/real
- [ ] `docs/` updated for any behavior/interface change
- [ ] Live browser smoke test (pair → workspace → agent → task → dispatch → terminal → ledger) with zero console errors
- [ ] `scripts/doctor.sh` output checked on the target platform(s)
- [ ] Local git tag created (`git tag vX.Y.Z`) and release notes drafted — **pushing tags/remotes and publishing externally require the operator's explicit instruction**
- [ ] Export a data backup if upgrading over an existing studio (import/migrations reviewed)

## Static showcase website (`web/`)

`web/` is a zero-JavaScript, zero-telemetry static site (Archetype B — Showcase/Companion per Website Standard) for a future `studio.kovina.org`. It contains no daemon connection, no credential forms and no analytics; CSP is declared in markup and via `_headers` (Cloudflare Pages) / `vercel.json` (Vercel static headers).

It is **not deployed automatically** and must never be given any connection to the local daemon. Preview locally:

```bash
python3 -m http.server 8080 --directory web
```

Publishing (operator decision; not performed by automation):

- **Cloudflare Pages (design's intended host, consistent with kovina.org):** create a Pages project with directory `web/`, no build command; `web/_headers` applies CSP/cache headers. Add `studio.kovina.org` as a custom domain (same Cloudflare zone pattern as the rest of Kovina).
- **Vercel (alternative static host):** `vercel deploy web --prod` with `web/vercel.json` supplying headers; no serverless functions, no env vars, no local service linkage. Remember the local orchestration service is and stays independent of Vercel; the Vercel integration inside OpenStudio is an optional user tool only.

Before publishing any site build: check every link 200, confirm no local API URL or credential field appears, confirm CSP header present, and confirm zero analytics/scripts.

## Tauri 2 desktop shell (future, scaffolded only)

`src/desktop/README.md` describes the shell responsibilities (load `src/ui/dist`, supervise a local daemon, keychain device token, `openstudio://` deep links with confirmation, DPI-aware Windows icons, packaging). It is intentionally not built in this release. When implemented:

- Keep all logic in the existing daemon/UI; the shell is a client using the same `/v1` contracts and pairing/session model.
- Windows default: connect to a WSL-hosted daemon when present; otherwise guide the user to install/run one.
- Sign/notarize installers per platform standards before distribution.

## Integrations vs hosting

- **GitHub / Vercel integrations** are optional, configured inside the local daemon with tokens stored in the vault; mutating actions require approvals. They are unrelated to how OpenStudio itself is distributed or hosted.
- No secrets belong in the repository, in `web/`, or in CI logs. CI uses only the default `GITHUB_TOKEN` for Actions.

## Release artifacts in this repository

- Source tree + build scripts; no committed build artifacts (`src/ui/dist` is generated; CI builds it before testing).
- Screenshots in `assets/screenshots/{dark,light}` and hero images in `assets/hero/` are real captures from the running app.
- Canonical icon master `assets/app-icon/icon-source.png` (1024×1024) + `assets/app-icon/derived/manifest.json` from `scripts/generate-icons.js`.
