# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-10T20:30:00Z
CURRENT_STAGE=WAITING_SUPERVISOR_THEN_GATE
BRANCH=cursor/cc-nav-coming-soon-4b54
BASE=main
ROADMAP_ITEM=cc-nav-coming-soon
TASK_ID=rt_444dbd5fc6a6
MERGE_AUTHORIZED=NO
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
```

# Current Status

Nav Coming soon section implemented. Empty / not-connected pages move into a collapsible **Coming soon** group at the bottom of the sidebar and return to the main nav when they have real data. No pages or routes deleted.

# Scope

1. `control-center/lib/nav.js` — `navPageReadiness`, `partitionNavForComingSoon`
2. `control-center/lib/layout.js` — render collapsible Coming soon
3. `control-center/public/styles.css` — Coming soon styles
4. `control-center/test/nav-coming-soon.test.js` — unit + sidebar render

# Next Exact Action

Freeze COMPLETE → Supervisor → mint gate (`discord_message_id` null) → publish `refs/rick-gates/<gate_id>` → wait Discord APPROVE. Do not merge from this chat.
