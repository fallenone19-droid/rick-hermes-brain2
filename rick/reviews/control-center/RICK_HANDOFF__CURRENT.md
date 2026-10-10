# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-10T14:16:00Z
CURRENT_STAGE=VAULT_LAND_DEDUPE
BRANCH=cursor/land-journal-dedupe-693d
PR=475
PR_URL=https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/475
HEAD=docs commit on cursor/land-journal-dedupe-693d that records PR 475
BASE=main
BASE_SHA=b011cba24b123bf6dfe1d22aef50f8fe71171320
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
ONE_GATE_AT_A_TIME=YES
```

# Current Status

PR 474 is on main `b011cba2`. Discord is ACTIVE_VERIFIED_CURRENT.

The wake that runs on this PC starts `C:\Users\falle\OneDrive\Desktop\rick-hermes-brain\scripts\rick-post-approve-auto-sync.ps1`. PR 474's own job had already loaded the previous copy of that script. That copy writes a vault line only when the whole job passes. Activate failed closed while identity was already current, so Lands.md got no 474 line. Manual journal runs then wrote 473 three times.

This branch:
- The post-land script still journals after sync. A status event for a commit that is already the verified current commit also writes the land line.
- Repeat land lines for the same PR and commit are ignored. Existing duplicates are collapsed.
- The journal script already rewrote the live vault: one line each for 471, 472, 473, and 474. `VAULT_DELETE=NO`.

The proof is this PR's land. Within a minute of Approve, Lands.md must gain exactly one line for this PR.

# Next Exact Action

Approve this PR's gate in #ricks-approvals. Chat that can act waits until the land line appears once.
