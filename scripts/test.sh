#!/usr/bin/env bash
# Run the full test suite.
set -euo pipefail
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  echo "Usage: scripts/test.sh [vitest args...]"
  echo "Runs unit, contract and integration tests with Vitest."
  exit 0
fi
cd "$(dirname "$0")/.."
exec npx vitest run "$@"
