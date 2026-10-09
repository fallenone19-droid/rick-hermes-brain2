# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T15:00:00Z
CURRENT_STAGE=WAITING_HUMAN_APPROVE
BRANCH=cursor/auto-dispatch-planner-capture-693d
BASE=main
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
LAND_WITHOUT_APPROVED_GATE=FORBIDDEN
```

# Current Status

Bundled end-state tip on PR451 branch (supersedes narrow planner-capture freeze). Implements:

1. **rick-gates ref transport** — mint publishes `refs/rick-gates/<gate_id>`; PC poll every ~5 min (schtasks) + wake-before-dispatch pull; bind+SHA256 verify; materialize → auto-dispatch → `#ricks-approvals`
2. **Approve → merge → CONSUMED** — existing PC wake path (`origin pr merge` + auto-sync) unchanged; this tip is the E2E proof after Approve
3. **PASS_NOTHING_PENDING** + real stderr via RESULT_JSON_PATH; `sync-hermes` packages `planner-wsl.sh`
4. **Cursor coding worker** — wake loads keys from `%LOCALAPPDATA%\hermes\.env` (see env names below)
5. **Phase 9 seeds** — 3 real opportunity tasks replace coding-proof stubs
6. **Safety** — planner-wsl refuses refresh when WT is not `*/.rick-controller-wake-run` (prevents wiping canonical repo)

# Superseded / Bootstrap Land (REUSE_FORBIDDEN)

| Field | Value |
| --- | --- |
| Gate | `dhg_aaa4a571979946a3` |
| Status | **STALE** (stays STALE — not CONSUMED) |
| Land | One-time bootstrap: Michael `origin pr merge` of tip `09341aaa` → merge `16981c00` |
| Reuse | **FORBIDDEN** |

Also SUPERSEDED (narrow planner-capture freeze — do not Approve for land):

| Field | Value |
| --- | --- |
| Gate | `dhg_da86a48ed2e8e301` |
| Tip | `b1fd4a11` |
| Status | **SUPERSEDED** by this continuous end-state tip |
| Reuse | **FORBIDDEN** |

# Exact Bind

| Field | Value |
| --- | --- |
| PR | #451 (open, not draft) |
| BRANCH | `cursor/auto-dispatch-planner-capture-693d` |
| HEAD | `191f50a931f949170b186352e0f7ff1e5f16c80d` |
| BASE | `16981c003b7f050f37348921dea5a0ffc93fadfd` |
| COMPLETE | `7ed21e6111dab7bfb8c4ed3d3180ca77f441e98754f2e90f16114ed7decfad5f` |
| Supervisor | `sup_8ef6ef21c1d37636` APPROVE |
| Gate | `dhg_5fe530b33419a273` |
| Gate SHA256 | `e1ebebdbf7c87b2d3d5b7b9b1dbe9473a7e9c47b4f86ddde43776d9b466cc1ec` |
| rick-gates ref | `refs/rick-gates/dhg_5fe530b33419a273` |
| SUPERSEDED | `dhg_da86a48ed2e8e301`, `dhg_aaa4a571979946a3` (REUSE_FORBIDDEN) |


# Cursor worker env keys (Michael adds values to `%LOCALAPPDATA%\hermes\.env`)

Required for Rick to launch Cursor jobs from ROADMAP_TASKS:

```
CURSOR_API_KEY=<your Cursor API key>
RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=1
```

Optional:

```
RICK_CODING_WORKER_PROVIDER_ORDER=cursor-cloud,claude-code,ollama-cloud
RICK_GLOBAL_SAFETY_STOP=0
RICK_WORKER_ORCHESTRATOR_SAFETY_STOP=0
RICK_CLAUDE_CODE_WORKER_LAUNCH_ENABLED=0
RICK_CLAUDE_CODE_BIN=
RICK_OLLAMA_CLOUD_WORKER_LAUNCH_ENABLED=0
OLLAMA_API_KEY=<already used for Ollama Cloud>
```

# Phase 9 ROADMAP seeds (ordered)

1. `phase9-scan-receipt-hardening`
2. `phase9-ranked-dashboard-live-path`
3. `phase9-cc-opportunity-to-roadmap-gate`

# Tests

- `smoke:gates-ref-transport` PASS
- `smoke:auto-dispatch-planner-capture` PASS
- `smoke:coding-worker-fallback` PASS (3 phase9 seeds)
- `smoke:fac-wake-env-contract` PASS (20)
- PC-condition: planner refuses WT==REPO; real `.rick-controller-wake-run` runs planner (identity missing expected in cloud)

# Next Exact Action

Freeze tip → Supervisor → mint gate + push `refs/rick-gates/<id>` → INLINE → Michael Discord Approve only → PC wake merge/sync/CONSUMED alone.

# Commands Michael Must Run

After land + auto-sync (no manual merge):

```powershell
# One-time: install 5-min gates poll (if not already)
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\hermes\scripts\rick-gates-ref-poll.ps1" -InstallSchedule

# Add Cursor keys to %LOCALAPPDATA%\hermes\.env (see names above), then:
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

Seed Phase 9 tasks once after sync (canonical Linux repo):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\rick-seed-roadmap-selection.ps1
```

(Or let wake seed path / `rick-seed-coding-worker-proof-tasks` run on canonical repo.)

# Authorization Status

WAITING_HUMAN — Discord Approve only. Never land without Approve.
