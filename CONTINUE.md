# Saved progress

**LOCKED PLAN is canon.** See `rick/ACTIVE-PHASE.md`.

## Now
- **Rick Needs Eyes — Stage 3** **PASS** — **STOPPED**
- Brave live `GENERAL_WEB_SEARCH` adapter (server-side `BRAVE_SEARCH_API_KEY`)
- Reports: `RICK_EYES_STAGE_3_REPORT.md`, `RICK_EYES_STAGE_3_AUDIT.md`
- Pre-existing Phase 3/4/foundation failures: `KNOWN_PREEXISTING_TEST_FAILURES.md`

## Verify
```bash
npm run smoke:eyes-stage3
npm run audit:eyes-stage3
# optional real call:
# BRAVE_SEARCH_API_KEY=… npm run audit:eyes-stage3
```

## Do not
- Start Stage 4 / Tavily / claim extraction / multi-source synthesis until Michael orders it
- Silent fixture fallback for live mode
