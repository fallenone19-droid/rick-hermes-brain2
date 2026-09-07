# Known pre-existing test failures (documented before Rick Eyes Stage 3)

These failures existed **before** Stage 3 (Brave live GENERAL_WEB_SEARCH) and are **not** Stage 3 regressions. Do not treat them as blockers for Eyes Stage 3 PASS.

| Script | Status | Reason |
|--------|--------|--------|
| `npm run smoke:phase3` | PRE-EXISTING | STRAY Phase 6 copy / naming expectations in book smoke assertions |
| `npm run smoke:phase4` | PRE-EXISTING | Same class of STRAY / phase-label assertion drift as Phase 3 |
| `npm run smoke:foundation` | PRE-EXISTING | `ACTIVE-PHASE` tracker no longer matches “Phase 0” foundation expectations (Eyes / locked-plan progress superseded the Phase-0-only text) |

## How to use this file

- If Stage 3 smoke/audit or Stage 1/2 / Phase 2 regressions fail → **investigate as Stage 3**
- If only the scripts above fail with the same historical reasons → **pre-existing; out of Stage 3 scope**

Stage 3 does **not** repair these unless they directly block Brave adapter implementation.
