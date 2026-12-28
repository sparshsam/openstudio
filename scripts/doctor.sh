#!/usr/bin/env bash
# Environment diagnostic for OpenStudio.
set -euo pipefail
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  echo "Usage: scripts/doctor.sh"
  echo "Prints Node, platform, sandbox, keychain and agent-CLI availability."
  exit 0
fi
cd "$(dirname "$0")/.."
echo "Node:        $(node --version)"
echo "npm:         $(npm --version)"
echo "git:         $(git --version)"
echo "Platform:    $(uname -srm)"
if command -v bwrap >/dev/null 2>&1; then
  if bwrap --ro-bind / / --dev /dev --proc /proc --tmpfs /tmp --die-with-parent /bin/true 2>/dev/null; then
    echo "Sandbox:     linux-namespaces available (bwrap $(command -v bwrap))"
  else
    echo "Sandbox:     bwrap present but unusable here — runs require explicit unsandboxed opt-in"
  fi
else
  echo "Sandbox:     bwrap not found — Linux/WSL runs require explicit unsandboxed opt-in"
fi
if command -v secret-tool >/dev/null 2>&1; then echo "Keychain:    secret-tool present (Linux Secret Service; may be locked in WSL)"; else echo "Keychain:    no secret-tool; vault will use passphrase"; fi
for cli in claude hermes codex; do
  if command -v "$cli" >/dev/null 2>&1; then echo "Agent CLI:   $cli $(timeout 5 "$cli" --version 2>&1 | head -1)"; else echo "Agent CLI:   $cli not installed"; fi
done
