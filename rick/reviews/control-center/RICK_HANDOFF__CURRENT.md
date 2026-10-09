# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T21:45:00Z
CURRENT_STAGE=APPROVALS_ONE_STORE
BRANCH=cursor/approvals-one-store-693d
PR=461
HEAD=branch tip containing this handoff
BASE=main
BASE_SHA=67c5ca0260a08175b892b6e4f1473f0e41660098
PRIOR_LAND=PR 460 67c5ca02 CONSUMED dhg_53feedca5d4881ea
VAULT_GATE=dhg_d141dfa47d5532b0 PR 459
DISCORD=ACTIVE_VERIFIED_CURRENT
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
```

# Current Status

PR 460 landed on main as `67c5ca02`. Discord stayed `ACTIVE_VERIFIED_CURRENT`.

PR 459 is the numbered RickVault branch at the commit that contains main. Its gate is `dhg_d141dfa47d5532b0`, channel `1555002829209600060`, verified. Rick posts it. Michael Approves that one first.

This branch is the approvals inbox, rebased onto main. It reads the Hermes Discord gate files. On this PC that store showed consumed `dhg_53feedca5d4881ea` as Landed, the unbound gate as Stale, and one approved gate still waiting on Rick. The Night Shift origin-token card is stale. Approve and Deny write the gate file and do not merge.

# Superseded

Gate `dhg_fc72f4ddb3f75374` is REUSE_FORBIDDEN. The handoff that said PR 459 had no gate is SUPERSEDED.

# Next Exact Action

Publish this branch's gate after the vault gate is on `refs/rick-gates`. Do not wait for 459 to land. Home at a glance starts stacked on this branch and stays ungated.
