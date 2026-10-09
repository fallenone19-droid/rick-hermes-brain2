# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T12:35:00Z
CURRENT_STAGE=HUMAN_GATE_POLICY_SSOT
BRANCH=cursor/human-gate-policy-693d
BASE=main
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
```

# Current Status

Human-gate policy defined in code as SSOT (`src/lib/rick-human-gate-policy`), enforced by the controller (classify/enforce + quiet-hours queue in live dispatch / auto-dispatch + alone activity log on reconcile), visible on Control Center `/human-gate-policy`.

# Exact Bind

| Field | Value |
| --- | --- |
| Branch | `cursor/human-gate-policy-693d` |
| Base | `main` |
| Tip (pre-freeze) | pending commit |
| Walls | BOG CLOSED · Decision D NOT_AUTHORIZED · HOURLY_UNATTENDED_POLLING=OFF |

# Behavior

| Rule | Behavior |
| --- | --- |
| 8 gated categories | REQUIRES Discord APPROVE (LAND_ON_MAIN … ROADMAP_DIRECTION) |
| Alone list | No gate; always logged under alone-activity |
| Unknown | Fail-closed → REQUIRES_GATE |
| Batching | Same-kind PENDING → one Discord batch; one Approve = listed set; failed revalidate drops only that item |
| Quiet hours | 22:00–07:00 America/Indianapolis — queue, flush as batch at 07:00; already-posted stays clickable |
| CC | `/human-gate-policy` shows policy + quiet queue + batches + alone feed |

# Tests

- `node --import tsx scripts/rick-human-gate-policy-smoke.ts` → ALL PASS
- `node --import tsx scripts/rick-discord-auto-dispatch-gates-smoke.ts` → ALL PASS
- `control-center/test/human-gate-policy.test.js` + stage-a → PASS

# Authority Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · HOURLY_UNATTENDED_POLLING=OFF · OWNER_BOOTSTRAP push FORBIDDEN by default · PC `origin pr merge` land path (PR447)

# Next Exact Action

Freeze → Supervisor → Discord human gate (normal) → Approve → PC land via `origin pr merge` → auto-sync → CONSUMED.

# Commands Michael Must Run

After merge + sync (Desktop is sync-only, not Git source):

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

# Final Closeout

WAITING_SUPERVISOR / gate — not COMPLETE until Discord Approve + PC land.
