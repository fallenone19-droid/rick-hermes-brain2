# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-08T23:20:00Z
CURRENT_STAGE=CODING_WORKER_FALLBACK_CHAIN_REFREEZE
BRANCH=cursor/coding-worker-fallback-chain-693d
PR=444
BASE=main
PR443_FOLDED=YES REUSE_FORBIDDEN_AS_SEPARATE
SUPERSEDED_PRS=443 REUSE_FORBIDDEN
BOOTSTRAP_PR=445 LANDED_OWNER_BOOTSTRAP_ON_MAIN
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
```

# Current Status

**Re-freeze:** PR444 coding-worker fallback + cloud-land skip (merged main #445 bootstrap). Prior gates STALE — do not reuse.

# Diagnosis (Approve of dhg_8057f4032006919b)

1. **HEAD did not move** past `aef8684140a2e72505fa0a10d3fc258cd3c9f230` after freeze.
2. **COMPLETE mismatch root cause:** freeze used `git diff --binary BASE...HEAD` (no `--full-index`) → `a9b27ed6…`. Live revalidation uses `git diff --binary --full-index BASE..HEAD` → different hash → `POST_APPROVAL_REMOTE_REVALIDATION:GIT_FALLBACK_DIFF_MISMATCH` → STALE in 11s.
3. **Bootstrap:** wake ran from `origin/main` worktree at `1b5fbb3` (pre-skip). Local merge/revalidation path ran; cloud-land wait skipped.
4. **Fix:** OWNER_BOOTSTRAP landed PR445 on main (`5bbe0409`) — skip local merge + never STALE on MERGE_FAILED + clear orphan WAITING_MERGE. This tip merges that main. New freeze uses **`--binary --full-index`** COMPLETE (matches `recomputeCompleteDiffSha256`).

# Superseded / Stale Binds (REUSE_FORBIDDEN)

| Gate / bind | Status |
| --- | --- |
| `dhg_9ec9ece6c3ae4450` | STALE (`MERGE_FAILED`) — REUSE_FORBIDDEN; clear orphan WAITING_MERGE |
| `dhg_8057f4032006919b` | STALE (`GIT_FALLBACK_DIFF_MISMATCH`) — REUSE_FORBIDDEN |
| Prior HEAD `aef86841…` / COMPLETE `a9b27ed6…` / `sup_c2322d5711bae086` | SUPERSEDED |

# Exact Bind (active — filled at freeze)

| Field | Value |
| --- | --- |
| PR | 444 |
| Branch | `cursor/coding-worker-fallback-chain-693d` |
| Base | PENDING_FREEZE (`origin/main` after #445) |
| HEAD | PENDING_FREEZE |
| COMPLETE | PENDING_FREEZE (must = `recomputeCompleteDiffSha256` / `--binary --full-index`) |
| Supervisor | PENDING_FREEZE |
| Gate | PENDING_FREEZE |
| Post-land | `CLOUD_LAND_AUTO_SYNC_WAIT` |

# Clear orphan WAITING_MERGE (Michael — run once on PC)

```powershell
wsl -d Ubuntu -e bash -lc 'cd /home/omni/rick-hermes-brain2 && git fetch origin main && git -C .rick-controller-wake-run checkout --detach origin/main && RICK_WAITING_TASKS_PATH="$LOCALAPPDATA_WSL/hermes/development/WAITING_TASKS.json" RICK_DISCORD_HUMAN_GATE_DIR="$LOCALAPPDATA_WSL/hermes/rick-discord-human-gates" npx tsx scripts/rick-clear-orphan-waiting-merge.ts --gate-id dhg_9ec9ece6c3ae4450'
```

Or after sync installs the script, park-continue clears STALE `WAITING_MERGE` automatically via `clearStaleApprovedPendingResume`.

# Next Exact Action

Freeze COMPLETE with full-index → Supervisor → new gate → INLINE dispatch → Michael Approves **new** gate only. Wake on main now has skip (PR445). Expect `LOCAL_MERGE_SKIPPED` → cloud-land wait → auto-sync.

# Next After PR444 Lands (queued)

Rick auto-dispatches gates to Discord (dispatch only, never merge/approve): verify SHA256 + PR/BASE/HEAD/COMPLETE + Supervisor + channel `1555002829209600060`; post once; STALE/verify-fail → no post + Control Center report.

# Authority Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · HOURLY_UNATTENDED_POLLING=OFF

# Final Closeout

Pending re-freeze / new human gate.
