# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T00:20:00Z
CURRENT_STAGE=PR444_LANDED_POSTFIX_IDENTITY_AUTODISPATCH
BRANCH=cursor/discord-identity-autosync-gate-693d
BASE=main
LANDED_PR=444
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
```

# Current Status

**PR444 landed on main via cloud path.** Bound HEAD on main. Windows wake left gate APPROVED (skip worked). Follow-up: Discord identity re-activate after sync + refuse gate post unless CURRENT + Rick auto-dispatch planner.

# Merge Receipt (PR444)

| Field | Value |
| --- | --- |
| PR | 444 |
| Bound HEAD | `7a02b5a0b36ab07112ae57753a4e78b62911f81c` |
| COMPLETE | `70881332417e44a38f99e6a2267c94d05dfec4870822b983286c9f57c3fb1ce6` |
| Gate | `dhg_0bda3d34f2faa60a` APPROVED `2026-10-08T23:51:04.555Z` |
| Discord msg | `1557903159869964429` |
| Land commit (`origin/main`) | `53c945feb99c3922015f4ee213fec6a369b163c5` |
| Land method | OWNER_BOOTSTRAP git merge --no-ff + push (Origin `pr merge` refused on hosted agent) |
| Bound head on main | YES (`merge-base --is-ancestor`) |

PC: cloud-land wait should see HEAD on main → queue auto-sync → drain (no manual `sync-hermes`). After sync, identity must return to `ACTIVE_VERIFIED_CURRENT` (fixed in this tip).

# Fixes in this tip (post-land)

1. **Auto-sync re-activates Discord** after canonical sync (always; pass `-ExpectedCommit`; Hermes script preferred). Skip only if `RICK_POST_APPROVE_AUTO_SYNC_SKIP_LIVE_ACTIVATE=1`.
2. **Live-dispatch refuses** unless `DISCORD_RICK_IDENTITY.activationState=ACTIVE_VERIFIED_CURRENT` (blocks silent Approve-dead posts).
3. **Rick auto-dispatch** planner + PS1 runner (dispatch only, once-only receipt, identity CURRENT required). Hooked as auto-sync STEP5.

# Superseded gates (REUSE_FORBIDDEN)

`dhg_9ec9ece6c3ae4450`, `dhg_8057f4032006919b`

# Next Exact Action

Michael: let PC wake finish cloud-land wait → auto-sync (no paste). Confirm `#ricks-approvals` gets POST-APPROVE AUTO-SYNC PASS and identity CURRENT. Then freeze/Supervisor this identity+autodispatch tip when ready.

# Authority Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · HOURLY_UNATTENDED_POLLING=OFF · auto-dispatch never merges/approves
