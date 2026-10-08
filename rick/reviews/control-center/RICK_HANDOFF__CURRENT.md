# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-08T22:40:00Z
CURRENT_STAGE=CODING_WORKER_FALLBACK_CHAIN_REFREEZE
BRANCH=cursor/coding-worker-fallback-chain-693d
PR=444
BASE=main
PR443_FOLDED=YES REUSE_FORBIDDEN_AS_SEPARATE
SUPERSEDED_PRS=443 REUSE_FORBIDDEN
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
```

# Current Status

**Re-freeze in progress:** PR444 coding-worker fallback chain + cloud-land local-merge skip fix. Prior Approve of gate `dhg_9ec9ece6c3ae4450` proved LAUNCH_ALIVE=YES (PR442 wake fix) but local park-continue attempted Windows merge → MERGE_FAILED → marked gate STALE → cloud_land_auto_sync never ran.

# Superseded / Stale Binds (REUSE_FORBIDDEN)

| Field | Value | Status |
| --- | --- | --- |
| Prior HEAD | `a7682c03393f3b362621778b798f9c0e9e1a6b08` | SUPERSEDED |
| Prior COMPLETE | `58ca284bf3c719fdfa2ded0e20768053f3d44b6a7f2f100b7a0d9d1ff1093dea` | SUPERSEDED |
| Prior Supervisor | `sup_c3b619ade2e68dcf` | SUPERSEDED |
| Prior Gate | `dhg_9ec9ece6c3ae4450` | STALE on Michael's runtime (`stale_reason=MERGE_FAILED`) — **do not land PR444 on this gate** |
| Prior Gate SHA256 | `3ef2305f6bc7aabb1357659982a03858d0728ea0d2cf65d384d17b80aa4fa2a5` | REUSE_FORBIDDEN |

# Exact Bind (active — filled at freeze)

| Field | Value |
| --- | --- |
| PR | 444 |
| Branch | `cursor/coding-worker-fallback-chain-693d` |
| Base | PENDING_FREEZE |
| HEAD | PENDING_FREEZE |
| COMPLETE | PENDING_FREEZE |
| Supervisor | PENDING_FREEZE |
| Gate | PENDING_FREEZE |
| Gate SHA256 | PENDING_FREEZE |
| Post-land | `CLOUD_LAND_AUTO_SYNC_WAIT` |

Machine evidence: `/opt/cursor/artifacts/PR_CODING_WORKER_FALLBACK/`

# Prior landed (PR442 — base of this tip)

| Field | Value |
| --- | --- |
| Merge / origin/main (pre this PR) | `1b5fbb33a966fafa858968a5d0d52cfdfff2de75` |
| PR442 HEAD | `d0d0f8a9cf33372e74120dc363514ed01b90bb43` |
| Supervisor | `sup_8e36580faf017df7` APPROVE |
| Gate | `dhg_832af48112bdbd96` CONSUMED |

PR443 (`cursor/pr442-postland-handoff-4b54`) was docs-only DRAFT — folded here; do not merge separately.

# Verified gaps (code) — fixed in this PR

1. **WORKER_FINISHED wakes did not fire launch:** `enqueueWorkerFinishedWake` only wrote the inbox; nothing spawned `wake-once`. Fixed + LAUNCH_ALIVE proven on Michael's PC.
2. **Park-continue skipped reconcile** unless select/resume/continue — fixed (always reconcile).
3. **WORKER_FINISHED dedupe** keyed only on `gate_id=null` → per-`task_id`.
4. **selectOnly** docs corrected (smoke-only); production order Cursor → Claude → Ollama.
5. **Local wake tried cloud-owned merge:** `executeApprovedResumeMerges` called `executeAuthorizedMerge` on Windows; MERGE_FAILED called `markGateStale` → cloud-land wait skipped (`listApprovedUnconsumedGates` empty). **Fix:** when land host is cloud (`RICK_CLOUD_LAND_AUTO_SYNC_WAIT≠0` / `RICK_LAND_HOST=cloud`) or `CURSOR_API_KEY` missing → skip local merge, leave gate APPROVED, go straight to cloud-land wait → auto-sync. **MERGE_FAILED never marks APPROVED STALE.**

# Scope (this PR)

1. Coding-worker fallback chain: `cursor-cloud` → `claude-code` → `ollama-cloud`.
2. Fallback only on quota/auth/launch failure — not normal code/test failure.
3. Circuit breaker: 3 → ESCALATED + notify; all exhausted → stop + notify.
4. Always reconcile worker orchestrator; trigger wake-once on WORKER_FINISHED.
5. Durable run log + Rick run counter on `/workers`.
6. Two real coding-proof tasks (`pc-coding-worker-proof-v1`).
7. Cloud-land local-merge skip + never STALE on MERGE_FAILED.
8. Fold PR443 handoff; walls: BOG CLOSED, Decision D NOT_AUTHORIZED, HOURLY_UNATTENDED_POLLING=OFF.

# One-time setup Michael must do (keys by NAME only — he adds values)

After APPROVE + auto-sync (no Desktop sync-hermes paste):

1. **Cursor Cloud worker (primary)** — `CURSOR_API_KEY` in `%LOCALAPPDATA%\hermes\.env`; `RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=1`; $60 plan + $20 usage hard cap.
2. **Claude Code CLI** — `claude login` once; `RICK_CLAUDE_CODE_WORKER_LAUNCH_ENABLED=1`; no `ANTHROPIC_API_KEY` for this path.
3. **Ollama Cloud** — `OLLAMA_API_KEY`; `RICK_OLLAMA_CLOUD_WORKER_LAUNCH_ENABLED=1`.
4. Optional: `RICK_CODING_WORKER_PROVIDER_ORDER=cursor-cloud,claude-code,ollama-cloud`
5. Do **not** enable `RICK_LOCAL_PROCESS_WORKER_ENABLED=1` for production.
6. Node 22.23.3 in WSL already OK.
7. OpenAI Supervisor: keep one review per PR.

# Post-land proof (hands-off)

`Approve → wake LAUNCH_ALIVE → LOCAL_MERGE_SKIPPED (cloud land) → wait origin/main contains bound_head → rick-post-approve-auto-sync.ps1 → PASS/FAIL to #ricks-approvals`  
with **no** manual Desktop `sync-hermes` by Michael. Local wake must **not** attempt Origin/git merge.

# Authority Walls

- BOG CLOSED
- Decision D NOT_AUTHORIZED
- HOURLY_UNATTENDED_POLLING=OFF
- Do not land on STALE gate `dhg_9ec9ece6c3ae4450`

# Next Exact Action

Commit fix → freeze COMPLETE → new Supervisor → new gate → INLINE Discord dispatch → Michael APPROVE (new gate only).

# Commands Michael Must Run

None for land (auto-sync). Paste INLINE dispatch for the **new** gate only after freeze. One-time setup list above after first PASS sync.

# Final Closeout

Pending re-freeze / new human gate for this tip.
