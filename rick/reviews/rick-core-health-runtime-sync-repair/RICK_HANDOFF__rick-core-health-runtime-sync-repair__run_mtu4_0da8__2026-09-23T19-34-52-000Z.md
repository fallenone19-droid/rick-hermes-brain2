# RICK HANDOFF — rick-core-health-runtime-sync-repair

**Stage:** `rick-core-health-runtime-sync-repair`  
**RunId:** `run_rick-core-health-runtime-sync-repair_mtu4_0da8`  
**Timestamp:** `2026-09-23T19-34-52-000Z`  
**Status:** WAITING_HUMAN (DO NOT MERGE · DO NOT BUILD INSTALLER · DO NOT RUN FINAL OPENAI REVIEW YET)

---

## Report

```
PR_NUMBER = 344
BRANCH = cursor/rick-core-health-runtime-sync-repair-0da8
BASE_MAIN = baaef10ca0e23ee3d40a03ef28a890913469e125
CURRENT_HEAD = 7180cbd449005b85ae07c673d7079b1ebb52a301

ROOT_CAUSE_CONFIRMED = YES

WSL_MANIFEST_DURABLE_PATH = /home/omni/rick-canonical-runtime/RICK_RUNTIME_SYNC_MANIFEST.json
MANIFEST_WRITER_UPDATED = YES

WINDOWS_RUNTIME_KEY_FIXED = YES
HERMES_DIRECT_STATUS_PRESERVED = YES
CANONICAL_REPO_TRUTHFULNESS_PRESERVED = YES

STALE_MANIFEST_STILL_DETECTED = YES
MISSING_MANIFEST_STILL_FAILS_CLOSED = YES

LOCAL_SOURCE_FAST_FORWARD_REQUIRED = YES

FILES_CHANGED =
- control-center/lib/runtime-sync-status.js
- control-center/lib/sync-components.js
- control-center/test/runtime-sync-repair.test.js
- rick/runtime/RICK_CANONICAL_SYNC.defaults.json
- scripts/sync-hermes.ps1
- scripts/rick-canonical-repo-runtime-slice-a-smoke.ts
- rick/reviews/rick-core-health-runtime-sync-repair/RICK_HANDOFF__rick-core-health-runtime-sync-repair__run_mtu4_0da8__2026-09-23T19-34-52-000Z.md

FOCUSED_TESTS = control-center/test/runtime-sync-repair.test.js (11 pass / 0 fail)
CHAT_AGENT_REGISTRY_TESTS = control-center/test/chat-agent-registry.test.js (10 pass / 0 fail)
STICKY_BANNER_TESTS = control-center/test/sticky-attention-banner.test.js (2 pass / 0 fail)
FULL_CONTROL_CENTER_TESTS = control-center test/*.test.js
TOTAL_TESTS = 87
PASSED = 87
FAILED = 0

COMMIT_CREATED = YES
COMMIT_SHA = 2dbc85a93f4f0107c4e5cdc85860f5b3fcafa2ab (impl) ; 7180cbd449005b85ae07c673d7079b1ebb52a301 (handoff)
```

---

## Root cause (confirmed)

1. Control Center in WSL could not read Windows-side `RICK_RUNTIME_SYNC_MANIFEST.json` (`LOCALAPPDATA` / `RICK_WINDOWS_RUNTIME` unset; no durable copy under `RICK_ROOT`).
2. Aggregate `MISSING_MANIFEST` mapped both `canonical_repo` and `windows_runtime` to ERROR.
3. Freshness emits `windowsRuntime`; Sync looked for `windows` / `runtime` — direct component unused.
4. Hermes already had `hermes` / `hermesStatus.current`; without a visible manifest it stayed UNKNOWN.

## Repair shipped

### A — Durable WSL mirror (same schema-v2 JSON)

`scripts/sync-hermes.ps1` now copies the Windows runtime manifest into:

`/home/omni/rick-canonical-runtime/RICK_RUNTIME_SYNC_MANIFEST.json`

(override: `RICK_WSL_CANONICAL_RUNTIME`). Warn-only if WSL mirror fails; does not invent a second schema; no secrets.

`runtimeSyncManifestCandidates` also accepts:

- `RICK_ROOT` / `.hermes` (existing)
- `RICK_WSL_CANONICAL_RUNTIME` / default WSL runtime when it matches `rickRoot`
- Existing Windows Hermes/Desktop paths via `/mnt/c` **only when those files exist** (fallback before next sync)

### B — windowsRuntime key

`buildSyncRepairView` consumes `componentCurrents.windowsRuntime` first. Component `NO` → STALE.

### C — Hermes

Reads `hermes` directly. YES → CURRENT; UNKNOWN → UNKNOWN; no hard-coded healthy.

### D — canonical_repo

Still derives from aggregate `RUNTIME_STATUS` when no direct canonical component exists. Missing → ERROR; invalid → fail-closed; stale commit vs observed → STALE_RUNTIME. No new git probe.

### E — Staleness preserved

Fixture stale commit `e7b43fd…` vs observed `baaef10…` still yields `STALE_RUNTIME`. Does not mark old Windows manifests CURRENT.

## Source checkout note (separate from Windows Git policy)

WSL source `/home/omni/rick-hermes-brain2` was reported behind `origin/main` by 79 commits at HEAD `7ad9d18…`. Owner must safe fast-forward that **source** checkout before the final real-machine sync. This cloud run did **not** mutate that checkout. `gitPullAllowedInWindowsRuntime` remains false.

## After merge (owner)

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

Expect WSL path to gain `RICK_RUNTIME_SYNC_MANIFEST.json` with `canonicalCommit` matching then-current `origin/main` (not the stale `e7b43fd…`).

## Explicit non-touch

Chat credential bridge · agent registry · Discord activation · Income · approvals · authority gates · Night Shift · publishing · spending · UI art · Chat UX · thinking indicator · no service restart · no real-machine mutation · external installed bootstrapper binary not edited in-place (repo `scripts/sync-hermes.ps1` + defaults updated; next staged sync refreshes behavior).

## Evidence

- `/opt/cursor/artifacts/cc_full_suite.log` — 87/87 pass
- `/opt/cursor/artifacts/cc_registry_banner_tests.log` — registry + banner pass
- Slice A smoke: T03c PASS; T02c FAIL is pre-existing Active-phase naming drift (unrelated to this repair)

---

HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: rick-core-health-runtime-sync-repair / WAITING_HUMAN  
NEXT ACTION: Human review PR #344; then WSL source fast-forward + real-machine canonical sync (do not merge from agent).
