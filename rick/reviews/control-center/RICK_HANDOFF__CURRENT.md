# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
<<<<<<< HEAD
UPDATED_AT=2026-10-08T21:55:00Z
CURRENT_STAGE=IMPLEMENTATION_PRE_FREEZE
BRANCH=cursor/approve-wake-launch-visible-4b54
BASE=main
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
ROOT_CAUSE=APPROVE_HANDLER_POPEN_DETACHED_DEVNULL_SILENT_DEATH
FIX=FILE_REDIRECT_STDOUT_STDERR + DROP_DETACHED_PROCESS + LAUNCH_ALIVE_FIRST
=======
UPDATED_AT=2026-10-08T22:05:00Z
CURRENT_STAGE=IMPLEMENTATION_PRE_FREEZE
BRANCH=cursor/cc-hermes-state-default-4b54
BASE=main
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
ROOT_CAUSE=CC_WSL_USED_REPO_HERMES_FALLBACK_WITHOUT_HERMES_HOME
FIX=DEFAULT_HERMES_WHEN_PATH_EXISTS + LAUNCH_ENV + LABEL_REPO_FALLBACK
>>>>>>> origin/cursor/cc-hermes-state-default-4b54
```

# Scope

<<<<<<< HEAD
Approve→`handler.py` wake launch was reporting `launch_succeeded=true` while
powershell died before any `wake-once.log` line (PR434 `cwl_5d36c0d06e6ff0ff`,
PR439 `cwl_fde811e6c24fe7fb`). Cause: `DETACHED_PROCESS|CREATE_NO_WINDOW|NEW_PROCESS_GROUP`
with `stdout/stderr=DEVNULL`.

Fix:
1. Redirect child stdout/stderr to durable `{launch_id}.launch.stdout/stderr.log`
2. Drop `DETACHED_PROCESS` (keep `CREATE_NO_WINDOW|CREATE_NEW_PROCESS_GROUP`)
3. Pass `RICK_WAKE_LAUNCH_ID`; wake-once writes `LAUNCH_ALIVE=YES` as first action
4. Receipt fields: `launch_redirect=FILE`, `launch_stdout_log`, `detached_process=false`

# Tests (cloud structural)

- `npm run smoke:approval-wake-launch` PASS
- `npm run smoke:controller-event-wake-consumer` PASS (21)
- `npm run smoke:desktop-not-git-repo-guard` PASS

# Windows live proof (required after land + sync)

On Michael's PC after canonical sync installs handler + wake-once:
1. Approve a gate in Discord (or re-dispatch a canary)
2. Expect `wake-once.log` to contain `LAUNCH_ALIVE=YES` for the new `cwl_*`
3. Expect `{cwl_*}.launch.stdout.log` under `%LOCALAPPDATA%\hermes\rick-controller-wake-logs`
4. Expect inbox event drained (`rick-controller-wake-inbox` → processed)

# Next Exact Action

Commit → push → PR → freeze COMPLETE → Supervisor → mint gate → Discord dispatch.
=======
Control Center (desktop WSL backend) showed empty roadmap / WAITING_HUMAN because
`fac-orchestrator` only used Hermes when `RICK_CONTROLLER_USE_HERMES_STATE=1` AND
`HERMES_HOME` were set. WSL has neither by default, so it read stale
`REPO/.hermes/development/*`.

Fix:
1. Prefer live Hermes AppData whenever that directory exists (WSL default mount
   `/mnt/c/Users/falle/AppData/Local/hermes`)
2. Desktop `buildBackendStartCommand` exports `HERMES_HOME`, `LOCALAPPDATA`,
   `RICK_CONTROLLER_USE_HERMES_STATE=1`
3. `start-control-center.ps1` sets the same on Windows
4. Repo fallback is labeled **NOT LIVE** on `/roadmap` and `/controller`
5. `dev-state` reads `AUTONOMOUS_CONTROLLER.json` from Hermes when preferred

# Tests

- control-center: hermes-durable-state + fac-hermes-live-bind + fac-orchestrator-panes PASS
- desktop: npm test PASS (114) including HERMES_HOME in backend launch argv

# Windows live proof (after sync)

1. Sync this tip (canonical Linux repo → Desktop destination + WSL control-center)
2. Relaunch desktop app (or start-control-center.ps1)
3. `/roadmap` shows 3 tasks (rt_d1aeccb56049 READY + 2 BLOCKED)
4. `/controller` phase is SELECT_NEXT (not WAITING_HUMAN from repo fallback)
5. Banner: "State source: LIVE Hermes AppData"

# Next Exact Action

Commit → push → PR → freeze → Supervisor → mint gate → Discord dispatch.
>>>>>>> origin/cursor/cc-hermes-state-default-4b54
