# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-08T21:55:00Z
CURRENT_STAGE=IMPLEMENTATION_PRE_FREEZE
BRANCH=cursor/approve-wake-launch-visible-4b54
BASE=main
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
ROOT_CAUSE=APPROVE_HANDLER_POPEN_DETACHED_DEVNULL_SILENT_DEATH
FIX=FILE_REDIRECT_STDOUT_STDERR + DROP_DETACHED_PROCESS + LAUNCH_ALIVE_FIRST
```

# Scope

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
