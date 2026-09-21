# RICK HANDOFF — Phase 9 Opportunity Engine (Control Center wire)

```
HANDOFF FILE: rick/reviews/phase-9-opportunity-engine/RICK_HANDOFF__phase-9-opportunity-engine__cc-opp-wire-6fc4545__2026-09-21T18-24-20-000Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: phase-9-opportunity-engine / CC_WIRE_PASS / HUMAN_MERGE_REQUIRED
NEXT ACTION: Michael reviews/merges branch cursor/phase-9-opportunity-engine-d930 (CC Opportunities UI + routes)
```

## Scope

Wire existing `control-center/lib/opportunity-engine.js` into Control Center nav, pages, home, chat, and HTTP routes. No spend/publish invent. Night Shift PRs untouched.

## Branch

```
BRANCH = cursor/phase-9-opportunity-engine-d930
COMMIT = 6fc4545
BASE = origin/main (09a9580 Stage E tip at branch creation)
```

## Files changed

- `control-center/lib/opportunity-engine.js` (new — module already designed; now tracked)
- `control-center/lib/nav.js` — Business → Opportunities
- `control-center/lib/stage-a-pages.js` — `opportunitiesPageHtml` / `opportunityDetailPageHtml`
- `control-center/lib/modern-home.js` — compact Opportunities card
- `control-center/lib/rick-chat.js` — `tryOpportunityChatAnswer` + context lines + `CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY`
- `control-center/server.js` — GET/POST routes with csrf+audit
- `control-center/test/phase9-opportunity.test.js`

## Safety (unchanged / enforced)

```
OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY = NO
LIVE_SPEND_EXECUTION = NO
LIVE_PUBLISH_EXECUTION = NO
CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY = NO
HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC = YES
OPPORTUNITY_TASK_CREATION_USES_CANONICAL_TASK_STORE = YES
```

## Tests

```
node --test test/phase9-opportunity.test.js → 7 PASS / 0 FAIL
stage-a + stage-e modernization suites → 15 PASS / 0 FAIL (regression spot-check)
```

Store isolation: tests set `RICK_ROOT` + `CONTROL_CENTER_DATA_DIR` temp dirs (no workspace `.hermes/memory` pollution).

## Not in this commit

Unrelated dirty tree left unstaged: `src/lib/rick-opportunity/*`, supervisor review JSON dumps.
