#!/usr/bin/env bash
# Development launcher: builds the web UI and starts the local daemon.
set -euo pipefail
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  echo "Usage: scripts/dev.sh"
  echo "Builds src/ui and starts the OpenStudio daemon with the fixture adapter enabled for local demos."
  exit 0
fi
cd "$(dirname "$0")/.."
npm run build -w @openstudio/ui
export OPENSTUDIO_ENABLE_FIXTURE="${OPENSTUDIO_ENABLE_FIXTURE:-1}"
exec node bin/openstudio.mjs start
