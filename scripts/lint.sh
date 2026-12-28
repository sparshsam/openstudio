#!/usr/bin/env bash
# Lint + architectural boundary check.
set -euo pipefail
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  echo "Usage: scripts/lint.sh"
  echo "Runs ESLint across sources and tests, then checks package import boundaries."
  exit 0
fi
cd "$(dirname "$0")/.."
npx eslint src tests scripts bin
node scripts/check-boundaries.mjs
