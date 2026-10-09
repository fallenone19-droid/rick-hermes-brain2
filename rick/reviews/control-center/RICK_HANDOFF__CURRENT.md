# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T11:30:00Z
CURRENT_STAGE=PC_ORIGIN_PR_MERGE_LAND
BRANCH=cursor/pc-origin-pr-merge-land-693d
BASE=main
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
```

# Current Status

Land path flipped to **PC `origin pr merge`** (Michael's Origin login). Hosted agent OWNER_BOOTSTRAP git push to main is **fail-closed** (`RICK_ALLOW_OWNER_BOOTSTRAP_GIT_PUSH_MAIN` default `0`). Failed PC merge leaves gate APPROVED (never STALE) + Control Center report.

# Behavior

| Actor | Land |
| --- | --- |
| PC wake (WSL) | After Approve + fresh bind revalidate → `origin pr merge <n>` → auto-sync → CONSUMED |
| Hosted cloud agent | Prepare PRs/gates only; skip local merge; no git push to main |
| Opt-in cloud wait | Only if `RICK_CLOUD_LAND_AUTO_SYNC_WAIT=1` |

# One-time PC setup (WSL)

```bash
origin auth login && origin auth setup-git && origin auth status
```

# Rollout

(a) build + smoke — this tip  
(b) land this tip via OWNER_BOOTSTRAP one last time (hosted agent)  
(c) Michael: WSL `origin auth login`  
(d) prove PC `origin pr merge` on next gate  
(e) Rules and Protections → push_branch → block_direct_updates on `main`  
(f) confirm direct push rejected  

# Authority Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · HOURLY_UNATTENDED_POLLING=OFF · OWNER_BOOTSTRAP push FORBIDDEN by default
