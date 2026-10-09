# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T23:12:00Z
CURRENT_STAGE=CC_RESTART_ON_SYNC
BRANCH=cursor/cc-restart-on-sync-693d
PR=pending
HEAD=branch tip containing this handoff
BASE=main
BASE_SHA=04770d35b6a490374f9cfd1f29ae9b92d0177350
DISCORD=ACTIVE_VERIFIED_CURRENT
verifiedCommit=04770d35b6a490374f9cfd1f29ae9b92d0177350
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
ONE_GATE_AT_A_TIME=YES
```

# Current Status

Command Center on this PC was still the process started at 21:08Z. Its working directory was the deleted sync stage `cc-sync-stage-67c5ca0260a0-48603.prev`. Disk and the payload were already main `04770d35`, synced at 22:53Z. `/api/health` reported that new commit because it re-reads the manifest. Chat against that old process returned 200, but it was not the landed code.

A graceful stop plus keepalive started pid 82159 at 23:09:40Z with cwd `/home/omni/rick-canonical-runtime/control-center`. `hey rick` then returned 200 in about 4s, route `llm`, on commit `04770d35`.

This branch makes a successful sync stop that node and let keepalive start the new code. Health shows the running commit against the synced commit. The open page reloads itself after the listener returns. No reinstall.

# Next Exact Action

Approve this branch's gate in #ricks-approvals. Vault journal, Health Fix, and chat that can act stay ungated until it lands.
