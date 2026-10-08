# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-08T22:30:00Z
CURRENT_STAGE=CODING_WORKER_FALLBACK_CHAIN_FREEZE_PREP
BRANCH=cursor/coding-worker-fallback-chain-693d
BASE=main
PR443_FOLDED=YES REUSE_FORBIDDEN_AS_SEPARATE
SUPERSEDED_PRS=443 REUSE_FORBIDDEN
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
```

# Current Status

**Implementing / freezing:** Coding-worker fallback chain (Cursor → Claude Code CLI → Ollama Cloud) as one PR. Folds PR443 post-land handoff for PR442 into this tip.

# Prior landed (PR442 — SUPERSEDED bind for this tip’s base)

| Field | Value |
| --- | --- |
| Merge / origin/main (pre this PR) | `1b5fbb33a966fafa858968a5d0d52cfdfff2de75` |
| PR442 HEAD | `d0d0f8a9cf33372e74120dc363514ed01b90bb43` |
| Supervisor | `sup_8e36580faf017df7` APPROVE |
| Gate | `dhg_832af48112bdbd96` CONSUMED |

PR443 (`cursor/pr442-postland-handoff-4b54`) was docs-only DRAFT — folded here; do not merge separately.

# Verified gaps (code) — fixed in this PR

1. **WORKER_FINISHED wakes did not fire launch:** `enqueueWorkerFinishedWake` only wrote the inbox; nothing spawned `wake-once`. Local-process finished while park-continue had exited → ingest waited for manual wake (~21m gap on seed task 2).
2. **Park-continue skipped reconcile** unless `SELECT_ELIGIBLE` / `ENTER_APPROVED_RESUME` / `CONTINUE_ACTIVE` — so a finished job stuck in `RUNNING` never ingested on `WORKER_FINISHED` / `NO_ELIGIBLE` wakes.
3. **WORKER_FINISHED dedupe** keyed only on `gate_id=null` → multiple tasks collapsed to one pending wake.
4. **PR435 selectOnly claim:** selectOnly is smoke-only; live wake always launched (local-process stub preferred). Docs corrected; production order is now Cursor → Claude → Ollama (local-process opt-in only).

# Scope (this PR)

1. Coding-worker fallback chain: `cursor-cloud` → `claude-code` → `ollama-cloud` (config: `RICK_CODING_WORKER_PROVIDER_ORDER`).
2. Fallback **only** on quota/limit, auth/unavailable, launch failure — **not** normal code/test failure.
3. Circuit breaker: 3 failures → `ESCALATED` + notify `#ricks-approvals`; all providers exhausted → stop + notify.
4. Always reconcile worker orchestrator on park-continue; trigger wake-once on WORKER_FINISHED (Node + local-process/claude exit).
5. Durable run log + Rick run counter on `/workers` (task, provider, duration, outcome, fallback reason).
6. Replace 3 selectOnly stub seeds with 2 real coding-proof tasks (`pc-coding-worker-proof-v1`).
7. Fold PR443 handoff; keep walls: BOG CLOSED, Decision D NOT_AUTHORIZED, HOURLY_UNATTENDED_POLLING=OFF.

# One-time setup Michael must do (keys by NAME only — he adds values)

After APPROVE + auto-sync (no Desktop sync-hermes paste):

1. **Cursor Cloud worker (primary)**  
   - Env name: `CURSOR_API_KEY`  
   - Where: `%LOCALAPPDATA%\hermes\.env` (or Hermes env your wake runner already loads)  
   - Enable launch: `RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=1`  
   - Spend: $60 plan + $20 usage hard cap — do not raise.

2. **Claude Code CLI (fallback #1 — Claude Pro login, no API key)**  
   - Install Claude Code CLI on Windows; run `claude login` once (Pro session).  
   - Optional pin: `RICK_CLAUDE_CODE_BIN` = full path to `claude.exe`  
   - Enable: `RICK_CLAUDE_CODE_WORKER_LAUNCH_ENABLED=1`  
   - Do **not** put `ANTHROPIC_API_KEY` for this path.

3. **Ollama Cloud (fallback #2 — $20 plan)**  
   - Env name: `OLLAMA_API_KEY`  
   - Where: same Hermes `.env`  
   - Enable: `RICK_OLLAMA_CLOUD_WORKER_LAUNCH_ENABLED=1`  
   - Optional later local: `RICK_OLLAMA_CODING_MODE=local` + `qwen2.5-coder:7b` (not required for first proof).

4. **Optional order override**  
   - `RICK_CODING_WORKER_PROVIDER_ORDER=cursor-cloud,claude-code,ollama-cloud`

5. **Do not enable** `RICK_LOCAL_PROCESS_WORKER_ENABLED=1` for production (stub only).  
6. **Node 22.23.3 in WSL already OK** — do not reinstall.  
7. **OpenAI Supervisor:** keep one review per PR (existing `OPENAI_API_KEY` / Supervisor path).

# Post-land proof (hands-off)

This PR’s Discord APPROVE must prove:

`Approve → wake LAUNCH_ALIVE → wait origin/main contains bound_head → rick-post-approve-auto-sync.ps1 → PASS/FAIL to #ricks-approvals`  
with **no** manual Desktop `sync-hermes` by Michael.

Then: wake launches coding-proof root via first available provider; WORKER_FINISHED wakes fire; `/workers` shows run log.

# Next Exact Action

Freeze COMPLETE → Supervisor → mint gate → INLINE Discord dispatch → Michael APPROVE → cloud-land auto-sync → live E2E.

# Commands Michael Must Run

None for land (auto-sync). One-time setup list above after first PASS sync. Optional seed if ledger wiped:

```powershell
# Only if roadmap ledger empty after sync — from canonical WSL repo, not Desktop
wsl -d Ubuntu -e bash -lc 'cd /home/omni/rick-hermes-brain2 && git fetch origin main && git -C .rick-controller-wake-run checkout --detach origin/main && npx tsx scripts/rick-seed-coding-worker-proof-tasks.ts'
```

# Final Closeout

Pending freeze / human gate for this tip.
