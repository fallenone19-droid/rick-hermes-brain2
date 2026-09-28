# RICK HANDOFF — opportunity_engine_repair5_tomb_ts_sync

```
STAGE_ID: opportunity-engine
RUN_ID: repair5-tomb-ts-sync
TIMESTAMP: 2026-09-28T18-45-00Z
RESULT: PASS
HUMAN_ATTENTION_REQUIRED: NO
CURRENT_STAGE: opportunity-engine / repair5_tomb_ts_sync PASS
NEXT_ACTION: Sync Hermes on Windows via scripts/sync-hermes.ps1 if deploying lock changes locally
```

## Summary

Synced `src/lib/rick-opportunity/opportunity-json-lock.ts` with Repair 5 identity-aware tomb protocol already in `control-center/lib/opportunity-json-lock.js`. Removed blind `cleanupRecoveryTombs`; added tomb classification, reconciliation, safe rmdir, updated reclaim/release paths, test hooks/helpers. Default owner remains `hermes`.

## Tests

`npx tsx scripts/rick-opportunity-store-lock-smoke.ts` — 13/13 PASS.

## Pointers

- Branch: `cursor/opportunity-intake-12f1`
- Commit: `88cfbaf`
- File: `src/lib/rick-opportunity/opportunity-json-lock.ts`
