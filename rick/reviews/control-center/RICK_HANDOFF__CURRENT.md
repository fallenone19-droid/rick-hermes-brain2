# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T00:25:00Z
CURRENT_STAGE=PR446_WAKE_VERIFY_NESTED_PASS_PLUS_AUTO_DISPATCH
BRANCH=cursor/discord-identity-autosync-gate-693d
BASE=main
LANDED_PR=444
TIP_PR=446
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
```

# Current Status

PR444 landed + hands-off auto-sync worked (`RICK_INSTALLED_COMMIT=53c945fe`, gate `dhg_0bda3d34` CONSUMED, Discord `ACTIVE_VERIFIED_CURRENT`).

This tip fixes the false `LIVE_WAKE_VERIFY_FAILED` when parent wake holds the lock, and finishes Rick auto-dispatch (dispatch-only).

# Merge Receipt (PR444) — DONE

| Field | Value |
| --- | --- |
| PR | 444 |
| Bound HEAD | `7a02b5a0b36ab07112ae57753a4e78b62911f81c` |
| COMPLETE | `70881332417e44a38f99e6a2267c94d05dfec4870822b983286c9f57c3fb1ce6` |
| Gate | `dhg_0bda3d34f2faa60a` CONSUMED (`exr_reconcile_head_on_main_dhg_0bda3d34`) |
| Land commit | `53c945feb99c3922015f4ee213fec6a369b163c5` |
| Auto-sync | PASS (identity CURRENT; WAITING_TASKS empty) |
| False fail evidence | `hermes/rick-live-wake-verify/run-20261008200921` → `WAKE_ALREADY_RUNNING` / `DUPLICATE_WAKE_IGNORED` counted as FAIL → `WAKE_RESULT=PASS_WITH_AUTO_SYNC_FAIL` |

# Fixes in this tip (PR446)

1. **Wake lock false-fail** — `rick-controller-wake-once.ps1` defers post-approve auto-sync drain until after single-flight lock release (`POST_APPROVE_AUTO_SYNC_DEFERRED_UNTIL_LOCK_RELEASE`). Sets `RICK_LIVE_WAKE_VERIFY_NESTED=1` during drain.
2. **Nested verify PASS** — `rick-live-wake-startup-verify.ps1` with `-NestedUnderParentWake` / env treats `WAKE_ALREADY_RUNNING=YES` + `DUPLICATE_WAKE_IGNORED=YES` + exit 0 as `PARENT_WAKE_LOCK_HELD_PASS=YES` (not FAIL). Standalone verify still fails on lock-held-by-other.
3. **Discord identity** — auto-sync re-activates to `ACTIVE_VERIFIED_CURRENT`; live-dispatch refuses unless CURRENT.
4. **Rick auto-dispatch** — on successful wake (after unlock) + auto-sync STEP5: verify SHA256 / PR / BASE / HEAD / COMPLETE / Supervisor / channel `1555002829209600060`, post once via live-dispatch only if identity CURRENT. Dispatch only — never merge/approve. STALE or verify-fail → no post + durable CC report under `rick-gate-auto-dispatch-reports/`.

# Superseded gates (REUSE_FORBIDDEN)

`dhg_9ec9ece6c3ae4450`, `dhg_8057f4032006919b`

# Tests

- `node --import tsx scripts/rick-discord-auto-dispatch-gates-smoke.ts` PASS
- `node --import tsx scripts/rick-post-approve-auto-sync-smoke.ts` PASS

# Next Exact Action

Freeze/Supervisor/new gate/INLINE for tip HEAD of `cursor/discord-identity-autosync-gate-693d`. Michael's only gate action after publish = Approve click (Rick auto-posts when identity CURRENT).

# Authority Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · HOURLY_UNATTENDED_POLLING=OFF · auto-dispatch never merges/approves · nested wake-verify PASS only when parent marks nested
