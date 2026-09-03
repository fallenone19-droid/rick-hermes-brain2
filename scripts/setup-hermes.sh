#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SKILLS_DIR="$ROOT/.hermes/skills"
HERMES_HOME="${HERMES_HOME:-$HOME/.hermes}"

echo "==> Hermes Brain setup"
echo "    repo:    $ROOT"
echo "    skills:  $SKILLS_DIR"
echo "    hermes:  $HERMES_HOME"

if ! command -v hermes >/dev/null 2>&1; then
  echo "==> Installing Hermes Agent CLI…"
  curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
  # shellcheck disable=SC1091
  if [[ -f "$HOME/.bashrc" ]]; then
    # install script usually puts hermes on PATH for new shells
    export PATH="$HOME/.local/bin:$PATH"
  fi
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
echo "Next:"
if [[ "$MODE" == "local" ]]; then
  echo "  1. ollama serve && ollama pull gemma4:31b"
  echo "  2. hermes chat"
else
  echo "  1. Put OLLAMA_API_KEY in $ENV_TARGET"
  echo "  2. hermes model   # pick Ollama Cloud + a cloud model"
  echo "  3. hermes chat"
fi
echo
echo "Cockpit UI: npm install && npm run dev"
