#!/bin/bash
# One watchdog pass. No npx. No prompts. Each step has a hard limit and stdin is closed.
set -u
export CI=1
export GIT_TERMINAL_PROMPT=0
export npm_config_yes=false
# A stalled git transfer gives up by itself instead of waiting forever.
export GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=45
# Time limits (seconds) for the steps of one pass. The defaults add up to less than the wrapper's 240 s kill.
FETCH_LIMIT="${RICK_PASS_FETCH_TIMEOUT_SEC:-40}"
TREE_LIMIT="${RICK_PASS_WORKTREE_TIMEOUT_SEC:-15}"
DOCTOR_LIMIT="${RICK_PASS_DOCTOR_TIMEOUT_SEC:-150}"
# Take the lock FIRST, atomically (flock -n on one file), before touching any state:
# the worktree reset below must never run under a second pass.
LOCK="${RICK_WATCHDOG_LOCK:-/tmp/rick-watchdog.lock}"
LOCK_STALE_MIN="${RICK_WATCHDOG_LOCK_STALE_MIN:-15}"
HERMES_DIR="${HERMES_HOME:-/mnt/c/Users/falle/AppData/Local/hermes}"
mkdir -p "$(dirname "$LOCK")"

log_line() {
  mkdir -p "$HERMES_DIR/rick-loop-doctor" 2>/dev/null || true
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)" "$1" >> "$HERMES_DIR/rick-loop-doctor/LOG.txt" 2>/dev/null || true
}

skip_busy() {
  echo "WATCHDOG_LOCK=BUSY"
  log_line "Another pass is running, skipped"
  # The Command Center sets RICK_WATCHDOG_BUSY_EXIT=75 to tell "busy" from a started pass.
  exit "${RICK_WATCHDOG_BUSY_EXIT:-0}"
}

# The holder is stale when its PID is dead (a child that outlived it may still hold the
# old file) or the lock is older than LOCK_STALE_MIN. Clearing is serialized on LOCK.reclaim
# and re-checked under it, so two passes cannot both clear and both run.
try_clear_stale() {
  local seen_pid seen_at
  read -r seen_pid seen_at < "$LOCK.meta" 2>/dev/null || return 1
  [ -n "${seen_pid:-}" ] && [ -n "${seen_at:-}" ] || return 1
  local stale=0
  kill -0 "$seen_pid" 2>/dev/null || stale=1
  [ $(( $(date +%s) - seen_at )) -gt $(( LOCK_STALE_MIN * 60 )) ] && stale=1
  [ "$stale" = 1 ] || return 1
  (
    exec 8>"$LOCK.reclaim"
    flock -w 5 8 || exit 1
    local now_pid now_at
    read -r now_pid now_at < "$LOCK.meta" 2>/dev/null || exit 1
    [ "$now_pid" = "$seen_pid" ] && [ "$now_at" = "$seen_at" ] || exit 1
    rm -f "$LOCK"
    exec 9>"$LOCK"
    flock -n 9 || exit 1
    printf '%s %s\n' "$$" "$(date +%s)" > "$LOCK.meta"
    exit 0
  ) || return 1
  return 0
}

exec 9>"$LOCK"
if flock -n 9; then
  printf '%s %s\n' "$$" "$(date +%s)" > "$LOCK.meta"
elif try_clear_stale; then
  log_line "Cleared a stale pass lock"
  # The subshell held the new file; take it for this process.
  exec 9>"$LOCK"
  flock -n 9 || skip_busy
  printf '%s %s\n' "$$" "$(date +%s)" > "$LOCK.meta"
else
  skip_busy
fi

REPO="${RICK_LOOP_DOCTOR_REPO:-/home/omni/rick-dev}"
TSX="$REPO/node_modules/.bin/tsx"
RUN="$REPO"
if git -C "$REPO" rev-parse --verify origin/main >/dev/null 2>&1; then
  # Every outside call has a limit: a hung fetch used to hold the lock and freeze the pass.
  timeout --kill-after=5s "${FETCH_LIMIT}s" git -C "$REPO" fetch origin main --quiet || echo "FETCH_SKIPPED=origin main (timed out or failed)"
  RUN=/tmp/rick-loop-scheduled
  timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" worktree remove --force "$RUN" >/dev/null 2>&1 || true
  rm -rf "$RUN"
  if timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" worktree add --detach "$RUN" origin/main >/dev/null 2>&1; then
    # One pass once found control-center/lib/roadmap-order.js missing from this fresh tree. A tracked file that is
    # not on disk means the checkout is incomplete: restore it from git before the doctor runs.
    if [ -n "$(git -C "$RUN" ls-files -d 2>/dev/null | head -1)" ]; then
      echo "DOCTOR_TREE_INCOMPLETE=restoring missing files"
      log_line "The doctor's working copy was missing files; restored them from main"
      git -C "$RUN" checkout -- . >/dev/null 2>&1 || true
    fi
    echo "DOCTOR_TREE=origin/main"
  else
    RUN="$REPO"
  fi
fi
MIRROR="${HERMES_HOME:-/mnt/c/Users/falle/AppData/Local/hermes}/rick-linux-mirror"
mkdir -p "$MIRROR"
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
  # fd 9 is the pass lock: close it for the child so a survivor cannot keep the lock after this pass ends.
  timeout --kill-after=5s "$limit" "$@" </dev/null 9>&-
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
  # Worst case 40+15+15+150+5 = 225 s, below the Windows wrapper's 240 s kill: a slow pass ends itself,
  # logs STEP_TIMEOUT and writes its heartbeat. (It used to be 240 s here against a 180 s wrapper.)
  run_step doctor "$DOCTOR_LIMIT" "$TSX" --tsconfig "$RUN/tsconfig.json" "$RUN/scripts/rick-loop-doctor.mts" 2>"$ERR" || true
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
    timeout --kill-after=5s 30s node --input-type=module -e 'import { publishNtfy } from "/home/omni/rick-dev/scripts/ntfy-push.mjs"; const message = process.argv[1]; const result = await publishNtfy({ title: "Rick alert", message, priority: "urgent", actions: [], actionsHeader: "" }, process.env); console.log(result.ok ? "NTFY_ALERT=SENT" : "NTFY_ALERT=SKIP");' "Rick alert: the loop doctor failed ${n} passes. ${line}" </dev/null 9>&- || true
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
