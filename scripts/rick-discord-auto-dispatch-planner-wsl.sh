#!/usr/bin/env bash
# Auto-dispatch planner runner for WSL (invoked from rick-discord-auto-dispatch-gates.ps1).
# Always exits 0. Writes a single RESULT JSON with stdout/stderr/exit/probe/decision.
# PowerShell must NOT parse multi-line wsl output as a string[] path list.
set -uo pipefail

WT="${1:?wake_worktree}"
REPO="${2:?canonical_repo}"
HERMES_HOME="${3:?hermes_home}"
export HERMES_HOME
export RICK_DISCORD_HUMAN_GATE_DIR="${RICK_DISCORD_HUMAN_GATE_DIR:-$HERMES_HOME/rick-discord-human-gates}"
export RICK_GATE_AUTO_DISPATCH_DIR="${RICK_GATE_AUTO_DISPATCH_DIR:-$HERMES_HOME/rick-gate-auto-dispatch}"
export RICK_GATE_AUTO_DISPATCH_CC_DIR="${RICK_GATE_AUTO_DISPATCH_CC_DIR:-$HERMES_HOME/rick-gate-auto-dispatch-reports}"
export LOCALAPPDATA="${LOCALAPPDATA:-$(dirname "$HERMES_HOME")}"

EVID="$HERMES_HOME/rick-gate-auto-dispatch-evidence"
mkdir -p "$EVID"
STAMP="$(date -u +%Y%m%d%H%M%S)-$$"
OUTF="$EVID/planner-stdout-$STAMP.txt"
ERRF="$EVID/planner-stderr-$STAMP.txt"
PROBEF="$EVID/planner-probe-$STAMP.txt"
EXITF="$EVID/planner-exit-$STAMP.txt"
RESULTF="$EVID/planner-result-$STAMP.json"
: >"$OUTF"
: >"$ERRF"
: >"$PROBEF"
echo -1 >"$EXITF"

probe() { printf '%s\n' "$1" | tee -a "$PROBEF" >/dev/null; }

write_result() {
  local decision_json="${1:-}"
  local blocker="${2:-}"
  local outcome="${3:-FAIL}"
  local exit_code
  exit_code="$(tr -d '[:space:]' <"$EXITF" 2>/dev/null || echo -1)"
  printf '%s' "$decision_json" >"$EVID/planner-decision-$STAMP.json.tmp"
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$RESULTF" "$outcome" "$blocker" "$exit_code" "$WT" "$REPO" \
      "$OUTF" "$ERRF" "$PROBEF" "$EVID/planner-decision-$STAMP.json.tmp" <<'PY'
import json, sys
result_path, outcome, blocker, exit_code, wt, repo, outf, errf, probef, decf = sys.argv[1:11]

def read_clip(path, n):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            s = f.read()
    except Exception:
        s = ""
    return s if len(s) <= n else s[:n]

dec_raw = read_clip(decf, 20000).strip()
decision = None
if dec_raw:
    try:
        decision = json.loads(dec_raw)
    except Exception as e:
        decision = {
            "ok": False,
            "action": "REPORT",
            "gate_id": None,
            "reason": "DECISION_JSON_PARSE_FAILED",
            "detail": str(e),
        }
body = {
    "schemaVersion": 1,
    "kind": "rick_gate_auto_dispatch_planner_result_v1",
    "outcome": outcome or "FAIL",
    "blocker": blocker or None,
    "planner_exit_code": int(exit_code or -1),
    "wake_worktree": wt,
    "canonical_repo": repo,
    "planner_mode": "SCRIPT_FILE_NOT_TSX_E",
    "planner_script": "scripts/rick-discord-auto-dispatch-planner.ts",
    "planner_stdout": read_clip(outf, 8000),
    "planner_stderr": read_clip(errf, 8000),
    "planner_probe": read_clip(probef, 4000),
    "stdout_file": outf,
    "stderr_file": errf,
    "probe_file": probef,
    "decision": decision,
}
with open(result_path, "w", encoding="utf-8", newline="\n") as f:
    json.dump(body, f, indent=2)
    f.write("\n")
print("RESULT_JSON_PATH=" + result_path)
PY
  else
    printf '%s\n' "RESULT_JSON_PATH=$RESULTF"
    printf '%s\n' "{\"schemaVersion\":1,\"kind\":\"rick_gate_auto_dispatch_planner_result_v1\",\"outcome\":\"$outcome\",\"blocker\":$( [ -n "$blocker" ] && printf '"%s"' "$blocker" || echo null),\"planner_exit_code\":$exit_code,\"wake_worktree\":\"$WT\",\"decision\":null}" >"$RESULTF"
  fi
}

probe "WT=$WT"
probe "REPO=$REPO"
probe "HERMES_HOME=$HERMES_HOME"

# Refresh wake worktree to current origin/main (post-merge tip may include planner).
git -C "$REPO" fetch -q origin main 2>>"$ERRF" || true
ORIGIN_MAIN="$(git -C "$REPO" rev-parse refs/remotes/origin/main 2>/dev/null | tr 'A-F' 'a-f' | tr -d '[:space:]' || true)"
probe "ORIGIN_MAIN=${ORIGIN_MAIN:-UNKNOWN}"
WT_HEAD=""
if [ -d "$WT" ]; then
  WT_HEAD="$(git -C "$WT" rev-parse HEAD 2>/dev/null | tr 'A-F' 'a-f' | tr -d '[:space:]' || true)"
fi
probe "WT_HEAD_BEFORE=${WT_HEAD:-MISSING}"
NEED_REFRESH=NO
if [ ! -d "$WT" ]; then NEED_REFRESH=YES; fi
if [ -n "$ORIGIN_MAIN" ] && [ "$WT_HEAD" != "$ORIGIN_MAIN" ]; then NEED_REFRESH=YES; fi
if [ ! -f "$WT/scripts/rick-discord-auto-dispatch-planner.ts" ]; then NEED_REFRESH=YES; fi
probe "WT_REFRESH=$NEED_REFRESH"
if [ "$NEED_REFRESH" = "YES" ] && [ -n "$ORIGIN_MAIN" ]; then
  # Hard wall: never rm/worktree-remove the canonical repo itself (WT must be
  # the wake worktree leaf .rick-controller-wake-run, not REPO=/workspace).
  WT_ABS="$(cd "$WT" 2>/dev/null && pwd -P || printf '%s' "$WT")"
  REPO_ABS="$(cd "$REPO" 2>/dev/null && pwd -P || printf '%s' "$REPO")"
  case "$WT_ABS" in
    */.rick-controller-wake-run) ;;
    *)
      echo "WORKTREE_REFRESH_REFUSED_UNSAFE_PATH wt=$WT_ABS repo=$REPO_ABS" >>"$ERRF"
      echo 2 >"$EXITF"
      write_result '{"ok":false,"action":"REPORT","gate_id":null,"reason":"WORKTREE_REFRESH_REFUSED_UNSAFE_PATH"}' "WORKTREE_REFRESH_REFUSED_UNSAFE_PATH" "FAIL"
      exit 0
      ;;
  esac
  if [ "$WT_ABS" = "$REPO_ABS" ]; then
    echo "WORKTREE_REFRESH_REFUSED_WT_EQ_REPO" >>"$ERRF"
    echo 2 >"$EXITF"
    write_result '{"ok":false,"action":"REPORT","gate_id":null,"reason":"WORKTREE_REFRESH_REFUSED_WT_EQ_REPO"}' "WORKTREE_REFRESH_REFUSED_WT_EQ_REPO" "FAIL"
    exit 0
  fi
  git -C "$REPO" worktree remove --force "$WT" 2>>"$ERRF" || rm -rf "$WT"
  if ! git -C "$REPO" -c advice.detachedHead=false worktree add --detach "$WT" "$ORIGIN_MAIN" 2>>"$ERRF"; then
    echo "WORKTREE_REFRESH_FAILED" >>"$ERRF"
    echo 2 >"$EXITF"
    write_result '{"ok":false,"action":"REPORT","gate_id":null,"reason":"WORKTREE_REFRESH_FAILED"}' "WORKTREE_REFRESH_FAILED" "FAIL"
    exit 0
  fi
  probe "WT_HEAD_AFTER=$(git -C "$WT" rev-parse HEAD 2>/dev/null | tr 'A-F' 'a-f' | tr -d '[:space:]' || echo MISSING)"
fi

probe "PLANNER_SCRIPT=$([ -f "$WT/scripts/rick-discord-auto-dispatch-planner.ts" ] && echo YES || echo NO)"
probe "TSX_IN_WT_BEFORE=$([ -f "$WT/node_modules/tsx/dist/cli.mjs" ] && echo YES || echo NO)"

# Re-link lockfile-hash deps cache (wake install). If missing, try npm ci once.
relink_or_install_deps() {
  if [ ! -f "$WT/package-lock.json" ]; then
    probe "LOCKFILE=MISSING"
    return 1
  fi
  local lock_hash deps
  lock_hash="$(sha256sum "$WT/package-lock.json" | awk '{print $1}')"
  deps="$REPO/.rick-wake-deps/$lock_hash"
  probe "DEPS_CACHE=$deps"
  if [ -f "$deps/node_modules/tsx/dist/cli.mjs" ]; then
    rm -rf "$WT/node_modules" 2>/dev/null || true
    ln -sfn "$deps/node_modules" "$WT/node_modules"
    probe "NODE_MODULES_RELINKED=YES"
    return 0
  fi
  probe "NODE_MODULES_RELINKED=NO"
  # Install into WT then cache (same contract as wake-once).
  local npm_bin="" node_bin=""
  for c in "${RICK_NPM_BIN:-}" /usr/bin/npm /usr/local/bin/npm; do
    if [ -n "$c" ] && [ -x "$c" ]; then npm_bin="$c"; break; fi
  done
  for c in "${RICK_NODE_BIN:-}" /usr/bin/node /usr/local/bin/node; do
    if [ -n "$c" ] && [ -x "$c" ]; then node_bin="$c"; break; fi
  done
  if [ -z "$npm_bin" ] && command -v npm >/dev/null 2>&1; then npm_bin="$(command -v npm)"; fi
  if [ -z "$node_bin" ] && command -v node >/dev/null 2>&1; then node_bin="$(command -v node)"; fi
  probe "NPM_BIN=${npm_bin:-MISSING}"
  if [ -z "$npm_bin" ] || [ -z "$node_bin" ]; then
    return 1
  fi
  probe "DEPS_NPM_CI=START"
  if ( cd "$WT" && env -u NODE_ENV "$npm_bin" ci --no-fund --no-audit ) >>"$ERRF" 2>&1; then
    mkdir -p "$deps"
    rm -rf "$deps/node_modules" 2>/dev/null || true
    if [ -d "$WT/node_modules" ]; then
      mv "$WT/node_modules" "$deps/node_modules"
      ln -sfn "$deps/node_modules" "$WT/node_modules"
      probe "DEPS_NPM_CI=PASS"
      return 0
    fi
  fi
  probe "DEPS_NPM_CI=FAIL"
  return 1
}

if [ ! -f "$WT/node_modules/tsx/dist/cli.mjs" ]; then
  relink_or_install_deps || true
fi
probe "TSX_IN_WT_AFTER=$([ -f "$WT/node_modules/tsx/dist/cli.mjs" ] && echo YES || echo NO)"

if ! cd "$WT"; then
  echo "CD_WORKTREE_FAILED" >>"$ERRF"
  echo 91 >"$EXITF"
  write_result '{"ok":false,"action":"REPORT","gate_id":null,"reason":"CD_WORKTREE_FAILED"}' "CD_WORKTREE_FAILED" "FAIL"
  exit 0
fi

NODE_BIN=""
for c in "${RICK_NODE_BIN:-}" /usr/bin/node /usr/local/bin/node; do
  if [ -n "$c" ] && [ -x "$c" ]; then NODE_BIN="$c"; break; fi
done
if [ -z "$NODE_BIN" ]; then
  for c in "$HOME"/.nvm/versions/node/*/bin/node; do
    if [ -x "$c" ]; then NODE_BIN="$c"; break; fi
  done
fi
if [ -z "$NODE_BIN" ] && command -v node >/dev/null 2>&1; then NODE_BIN="$(command -v node)"; fi
probe "NODE_BIN=${NODE_BIN:-MISSING}"
if [ -z "$NODE_BIN" ] || [ ! -x "$NODE_BIN" ]; then
  echo "NODE_RUNTIME_MISSING" >>"$ERRF"
  echo 2 >"$EXITF"
  write_result '{"ok":false,"action":"REPORT","gate_id":null,"reason":"NODE_RUNTIME_MISSING"}' "NODE_RUNTIME_MISSING" "FAIL"
  exit 0
fi

TSX_ENTRY=""
for c in \
  "$WT/node_modules/tsx/dist/cli.mjs" \
  "$WT/node_modules/tsx/dist/cli.js" \
  "$WT/node_modules/.bin/tsx"; do
  if [ -f "$c" ] || [ -x "$c" ]; then TSX_ENTRY="$c"; break; fi
done
probe "TSX_ENTRY=${TSX_ENTRY:-MISSING}"
if [ -z "$TSX_ENTRY" ]; then
  echo "TSX_NOT_IN_WAKE_WORKTREE after relink/npm ci" >>"$ERRF"
  echo 2 >"$EXITF"
  write_result '{"ok":false,"action":"REPORT","gate_id":null,"reason":"TSX_NOT_IN_WAKE_WORKTREE"}' "TSX_NOT_IN_WAKE_WORKTREE" "FAIL"
  exit 0
fi

PLANNER="$WT/scripts/rick-discord-auto-dispatch-planner.ts"
if [ ! -f "$PLANNER" ]; then
  echo "PLANNER_SCRIPT_MISSING path=$PLANNER" >>"$ERRF"
  echo 2 >"$EXITF"
  write_result '{"ok":false,"action":"REPORT","gate_id":null,"reason":"PLANNER_SCRIPT_MISSING"}' "PLANNER_SCRIPT_MISSING" "FAIL"
  exit 0
fi
probe "PLANNER_PATH=$PLANNER"
probe "PLANNER_MODE=SCRIPT_FILE_NOT_TSX_E"

set +e
if [[ "$TSX_ENTRY" == *.mjs ]] || [[ "$TSX_ENTRY" == *.js ]]; then
  "$NODE_BIN" "$TSX_ENTRY" "$PLANNER" >"$OUTF" 2>"$ERRF"
else
  "$TSX_ENTRY" "$PLANNER" >"$OUTF" 2>"$ERRF"
fi
EC=$?
set -e
echo "$EC" >"$EXITF"
probe "PLANNER_EXIT=$EC"

# Extract last JSON object line from stdout.
DECISION=""
while IFS= read -r line || [ -n "$line" ]; do
  t="$(printf '%s' "$line" | tr -d '\r')"
  case "$t" in
    \{*\}) DECISION="$t" ;;
  esac
done <"$OUTF"

if [ -z "$DECISION" ]; then
  # Still record full stderr/stdout — prior PLANNER_JSON_MISSING had empty capture.
  DECISION="$(printf '{"ok":false,"action":"REPORT","gate_id":null,"reason":"PLANNER_JSON_MISSING","detail":"exit=%s stdout had no JSON object line"}' "$EC")"
  write_result "$DECISION" "PLANNER_JSON_MISSING" "FAIL"
  exit 0
fi

write_result "$DECISION" "" "OK"
exit 0
