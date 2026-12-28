#!/usr/bin/env bash
# Production build + verification for OpenStudio.
set -euo pipefail
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  echo "Usage: scripts/build.sh"
  echo "Typechecks all packages, checks layer boundaries, and builds the web UI into src/ui/dist."
  exit 0
fi
cd "$(dirname "$0")/.."
echo "==> Typecheck"
npm run typecheck
echo "==> Layer boundaries"
node scripts/check-boundaries.mjs
echo "==> Build web UI"
npm run build -w @openstudio/ui
echo "==> Build complete"
