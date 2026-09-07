# RICK EYES — STAGE 1 AUDIT

**Plan:** Rick Needs Eyes — Live Research Engine  
**Stage:** 1 — Research Data Contract  
**Date:** 2026-09-07 (re-audit)  
**Grade:** **33 PASS / 0 PARTIAL / 0 GAP**

## Commands

```bash
npm run smoke:eyes-stage1   # PASS
npm run audit:eyes-stage1   # 33P / 0Part / 0Gap
npm run smoke:phase2        # PASS
npm run audit:phase2        # 26P / 1Part / 0Gap (live adapters PARTIAL — pre-Stage 3)
```

## Verdict

Stage 1 **PASS**. The research data contract is in place and verified:

- `ResearchMode` (run) ≠ `ResearchDataKind` (piece)
- LIVE / FIXTURE / HEURISTIC / UNKNOWN / REPORTED / INFERENCE remain distinct
- Fixture cannot masquerade as LIVE
- Scores carry `basis: HEURISTIC`
- Book + Video consumers still run
- Stage 2 (registry / live search) **not** started

## Checklist (capability audit)

| Item | Status |
|------|--------|
| modules types/normalize/ids/pipeline/score | PASS |
| ResearchDataKind (8) | PASS |
| ResearchMode vs DataKind separated | PASS |
| ResearchSourceType | PASS |
| ResearchRunStatus (5) | PASS |
| ResearchEvidence LIVE shape | PASS |
| FIXTURE labeled | PASS |
| fixture ≠ LIVE guard | PASS |
| UNKNOWN first-class | PASS |
| EvidenceScore HEURISTIC + 0–1 bounds | PASS |
| claims retain / cannot detach evidenceIds | PASS |
| raw vs interpretation separated | PASS |
| ResearchConflict contract only | PASS |
| CollectedDoc → normalize | PASS |
| ResearchRun Stage 1 fields | PASS |
| conflicts/unknowns persist | PASS |
| scores HEURISTIC basis | PASS |
| LIVE requirements prepared | PASS |
| ISO timestamps + ID prefixes | PASS |
| DoD five concepts distinct | PASS |
| book/video consumers | PASS |
| Stage 2 not started | PASS |
| Stage 1 report present | PASS |

## Known out-of-scope (not gaps)

- Live multi-source search → Stage 3
- Capability source registry → Stage 2
- Conflict detection engine → Stage 12
- Opportunity/Etsy wiring → Stage 15+

## Stop

Re-audit complete. **No Stage 2 until Michael orders it.**
