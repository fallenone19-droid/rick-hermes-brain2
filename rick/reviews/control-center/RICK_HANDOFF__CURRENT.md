# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T15:40:00Z
CURRENT_STAGE=ORIGIN_PR_STATUS_DRAFT_PLUS_IDENTITY_BOM
BRANCH=cursor/origin-pr-status-draft-check-693d
BASE=main
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
LAND_WITHOUT_APPROVED_GATE=FORBIDDEN
```

# Current Status

PR452 rebased onto `origin/main` `8fb2226e` (PR451 land). Bundles:

1. Origin draft check uses `status` only (never `--json isDraft`)
2. Auto-dispatch planner reads `%LOCALAPPDATA%\hermes\DISCORD_RICK_IDENTITY.json` from WSL — strips UTF-8 BOM (PowerShell `Set-Content -Encoding UTF8`), resolves Windows Hermes path → `/mnt/c/...`

# Superseded / Consumed

| Gate | Note |
| --- | --- |
| `dhg_5b2d97bd7744db85` | PR451 tip `bb9f5948` → main `8fb2226e` — **CONSUMED** via reconcile. REUSE_FORBIDDEN. |
| `dhg_9c9e06ec0120dc62` | PR452 pre-rebase (base `16981c00`) — **STALE** / SUPERSEDED / REUSE_FORBIDDEN |
| `dhg_da86a48ed2e8e301` / `dhg_5fe530b33419a273` / `dhg_aaa4a571979946a3` | SUPERSEDED / STALE / REUSE_FORBIDDEN |

# Exact Bind

(filled externally at freeze — base must equal `origin/main` = `8fb2226e…`; see `/opt/cursor/artifacts/PR452_origin-pr-status-draft/FREEZE_BIND.json`)

# Expected merge behavior on PC (pre-land)

Until this PR lands, PC wake still runs old `isDraft` JSON field → merge fails with Unknown JSON field. That failure must leave gate **APPROVED** (never STALE). Michael merges from PC once; then sync CONSUMED.

# Tests

- `smoke:auto-dispatch-identity-bom` — BOM strip + WSL path + planner CLI (not MISSING)
- `smoke:origin-pr-status-draft` — status-only draft detection
- `smoke:pc-merge-wake-fixes` — no isDraft field
- `smoke:pc-origin-pr-merge-land` — `MERGE_FAILED_GATE_STAYS_APPROVED`

Optional live: `RICK_REAL_IDENTITY_PATH=/mnt/c/Users/falle/AppData/Local/hermes/DISCORD_RICK_IDENTITY.json npm run smoke:auto-dispatch-identity-bom`

Evidence of prior failure: `rick-gate-auto-dispatch-evidence/planner-result-20261009152920-769.json` (`reason=DISCORD_RICK_IDENTITY_MISSING` with file present + BOM).

# Next Exact Action

Freeze tip → Supervisor → new gate → `refs/rick-gates/<id>` → Michael Approve (PC poll or INLINE). Expect PC wake merge fail on old isDraft; gate stays APPROVED; Michael merges from PC.

# Authorization Status

WAITING_FREEZE → WAITING_HUMAN. Never land without Approve.
