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

DEFAULT_REPO=/home/omni/rick-dev
REPO="${RICK_LOOP_DOCTOR_REPO:-$DEFAULT_REPO}"
TSX="$REPO/node_modules/.bin/tsx"
RUN="$REPO"
# The doctor runs from a checkout of origin/main. Each pass builds its OWN new folder, checks it is complete, and only then
# points the stable name (LINK) at it with one atomic rename. No pass ever deletes or rewrites a folder a doctor may still
# be running from: old folders are removed later, after they are too old to be in use. (A half-built or deleted tree used
# to make the doctor fail with "Cannot find module ..." in the middle of a pass; 2026-10-13 23:02Z, 2026-10-15 17:40Z.)
# The stable name belongs to the real repo only. Any other repo (the test runs) gets its own name, so a test run can
# never touch the live tree: running the watchdog tests used to delete /tmp/rick-loop-scheduled.
if [ -n "${RICK_SCHEDULED_TREE:-}" ]; then
  LINK="$RICK_SCHEDULED_TREE"
elif [ "$REPO" = "$DEFAULT_REPO" ]; then
  LINK=/tmp/rick-loop-scheduled
else
  # Under the test wrapper (scripts/with-test-tmp.mjs) TMPDIR is the run's private folder, so these folders are deleted with it instead of piling up in /tmp (L-011).
  LINK="${TMPDIR:-/tmp}/rick-loop-scheduled-other-$(printf '%s' "$REPO" | cksum | cut -d' ' -f1)"
fi
TREE_KEEP_MIN="${RICK_SCHEDULED_TREE_KEEP_MIN:-30}"

# A tree is complete when every tracked file is on disk (and, for a fresh one, unchanged).
# Strict (L-023): a git that fails, or a folder that is not there, is NOT "no missing files": it is an incomplete tree.
tree_complete() {
  local t="$1" out
  [ -d "$t" ] || return 1
  out="$(timeout --kill-after=5s "${TREE_LIMIT:-20}s" git -C "$t" ls-files -d 2>/dev/null)" || return 1
  [ -z "$(printf '%s' "$out" | head -1)" ] || return 1
  [ "${2:-}" = "deleted-only" ] && return 0
  out="$(timeout --kill-after=5s "${TREE_LIMIT:-20}s" git -C "$t" ls-files -m 2>/dev/null)" || return 1
  [ -z "$(printf '%s' "$out" | head -1)" ]
}

# The doctor runs only from a verified scheduled snapshot: a per-pass tree (or the last good one), never the mutable repo checkout.
scheduled_tree_ok() {
  local t="$1" real family
  [ -n "$t" ] && [ "$t" != "$REPO" ] || return 1
  real="$(readlink -f "$t" 2>/dev/null)" || return 1
  family="$(readlink -f "$(dirname "$LINK")" 2>/dev/null)/$(basename "$LINK")."
  case "$real" in "$family"*) ;; *) return 1 ;; esac
  tree_complete "$real" deleted-only
}

# A new copy of the doctor must at least parse before it replaces the one that works (2026-10-16: a merge left a syntax
# error in the doctor on main; every pass then failed for 35 minutes and nothing landed). Prints the files that do not parse.
# Skipped when the repo has no typescript package (test fixtures).
tree_syntax_bad() {
  local t="$1" files
  [ -d "$REPO/node_modules/typescript" ] || return 0
  files=$(cd "$t" && ls scripts/rick-loop-doctor.mts src/lib/rick-loop-doctor/*.ts src/lib/rick-worker-orchestrator/*.ts src/lib/rick-test-report/*.ts 2>/dev/null | grep -v '[.]test[.]ts$')
  [ -n "$files" ] || return 0
  (cd "$t" && timeout --kill-after=5s 40s node -e 'const ts=require(process.argv[1]+"/node_modules/typescript");const fs=require("fs");const bad=[];for(const f of process.argv.slice(2)){const r=ts.transpileModule(fs.readFileSync(f,"utf8"),{reportDiagnostics:true,fileName:f});if(r.diagnostics.length)bad.push(f)}if(bad.length){console.log(bad.join(" "));process.exit(1)}' "$REPO" $files) 
}

# Alert for Michael: written to the Rick app's alert inbox (the phone app polls it). ntfy is retired, and the old call here read
# a topic that this shell never has, so it printed NTFY_ALERT=SKIP on every failed pass and nobody was told (2026-10-16).
# The same key updates one row instead of stacking.
phone_alert() {
  RICK_ALERT_HOME="$HERMES_DIR" RICK_ALERT_KEY="${2:-doctor-failing}" RICK_ALERT_KIND="${3:-alert}" timeout --kill-after=5s 30s node --input-type=module -e '
import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "'"$REPO"'/scripts/rick-app-alerts.mjs";
const home = process.env.RICK_ALERT_HOME;
const inbox = readAppAlertInbox(home);
writeAppAlertInbox(home, applyAppAlerts(inbox, [{ kind: process.env.RICK_ALERT_KIND, key: process.env.RICK_ALERT_KEY, title: process.env.RICK_ALERT_KIND === "stopped" ? "Rick has stopped" : "Rick", message: process.argv[1] }]));
console.log("APP_ALERT=WRITTEN key=" + process.env.RICK_ALERT_KEY);
' "$1" 2>&1 | tail -1 || echo "APP_ALERT=FAILED"
}

# A stop cause is over: its "stopped" row goes, and when no other stopped-class row remains (stopped:* rows and the guard rows the phone
# policy treats as stops) there is ONE "Rick is working again", which also closes the policy's open stop so a later stop is pushed.
phone_clear_stop() {
  RICK_ALERT_HOME="$HERMES_DIR" RICK_STOP_KEY="$1" timeout --kill-after=5s 30s node --input-type=module -e '
import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "'"$REPO"'/scripts/rick-app-alerts.mjs";
const home = process.env.RICK_ALERT_HOME;
const mine = "stopped:" + process.env.RICK_STOP_KEY;
const inbox = readAppAlertInbox(home);
const ids = inbox.alerts.map((a) => String(a?.id || ""));
if (!ids.includes(mine)) process.exit(0);
const sends = [{ kind: "resolve", id: mine }];
const otherStop = (id) => id !== mine && (id.startsWith("stopped:") || /^alert:guard-(no-progress|gave-up|doctor-human|tmp-full)$/.test(id));
if (!ids.some(otherStop)) sends.push({ kind: "working", key: "rick", title: "Rick is working again", message: "Rick can start work again.\nNothing for you to do." });
writeAppAlertInbox(home, applyAppAlerts(inbox, sends));
console.log("APP_ALERT=CLEARED key=" + process.env.RICK_STOP_KEY);
' 2>&1 | tail -1 || true
}
phone_clear_doctor_stop() { phone_clear_stop doctor; }
phone_resolve_code_behind() { phone_clear_stop doctor-code; }

# A doctor left running by an earlier pass (its parent was killed) must not run beside this one. Only a node/tsx process whose
# argument is the doctor script counts (never match on the text of a command line: that once killed its own shell, L-021),
# a --gate-pr run by a person is left alone, and so is every doctor that does not run from THIS pass's own family of folders
# (the scheduled-tree link and its per-pass folders, or this repo): a test or a drill with a temporary tree must never stop the live doctor.
stop_orphan_doctors() {
  local pid age a is_doctor skip first path
  local -a argv
  for pid in $(pgrep -f 'rick-loop-doctor[.]mts' 2>/dev/null); do
    [ "$pid" = "$$" ] && continue
    mapfile -d '' -t argv < "/proc/$pid/cmdline" 2>/dev/null || continue
    first="${argv[0]##*/}"
    case "$first" in node|tsx) ;; *) continue ;; esac
    is_doctor=0; skip=0
    for a in "${argv[@]}"; do
      case "$a" in
        */rick-loop-doctor.mts|rick-loop-doctor.mts)
          path="$a"
          case "$a" in /*) ;; *) path="$(readlink -f "/proc/$pid/cwd" 2>/dev/null)/$a" ;; esac
          case "$path" in "$LINK"/*|"$LINK".*|"$REPO"/*) is_doctor=1 ;; esac ;;
        --gate-pr) skip=1 ;;
      esac
    done
    [ "$is_doctor" = 1 ] && [ "$skip" = 0 ] || continue
    age=$(ps -o etimes= -p "$pid" 2>/dev/null | tr -d ' ')
    [ -n "$age" ] && [ "$age" -gt "${RICK_PASS_ORPHAN_DOCTOR_SEC:-$(( DOCTOR_LIMIT + 30 ))}" ] || continue
    kill -TERM "$pid" 2>/dev/null || true
    log_line "Stopped a loop doctor left over from an earlier pass (process $pid, running $age s)"
  done
}

# Old pass folders go once they are too old to be in use; the current one and the one the link names always stay.
prune_old_trees() {
  local keep keep2 d
  keep="$1"; keep2="$(readlink -f "$LINK" 2>/dev/null || true)"
  for d in "$LINK".pass-*; do
    [ -d "$d" ] || continue
    [ "$d" = "$keep" ] || [ "$d" = "$keep2" ] && continue
    [ -n "$(find "$d" -maxdepth 0 -mmin +"$TREE_KEEP_MIN" 2>/dev/null)" ] || continue
    timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" worktree remove --force "$d" >/dev/null 2>&1 || true
    rm -rf "$d"
  done
  timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" worktree prune >/dev/null 2>&1 || true
}

# The doctor's own repo checkout (rick-dev) was 344 commits behind main (2026-10-16) because nothing ever advanced it: the doctor tree
# is built from origin/main, but files the doctor reads from the checkout itself (scripts to copy, the rubric, handoff files) were
# stale. After each fetch the checkout is fast-forwarded when that is safe (branch main, no changes to tracked files).
sync_repo_checkout() {
  [ "${RICK_SYNC_REPO_CHECKOUT:-1}" = 1 ] || return 0
  local branch behind
  branch="$(git -C "$REPO" rev-parse --abbrev-ref HEAD 2>/dev/null)"
  if [ "$branch" != main ]; then
    # A checkout left on a feature branch was never advanced (2026-10-18: rick-dev sat 57 commits behind on a branch, so the doctor read an old
    # skills/ folder and business tasks never launched). Move it to main when that loses nothing: no changes to tracked files, and main is not
    # in use by another folder. The branch and its commits stay where they are.
    if [ -z "$(git -C "$REPO" status --porcelain --untracked-files=no 2>/dev/null | head -1)" ] && git -C "$REPO" rev-parse --verify --quiet refs/heads/main >/dev/null \
       && ! git -C "$REPO" worktree list --porcelain 2>/dev/null | grep -qx 'branch refs/heads/main' \
       && git -C "$REPO" merge-base --is-ancestor main origin/main 2>/dev/null \
       && timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" switch --quiet main >/dev/null 2>&1; then
      log_line "The doctor's repo checkout was on branch $branch; moved to main (the branch and its commits are kept)"
    else
      log_line "The doctor's repo checkout is on branch $branch, not main, and could not be moved"
      return 0
    fi
  fi
  behind="$(git -C "$REPO" rev-list --count HEAD..origin/main 2>/dev/null || echo 0)"
  [ "${behind:-0}" -gt 0 ] 2>/dev/null || return 0
  if [ -n "$(git -C "$REPO" status --porcelain --untracked-files=no 2>/dev/null | head -1)" ]; then
    log_line "The doctor's repo checkout is $behind commits behind main and has local changes, so it was not brought up to date"
    return 0
  fi
  if timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" merge --ff-only --quiet origin/main >/dev/null 2>&1; then
    log_line "The doctor's repo checkout was brought up to date with main ($behind commits)"
  else
    log_line "The doctor's repo checkout is $behind commits behind main and could not be brought up to date"
  fi
}

# Auto-revert signal: a note for the doctor that the newest code looks broken (it did not parse, or the doctor failed three passes). The doctor reads it and PREPARES a
# revert pull request for Michael's approval; nothing here reverts anything. The same cause on the same main commit is noted once.
note_breakage() {
  local kind="$1" detail="$2" files="$3" key
  key="$kind:$files@$(git -C "$REPO" rev-parse --short origin/main 2>/dev/null || echo unknown)"
  local dir="$HERMES_DIR/rick-loop-doctor"
  mkdir -p "$dir" 2>/dev/null || true
  if [ -f "$dir/breakage.json" ] && grep -qF "\"key\":" "$dir/breakage.json" 2>/dev/null && grep -qF "$key" "$dir/breakage.json" 2>/dev/null; then return 0; fi
  node -e '
const [kind, detail, files, key, file] = process.argv.slice(1);
require("fs").writeFileSync(file, JSON.stringify({ kind, detail, files: files ? files.split(" ") : [], key, at: new Date().toISOString() }, null, 1) + "\n");
' "$kind" "$detail" "$files" "$key" "$dir/breakage.json" 2>/dev/null || true
}

# One plain record for Health and the doctor log: how far behind main the code the doctor uses is. Above 0 after a sync is an alert.
write_code_freshness() {
  local repo_behind tree_behind tree_head
  repo_behind="$(git -C "$REPO" rev-list --count HEAD..origin/main 2>/dev/null || echo unknown)"
  tree_behind="$(git -C "$RUN" rev-list --count HEAD..origin/main 2>/dev/null || echo unknown)"
  tree_head="$(git -C "$RUN" rev-parse --short HEAD 2>/dev/null || echo unknown)"
  mkdir -p "$HERMES_DIR/rick-loop-doctor" 2>/dev/null || true
  printf '{"checked_at":"%s","repo_checkout_behind_main":"%s","doctor_tree_behind_main":"%s","doctor_tree_commit":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$repo_behind" "$tree_behind" "$tree_head" > "$HERMES_DIR/rick-loop-doctor/code-freshness.json" 2>/dev/null || true
  if [ "$tree_behind" != "0" ] || [ "$repo_behind" != "0" ]; then
    log_line "Doctor code is behind main: doctor copy $tree_behind commits, repo checkout $repo_behind commits"
    # A "stopped" row (stopped:doctor-code) with its own wording: it is pushed to the phone, not left silent in the Alerts list. Stale code can
    # switch the Inspector, packs and routing off without any error.
    phone_alert "Rick is running on out-of-date code (doctor copy $tree_behind commits behind, repo checkout $repo_behind). Some features may be off.\nBring the Rick repo checkout up to date with main, then open Home." doctor-code stopped </dev/null 9>&- || true
  else
    phone_resolve_code_behind </dev/null 9>&- || true
  fi
}

if git -C "$REPO" rev-parse --verify origin/main >/dev/null 2>&1; then
  stop_orphan_doctors
  # Every outside call has a limit: a hung fetch used to hold the lock and freeze the pass.
  timeout --kill-after=5s "${FETCH_LIMIT}s" git -C "$REPO" fetch origin main --quiet || echo "FETCH_SKIPPED=origin main (timed out or failed)"
  # First run after this change: the old fixed folder is a real folder, not a link. Replace it once.
  if [ -d "$LINK" ] && [ ! -L "$LINK" ]; then
    timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" worktree remove --force "$LINK" >/dev/null 2>&1 || true
    rm -rf "$LINK"
  fi
  NEW="$LINK.pass-$(date -u +%Y%m%dT%H%M%SZ)-$$"
  if timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" worktree add --detach "$NEW" origin/main >/dev/null 2>&1; then
    if ! tree_complete "$NEW"; then
      echo "DOCTOR_TREE_INCOMPLETE=restoring missing files"
      git -C "$NEW" checkout -- . >/dev/null 2>&1 || true
    fi
    if tree_complete "$NEW" && BADSYNTAX="$(tree_syntax_bad "$NEW")"; then
      ln -sfn "$NEW" "$LINK.next.$$" && mv -T "$LINK.next.$$" "$LINK"
      RUN="$NEW"
      echo "DOCTOR_TREE=origin/main $NEW"
    elif [ -n "${BADSYNTAX:-}" ]; then
      log_line "The new doctor copy does not parse (${BADSYNTAX}); the last good copy keeps running"
      echo "DOCTOR_TREE_SYNTAX_ERROR=${BADSYNTAX} (last good copy kept)"
      note_breakage syntax "the newest loop code does not parse" "${BADSYNTAX}"
      phone_alert "The newest loop code does not parse (${BADSYNTAX}). Rick keeps running the last good copy until it is fixed." doctor-syntax-error || true
      timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" worktree remove --force "$NEW" >/dev/null 2>&1 || true
      rm -rf "$NEW"
    else
      log_line "The doctor's new working copy was incomplete and was not used"
      echo "DOCTOR_TREE_INCOMPLETE=not used"
      timeout --kill-after=5s "${TREE_LIMIT}s" git -C "$REPO" worktree remove --force "$NEW" >/dev/null 2>&1 || true
      rm -rf "$NEW"
    fi
  fi
  if [ "$RUN" = "$REPO" ]; then
    # No new tree: reuse the last complete one rather than the old checkout.
    PREV="$(readlink -f "$LINK" 2>/dev/null || true)"
    if [ -n "$PREV" ] && [ -d "$PREV" ] && tree_complete "$PREV"; then
      RUN="$PREV"
      log_line "The doctor reused the previous working copy ($PREV): a new one could not be built"
    fi
  fi
  prune_old_trees "$RUN"
  sync_repo_checkout
  write_code_freshness
fi
MIRROR="${HERMES_HOME:-/mnt/c/Users/falle/AppData/Local/hermes}/rick-linux-mirror"
mkdir -p "$MIRROR"
PASS_ID="$(date -u +%Y%m%dT%H%M%SZ)-$$"
START=$(date +%s)
STEPS=""
RESULT="PASS"
TIMED_OUT=0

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
    TIMED_OUT=1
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
elif ! scheduled_tree_ok "$RUN"; then
  # L-023: no complete scheduled snapshot, so no doctor pass (never the repo checkout, never an unverified tree).
  echo "DOCTOR_TREE_INCOMPLETE=refused"
  log_line "The doctor had no complete working copy, so this pass did not run (nothing was started from an unverified copy)"
  RESULT="FAIL"
  STEPS='{"name":"doctor","ms":0,"result":"NO_COMPLETE_TREE"},'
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

# A tree that lost files while the doctor ran would explain a "Cannot find module" failure: say so in the log.
if [ "$RUN" != "$REPO" ] && ! tree_complete "$RUN" deleted-only; then
  log_line "The doctor's working copy changed while it ran ($RUN): $(git -C "$RUN" ls-files -d 2>/dev/null | head -2 | tr '\n' ' ')"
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
  # A pass that only ran out of time (no error line) is far more often a busy PC than broken code: on 2026-10-20 three test suites, a 25-minute Windows sync and other
  # work made 7 passes in one hour time out, the newest landing (870) was blamed and its revert was prepared. A landing is blamed after three passes IN A ROW that
  # printed a real error, or after six failed passes in a row of any kind (30 minutes). A timeout resets the run of real errors, so a mixed streak is counted on purpose.
  e=0
  if [ -f "$LOGDIR/fail-streak-err" ]; then e=$(cat "$LOGDIR/fail-streak-err"); fi
  if [ "$TIMED_OUT" = 1 ] && [ "$line" = "doctor step failed" ]; then e=0; else e=$((e + 1)); fi
  echo "$e" > "$LOGDIR/fail-streak-err"
  if [ "$e" -ge 3 ] || [ "$n" -ge 6 ]; then note_breakage fail-streak "the doctor failed ${n} passes in a row" ""; fi
  if [ "$n" -ge 2 ]; then
    # Rick is not starting or landing work: this is a RICK STOPPED case (one push, then one "working again" when a pass succeeds).
    phone_alert "The loop doctor failed ${n} passes in a row, so Rick is not starting or landing work.
If it does not fix itself, the guard restarts it a few times; after that open the PC and check Rick." doctor stopped </dev/null 9>&- || true
  fi
else
  if [ -f "$LOGDIR/fail-streak" ]; then phone_clear_doctor_stop </dev/null 9>&- || true; fi
  rm -f "$LOGDIR/fail-streak" "$LOGDIR/fail-streak-err"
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
