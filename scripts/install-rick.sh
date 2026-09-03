#!/usr/bin/env bash
# Install Rick identity into the active Hermes home (macOS/Linux/WSL).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HERMES_HOME="${HERMES_HOME:-$HOME/.hermes}"

mkdir -p "$HERMES_HOME"
if [[ -f "$HERMES_HOME/SOUL.md" ]]; then
  cp "$HERMES_HOME/SOUL.md" "$HERMES_HOME/SOUL.md.bak.$(date +%s)"
  echo "Backed up existing SOUL.md"
fi

cp "$ROOT/rick/SOUL.md" "$HERMES_HOME/SOUL.md"
echo "Installed Rick → $HERMES_HOME/SOUL.md"
echo "Next: hermes model  # Ollama Cloud → qwen3.5:cloud"
echo "Then: hermes chat"
