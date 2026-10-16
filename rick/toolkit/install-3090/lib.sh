#!/usr/bin/env bash
# Shared helpers for the 3090-PC install scripts. Sourced, never run directly.
#
# Every script: needs --approved-by-checker (the checker reads the script first), supports --dry-run (prints, installs
# nothing), uses pinned versions only, refuses weight downloads over 5 GB without --michael-ok-weights, and ENDS with the
# dependency license scan: a flagged package stops the install and nothing gets switched on.
set -euo pipefail

DRY_RUN=0
APPROVED=0
WEIGHTS_OK=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --approved-by-checker) APPROVED=1 ;;
    --michael-ok-weights) WEIGHTS_OK=1 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

TOOLKIT_HOME="${RICK_TOOLKIT_HOME:-$HOME/.rick-toolkit}"
UV="${UV:-$TOOLKIT_HOME/bin/uv}"
TOOLKIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

say() { printf '[rick-install] %s\n' "$*"; }

# Print the command; run it unless --dry-run.
run() {
  say "+ $*"
  if [ "$DRY_RUN" -eq 0 ]; then "$@"; fi
}

require_approval() {
  if [ "$APPROVED" -ne 1 ] && [ "$DRY_RUN" -ne 1 ]; then
    echo "refusing: pass --approved-by-checker after the checker has reviewed this script (or --dry-run to see the plan)." >&2
    exit 3
  fi
}

require_gpu() {
  if [ "$DRY_RUN" -eq 1 ]; then say "(dry run: skipping the GPU check)"; return; fi
  command -v nvidia-smi >/dev/null && nvidia-smi -L | grep -q "GPU 0" || { echo "refusing: no NVIDIA GPU found (nvidia-smi)." >&2; exit 4; }
}

require_uv() {
  if [ "$DRY_RUN" -eq 1 ]; then say "uv: $UV (pinned 0.12.21 from PyPI, sha256 0083454d25479f1cd03547c8c98c235b4af92bd07f0e61c3eae5d1cbb0c1834c, see rick/toolkit/README.md)"; return; fi
  [ -x "$UV" ] || { echo "refusing: uv not found at $UV (install the pinned uv first, see rick/toolkit/README.md)." >&2; exit 5; }
}

# new_venv NAME PYTHON_VERSION
new_venv() {
  run "$UV" venv --python "$2" "$TOOLKIT_HOME/venvs/$1"
}

# pip_install VENV pkg==pin ...   (pins only: a bare name is refused)
pip_install() {
  local venv="$1"; shift
  for p in "$@"; do
    case "$p" in
      -*) ;;                       # flags such as --index-url
      http*) ;;                    # index URL values
      *==*) ;;
      *) echo "refusing unpinned package: $p" >&2; exit 6 ;;
    esac
  done
  run "$UV" pip install --python "$TOOLKIT_HOME/venvs/$venv/bin/python" "$@"
}

# weights_guard NAME SIZE_GB
weights_guard() {
  local name="$1" gb="$2"
  say "weights: $name about ${gb} GB"
  if [ "$gb" -gt 5 ] && [ "$WEIGHTS_OK" -ne 1 ]; then
    if [ "$DRY_RUN" -eq 1 ]; then say "(a real run would refuse here without --michael-ok-weights: over 5 GB needs Michael's OK)"; return; fi
    echo "refusing: $name is about ${gb} GB. Weights over 5 GB need Michael's OK: re-run with --michael-ok-weights once he has said yes." >&2
    exit 7
  fi
}

# license_scan VENV : the last step of every script. Prints the flagged packages and stops if there are any.
license_scan() {
  local venv="$1"
  say "license scan of venv '$venv' (metadata of every installed package)"
  if [ "$DRY_RUN" -eq 1 ]; then say "+ $TOOLKIT_HOME/venvs/$venv/bin/python -I $TOOLKIT_DIR/license_scan.py  (must print [])"; return; fi
  local out
  out="$("$TOOLKIT_HOME/venvs/$venv/bin/python" -I "$TOOLKIT_DIR/license_scan.py")"
  if [ "$out" != "[]" ]; then
    echo "LICENSE SCAN FLAGGED PACKAGES: $out" >&2
    echo "stopping: do not switch this engine on. Tell the checker and Michael." >&2
    exit 8
  fi
  say "license scan clean"
}
