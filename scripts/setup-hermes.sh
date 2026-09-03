#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SKILLS_DIR="$ROOT/.hermes/skills"
HERMES_HOME="${HERMES_HOME:-$HOME/.hermes}"

echo "==> Hermes Brain setup"
echo "    repo:    $ROOT"
echo "    skills:  $SKILLS_DIR"
echo "    hermes:  $HERMES_HOME"

if command -v hermes >/dev/null 2>&1; then
  echo "==> Hermes already on PATH: $(command -v hermes)"
  hermes --version 2>/dev/null || true
else
  echo "==> Hermes not found — installing CLI…"
  curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
  export PATH="$HOME/.local/bin:$PATH"
fi

if ! command -v hermes >/dev/null 2>&1; then
  echo "Hermes CLI not found on PATH after install."
  echo "Open a new shell, or add ~/.local/bin to PATH, then re-run."
  exit 1
fi

mkdir -p "$HERMES_HOME"
MODE="${1:-cloud}"

if [[ "$MODE" == "local" ]]; then
  SRC="$ROOT/hermes/config.local.yaml.example"
else
  SRC="$ROOT/hermes/config.cloud.yaml.example"
fi

TARGET="$HERMES_HOME/config.yaml"
TMP="$(mktemp)"
sed "s|/ABS/PATH/TO/hermes-brain|$ROOT|g" "$SRC" > "$TMP"

if [[ -f "$TARGET" ]]; then
  BACKUP="$TARGET.bak.$(date +%s)"
  cp "$TARGET" "$BACKUP"
  echo "==> Backed up existing config to $BACKUP"
fi

mv "$TMP" "$TARGET"
echo "==> Wrote $TARGET"

ENV_SRC="$ROOT/hermes/.env.example"
ENV_TARGET="$HERMES_HOME/.env"
if [[ ! -f "$ENV_TARGET" ]]; then
  cp "$ENV_SRC" "$ENV_TARGET"
  echo "==> Created $ENV_TARGET — add OLLAMA_API_KEY for cloud"
else
  echo "==> Keeping existing $ENV_TARGET"
fi

echo
echo "Cloud next steps (on this machine):"
echo "  1. Get a key: https://ollama.com/settings/keys"
echo "  2. Edit $ENV_TARGET — set OLLAMA_API_KEY=…"
echo "     keep OLLAMA_BASE_URL=https://ollama.com/v1"
echo "  3. hermes model   # pick Ollama Cloud + a :cloud model"
echo "  4. hermes chat"
echo
echo "Fast cloud models: qwen3.5:cloud | glm-5.1:cloud | minimax-m2.7:cloud | kimi-k2.5:cloud"
