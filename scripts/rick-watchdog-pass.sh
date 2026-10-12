#!/bin/bash
# One watchdog pass. No npx. No prompts. Each step has a hard limit and stdin is closed.
set -u
export CI=1
export GIT_TERMINAL_PROMPT=0
export npm_config_yes=false
REPO="${RICK_LOOP_DOCTOR_REPO:-/home/omni/rick-dev}"
TSX="$REPO/node_modules/.bin/tsx"
RUN="$REPO"
if git -C "$REPO" rev-parse --verify origin/main >/dev/null 2>&1; then
  git -C "$REPO" fetch origin main --quiet || true
  RUN=/tmp/rick-loop-scheduled
  git -C "$REPO" worktree remove --force "$RUN" >/dev/null 2>&1 || true
  rm -rf "$RUN"
  if git -C "$REPO" worktree add --detach "$RUN" origin/main >/dev/null 2>&1; then
    echo "DOCTOR_TREE=origin/main"
  else
    RUN="$REPO"
  fi
fi
MIRROR="${HERMES_HOME:-/mnt/c/Users/falle/AppData/Local/hermes}/rick-linux-mirror"
LOCK="${RICK_WATCHDOG_LOCK:-/tmp/rick-watchdog.lock}"
mkdir -p "$MIRROR" "$(dirname "$LOCK")"
exec 9>"$LOCK"
if ! flock -w 1 9; then
  echo "WATCHDOG_LOCK=BUSY"
  exit 0
fi

PASS_ID="$(date -u +%Y%m%dT%H%M%SZ)-$$"
START=$(date +%s)
STEPS=""
RESULT="PASS"

run_step() {
  local name="$1" limit="$2"
  shift 2
  local began=$(date +%s)
  echo "STEP_START=$name"
  set +e
  timeout --kill-after=30s "$limit" "$@" </dev/null
  local ec=$?
  set -e
  local ms=$(( ($(date +%s) - began) * 1000 ))
  local step_result="PASS"
  if [ "$ec" -eq 124 ] || [ "$ec" -eq 137 ]; then
    step_result="TIMEOUT"
    RESULT="FAIL"
    echo "STEP_TIMEOUT=$name"
  elif [ "$ec" -ne 0 ]; then
    step_result="FAIL"
    RESULT="FAIL"
    echo "STEP_FAIL=$name exit=$ec"
  else
    echo "STEP_OK=$name"
  fi
  STEPS="${STEPS}{\"name\":\"${name}\",\"ms\":${ms},\"result\":\"${step_result}\"},"
}

if [ ! -x "$TSX" ]; then
  echo "MISSING_DEP=tsx"
  RESULT="FAIL"
  STEPS='{"name":"tsx","ms":0,"result":"MISSING_DEP"},'
else
  if [ ! -e "$RUN/node_modules" ]; then
    ln -s "$REPO/node_modules" "$RUN/node_modules"
  fi
  # Task Scheduler starts in C:\Windows\System32. Run from the doctor tree and pin its root.
  cd "$RUN" || { echo "DOCTOR_TREE_CD_FAILED=$RUN"; exit 1; }
  export RICK_REPO_ROOT="$RUN"
  # The PC has no global git identity. The loop's own rebases and commits use this one.
  export GIT_AUTHOR_NAME="Rick Loop" GIT_AUTHOR_EMAIL="rick-loop@local"
  export GIT_COMMITTER_NAME="Rick Loop" GIT_COMMITTER_EMAIL="rick-loop@local"
  ERR="$(dirname "$LOCK")/rick-doctor-pass.err"
  run_step doctor 240 "$TSX" --tsconfig "$RUN/tsconfig.json" "$RUN/scripts/rick-loop-doctor.mts" 2>"$ERR" || true
fi

LOGDIR="${HERMES_HOME:-/mnt/c/Users/falle/AppData/Local/hermes}/rick-loop-doctor"
mkdir -p "$LOGDIR"
if [ "$RESULT" != "PASS" ]; then
  line=$(grep -m1 -E 'Error:|Cannot find module|MISSING_DEP' "${ERR:-/dev/null}" 2>/dev/null || true)
  line=${line:-"doctor step failed"}
  echo "LOOP_DOCTOR_ONCE=FAIL doctor $line"
  n=0
  if [ -f "$LOGDIR/fail-streak" ]; then n=$(cat "$LOGDIR/fail-streak"); fi
  n=$((n + 1))
  echo "$n" > "$LOGDIR/fail-streak"
  if [ "$n" -ge 2 ]; then
    node --input-type=module -e 'import { publishNtfy } from "/home/omni/rick-dev/scripts/ntfy-push.mjs"; const message = process.argv[1]; const result = await publishNtfy({ title: "Rick alert", message, priority: "urgent", actions: [], actionsHeader: "" }, process.env); console.log(result.ok ? "NTFY_ALERT=SENT" : "NTFY_ALERT=SKIP");' "Rick alert: the loop doctor failed ${n} passes. ${line}" </dev/null || true
  fi
else
  rm -f "$LOGDIR/fail-streak"
  echo "LOOP_DOCTOR_ONCE=DONE"
fi

WRITTEN="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
STEPS="${STEPS%,}"
cat > "$MIRROR/HEARTBEAT.json" <<EOF
{"written_at":"${WRITTEN}","pass_id":"${PASS_ID}","result":"${RESULT}","steps":[${STEPS}]}
EOF
echo "HEARTBEAT=$RESULT pass=$PASS_ID"
if [ "$RESULT" = "PASS" ]; then
  exit 0
fi
exit 1
