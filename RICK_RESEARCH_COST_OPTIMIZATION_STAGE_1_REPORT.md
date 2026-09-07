# RICK RESEARCH COST OPTIMIZATION — STAGE 1 REPORT

**Date:** 2026-09-07  
**STOP:** No extra search providers · no unrestricted browser automation · no purchasing/publishing · no financial autonomy raise · no marketplace APIs for this stage · no aggressive crawling

---

## Outcome

```text
RESEARCH COST OPTIMIZATION STAGE 1: PASS
```

Rick escalates research access by cost: **cache → known URL fetch → Brave discovery → PAGE_FETCH → browser (represented as ESCALATION_REQUIRED)**. Brave remains for discovery. Eyes verification / Stage 13 are not weakened.

---

## Hierarchy delivered

```text
TIER 0 — ResearchRuns / historical evidence (Stage 11 reuse)
TIER 1 — Known authoritative URL direct PAGE_FETCH
TIER 2 — Brave Search discovery
TIER 3 — PAGE_FETCH + clean extract + chunk rank
TIER 4 — Lightweight browser → ESCALATION_REQUIRED (not enabled)
TIER 5 — Full browser → UNAVAILABLE
```

## Module

`src/lib/rick-research/cost/`

| File | Role |
|------|------|
| `router.ts` | `planResearchAccess` — ResearchAccessRouter |
| `known-sources.ts` | Data-driven known URL registry + mode inference |
| `chunk.ts` | Clean chunking + local BM25-like ranking |
| `change-detect.ts` | UNCHANGED / CONTENT_UNCHANGED / MEANINGFUL_CONTENT_CHANGED |
| `source-cache.ts` | Clean-content cache + history + negative cache |
| `accounting.ts` | Per-run cost ledger + Control Deck snapshot |

Wired into `runResearch` (`costOptimize` default on for live/mixed). Scout uses `DISCOVERY` vs `MONITORING` access modes.

---

## Representative metrics (methodology)

From Stage 1 smoke (fixture/unit + routing plans; not cherry-picked live dollars):

| Metric | Result |
|--------|--------|
| Known-policy question | Brave skip planned when official URLs match |
| Discovery question | Brave required |
| HTML clean | Scripts/nav stripped; specs/tables retained |
| Chunk ranking | Spec chunks preferred over marketing |
| Token estimate | `ceil(chars/4)` delta only — **no fake $ savings** |
| JS shell | `JS_REQUIRED` — not labeled success |
| Change detect | Layout-only vs meaningful distinguished |

Live Brave still works when discovery/quality override requires it (existing `test:brave-live` / scout live path).

---

## Score impact (honest)

| Capability | Before | After | Gap to 90 | Notes |
| ---------- | -----: | ----: | --------: | ----- |
| Research | 82 | **85** | 5 | Cache/known-URL routing; quality still overrides cost |
| Automation | 28 | **32** | 58 | Cheaper research loops; not business-ops automation |
| Opportunity Discovery | 84 | **85** | 5 | Scout MONITORING avoids needless Brave on known opps |
| Trend Analysis | 72 | **72** | 18 | Consumes cheaper research; no native time-series yet |
| Research Efficiency (new) | — | **70** | 20 | Tiering + chunking; browser tier + HTTP 304 still thin |

---

## Verify

```bash
npm run smoke:research-cost-stage1
npm run audit:research-cost-stage1
npm run security:regression
npm run audit:autonomy-enforcement
npm run smoke:trend-stage1
npm run smoke:opportunity-scout-stage1
```

---

## STOP

Stage 1 complete. Michael + ChatGPT review before Cost Stage 2 or browser enablement.
