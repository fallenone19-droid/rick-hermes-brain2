# Rick Development Notifications — Production Dedupe & Accurate Status

**Date:** 2026-09-08  
**Status:** PASS  
**Books Stage 6:** PLANNED / NOT APPROVED

## What changed

1. **Persistent Discord dedupe** via `deliveryKey` =
   `sha256(stageId | stopPacketHash | notificationType | destination)`.
   Stored on notification records under `.hermes/memory/`.
   Identical STOP packets → zero additional Discord sends across restart,
   automation retry, and quota-resume re-entry.
2. **Status fields** from StageRun / STOP evidence:
   - Smoke / Audit: `PASS` | `FAIL` | `NOT_REQUIRED`
   - Security / Autonomy: `PASS` | `FAIL` | `NOT_AVAILABLE` / `UNKNOWN`
   - Never invent `PASS`; never show `NOT_RUN` when evidence exists.
3. **Safe ping** removed from production STOP / live-acceptance path.
   Diagnostic only: `npm run discord:diagnostic-ping`.

## Matrix

| Check | Result |
|-------|--------|
| LIVE DISCORD | PASS |
| PERSISTENT CROSS-RUN DEDUPE | PASS |
| RESTART DEDUPE | PASS |
| QUOTA-RESUME DEDUPE | PASS |
| STATUS FIELD ACCURACY | PASS |
| DIAGNOSTIC SAFE-PING ISOLATED | PASS |
| SECRET SAFETY | PASS |
| SECURITY REGRESSION | PASS |
| AUTONOMY REGRESSION | PASS |

## Gates unchanged

PLATFORM WRITES / AUTONOMOUS SPENDING / AUTONOMOUS PUBLISHING / PRODUCTION DEPLOYMENT: DISABLED
