# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T22:05:00Z
CURRENT_STAGE=DISCORD_PARTIAL_MARKER_HEAL
BRANCH=cursor/discord-partial-marker-693d
PR=pending
HEAD=branch tip containing this handoff
BASE=main
BASE_SHA=a35d1b5cddebd07eb2e75ed2c19f5900de728374
PRIOR_LAND=PR 461 a35d1b5c
VAULT_GATE=dhg_d141dfa47d5532b0 STALE GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN REUSE_FORBIDDEN
DISCORD=ACTIVE_VERIFIED_CURRENT
verifiedCommit=a35d1b5cddebd07eb2e75ed2c19f5900de728374
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
ONE_GATE_AT_A_TIME=YES
```

# Current Status

Discord identity on this PC is `ACTIVE_VERIFIED_CURRENT` at installed commit `a35d1b5cddebd07eb2e75ed2c19f5900de728374`. Self-heal printed `STALE_PARTIAL_MARKER_CLEARED=YES` for phase `BEGIN`, then `SELF_HEAL=PASS`.

Root cause: a failed activation writes a `PARTIAL_PROMOTION` marker at phase `BEGIN` and exits without clearing it, so every later self-heal refuses even after sync installs a clean pending identity for a newer commit.

This branch clears that marker when identity is `INSTALLED_PENDING_VERIFICATION` with no verified commit and the marker is phase `BEGIN` or names a different commit. `IDENTITY_PROMOTED` for the same commit still fail-closes. If identity is no longer pending right after the `BEGIN` write, the marker is deleted before the block.

# Superseded

Gate `dhg_d141dfa47d5532b0` is STALE / REUSE_FORBIDDEN. The handoff that told Michael to Approve 459 then 461 is SUPERSEDED. PR 461 has landed. Publish one gate at a time.

# Next Exact Action

Publish this branch's gate only. Rebase PR 459 onto main and leave it ungated until this gate is consumed. Continue PR 462 ungated.
