# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-08T22:15:00Z
CURRENT_STAGE=COMBINED_FREEZE_PREP
BRANCH=cursor/wake-launch-cc-hermes-bom-4b54
BASE=main
SUPERSEDED_PRS=440,441 REUSE_FORBIDDEN
COMBINES=PR440_approve-wake-launch-visible + PR441_cc-hermes-state-default + BOM_JSON_NO_BOM
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
POST_LAND_COMMIT_HANDOFF=YES
```

# Scope (one PR)

1. Approve wake launch visible: FILE redirect stdout/stderr, drop DETACHED_PROCESS, LAUNCH_ALIVE first.
2. Control Center binds live Hermes AppData when path exists; launch env; repo fallback labeled NOT LIVE.
3. sync-hermes writes CONTROL_CENTER_PAYLOAD_MANIFEST.json and other app-read JSON UTF-8 **without BOM**; desktop JSON reader strips a leading BOM.

# Superseded

- PR440 `cursor/approve-wake-launch-visible-4b54` — SUPERSEDED / REUSE_FORBIDDEN
- PR441 `cursor/cc-hermes-state-default-4b54` — SUPERSEDED / REUSE_FORBIDDEN

# Post-land

No manual post-land paste. Cloud-land auto-sync wait.
After land: commit this canonical handoff into `rick/reviews/control-center/RICK_HANDOFF__CURRENT.md` (new chat takes over).

# Next Exact Action

BOM fix commit → freeze COMPLETE → Supervisor → mint gate → INLINE Discord dispatch → APPROVE → land.
