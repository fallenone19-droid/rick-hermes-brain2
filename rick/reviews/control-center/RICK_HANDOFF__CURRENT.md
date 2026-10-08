# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-08T22:05:00Z
CURRENT_STAGE=IMPLEMENTATION_PRE_FREEZE
BRANCH=cursor/cc-hermes-state-default-4b54
BASE=main
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
ROOT_CAUSE=CC_WSL_USED_REPO_HERMES_FALLBACK_WITHOUT_HERMES_HOME
FIX=DEFAULT_HERMES_WHEN_PATH_EXISTS + LAUNCH_ENV + LABEL_REPO_FALLBACK
```

# Scope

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
