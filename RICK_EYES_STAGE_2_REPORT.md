# RICK EYES — STAGE 2 REPORT

**Plan:** Rick Needs Eyes — Live Research Engine  
**Stage:** 2 — Capability-Based Source Registry & Research Router  
**Date:** 2026-09-07  
**Status:** **PASS** — stopped before Stage 3 (no live search provider)

---

## 1. Existing architecture reused

- Extended Stage 1 types (`ResearchMode`, `ResearchDataKind`, `ResearchSourceType`, `EvidenceScore`)
- Migrated `SOURCE_REGISTRY` / `sourcesForMode()` / `getSource()` to derive from descriptors
- Kept `CollectedDoc` → collect → pipeline → opportunity card path unchanged for fixture runs
- Did **not** replace Phase 2 tools or Book/Video consumers

---

## 2. Files changed

| File | Role |
|------|------|
| `src/lib/rick-research/types.ts` | `ResearchCapability`, descriptors, route/availability/introspection types |
| `src/lib/rick-research/registry.ts` | **New** — canonical descriptors + integrity |
| `src/lib/rick-research/router.ts` | **New** — route / availability / introspection |
| `src/lib/rick-research/sources.ts` | Thin re-export compat layer |
| `src/lib/rick-research/index.ts` | Exports |
| `scripts/rick-eyes-stage2-smoke.ts` | Smoke (Tests 1–21 + demos) |
| `scripts/rick-eyes-stage2-capability-audit.ts` | Capability audit |
| `package.json` | `smoke:eyes-stage2`, `audit:eyes-stage2` |
| `scripts/rick-eyes-stage1-capability-audit.ts` | Stage-3 gate (registry is now Stage 2) |

---

## 3. Research capabilities defined

```text
GENERAL_WEB_SEARCH
PAGE_FETCH
NEWS_SEARCH
MARKET_RESEARCH
TREND_RESEARCH
COMPETITOR_RESEARCH
PRICE_RESEARCH
YOUTUBE_RESEARCH
ETSY_RESEARCH
BOOK_MARKET_RESEARCH
SOFTWARE_MARKET_RESEARCH
CUSTOMER_PAIN_RESEARCH
```

Declared ≠ available.

---

## 4. Registry design

`ResearchSourceDescriptor` advertises:

- id, name, sourceType, kind  
- capabilities[], enabled, supportsModes[], outputDataKinds[]  
- requiresCredentials + credentialEnvVars (**names only**)  
- trustWeight / trustScore (basis HEURISTIC)  
- freshness hints, description, metadata  

`SOURCE_DESCRIPTOR_REGISTRY` is canonical.  
`SOURCE_REGISTRY` is the legacy `ResearchSource[]` projection (excludes disabled placeholder from default collect).

---

## 5. Sources registered

| ID | Kind | Enabled | Notes |
|----|------|---------|-------|
| `fixture_preschool_patterns` | fixture | yes | Offline market/book/trend fixture |
| `fixture_yt_kids_constraints` | fixture | yes | Policy fixture; fixture YOUTUBE_RESEARCH only |
| `web_wikipedia_childrens_lit` | web | yes | Known-URL **PAGE_FETCH** only |
| `manual_user` | manual | yes | ESTIMATE notes |
| `future_web_search` | web/api placeholder | **no** | Declares GENERAL_WEB_SEARCH; needs `SEARCH_API_KEY`; disabled |

---

## 6. Actual capabilities of each source

| Source | Capabilities | Output kinds | Modes |
|--------|--------------|--------------|-------|
| fixture_preschool_patterns | MARKET_RESEARCH, BOOK_MARKET_RESEARCH, TREND_RESEARCH | FIXTURE | fixture, mixed |
| fixture_yt_kids_constraints | MARKET_RESEARCH, YOUTUBE_RESEARCH, BOOK_MARKET_RESEARCH | FIXTURE | fixture, mixed |
| web_wikipedia_childrens_lit | **PAGE_FETCH only** | LIVE | live, mixed |
| manual_user | MARKET_RESEARCH, CUSTOMER_PAIN_RESEARCH | ESTIMATE | fixture, live, mixed |
| future_web_search | GENERAL_WEB_SEARCH | LIVE | live, mixed (disabled) |

**Critical accuracy:** Wikipedia does **not** advertise `GENERAL_WEB_SEARCH`.

---

## 7. Router rules

`routeResearchCapability({ capability, mode, requireLive?, … })`

- A: capability match only  
- B: enabled only  
- C: mode support  
- D: `requireLive` rejects fixtures  
- E: missing credentials → unavailable  
- F: fixture mode may select fixtures  
- G: mixed allowed only via supportsModes (no silent live→fixture)  
- H: live failure never becomes fixture routing  

Default `fallbackPolicy: "none"`.

Deterministic sort: preferred → trustWeight desc → registry order.

---

## 8. Availability rules

Reasons: `DISABLED`, `MISSING_CREDENTIALS`, `CAPABILITY_NOT_SUPPORTED`, `MODE_NOT_SUPPORTED`, `REQUIRE_LIVE_REJECTS_FIXTURE`, `REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT`, `BELOW_MIN_TRUST`.

---

## 9. Credential handling

- Registry stores env var **names** only (`SEARCH_API_KEY`)
- Availability checks `process.env[name]` presence
- Values never written to reasons, evidence, logs, or tool output in Stage 2

---

## 10. Mode / fallback protections

```text
GENERAL_WEB_SEARCH + live + requireLive:true
→ UNAVAILABLE
→ selectedSources: []
→ warning: Fixture fallback is forbidden
```

This is a deliberate PASS (Rick knows he lacks a search eye).

---

## 11. Introspection output (excerpt)

```text
GENERAL_WEB_SEARCH — Declared: yes — Live adapters: 0 — Status: UNAVAILABLE
PAGE_FETCH — Declared: yes — Live adapters: 1 — Status: AVAILABLE
MARKET_RESEARCH — Declared: yes — Fixture adapters: 2 — Live: 0 — Status: FIXTURE_ONLY
YOUTUBE_RESEARCH — Declared: yes — Live adapters: 0 — Status: FIXTURE_ONLY
```

---

## 12. Tests added

- `npm run smoke:eyes-stage2`
- `npm run audit:eyes-stage2`

---

## 13. Test results

| Command | Result |
|---------|--------|
| `smoke:eyes-stage2` | **PASS** (Tests 1–21 + demos A–E; critical Test 13 PASS) |
| `audit:eyes-stage2` | **17 PASS / 0 PARTIAL / 0 GAP** |

---

## 14. Regression results

| Command | Result |
|---------|--------|
| `smoke:eyes-stage1` | PASS |
| `audit:eyes-stage1` | PASS (0 GAP; Stage-3 gate updated) |
| `smoke:phase2` | PASS |
| `audit:phase2` | 26P / 1Part / 0Gap (live adapters PARTIAL — expected) |
| Book/Video via Stage 2 Tests 20–21 | PASS |
| `smoke:phase3` / `phase4` | **Pre-existing FAIL** — STRAY copy expects “Phase 6” wording (unrelated to Eyes) |
| `smoke:foundation` | **Pre-existing FAIL** — `ACTIVE-PHASE` not on foundation (tracker now Eyes) |

---

## 15. Known limitations

- No real `GENERAL_WEB_SEARCH` provider (Stage 3)
- PAGE_FETCH is one static Wikipedia URL — not query-driven
- Router does not execute fetches/searches
- Opportunity / Etsy / Coding / Command not wired to router
- `future_web_search` is an intentional disabled placeholder

---

## 16. Stage 3 readiness

Stage 2 socket is ready. Stage 3 may:

1. Enable a real search adapter advertising `GENERAL_WEB_SEARCH`
2. Set credentials via env (names already reserved)
3. Keep `requireLive` + no silent fixture fallback
4. Emit Stage 1 `ResearchEvidence` with `dataKind: LIVE`

**Do not start Stage 3 until Michael orders it.**

---

## Capability matrix

| Capability | Declared | Fixture | Live | Cached | Provider |
|------------|----------|---------|------|--------|----------|
| GENERAL_WEB_SEARCH | Yes | No | No | No | `future_web_search` (disabled) |
| PAGE_FETCH | Yes | No | Yes | No | `web_wikipedia_childrens_lit` |
| NEWS_SEARCH | Yes | No | No | No | none |
| MARKET_RESEARCH | Yes | Yes | No* | No | fixtures + manual ESTIMATE |
| TREND_RESEARCH | Yes | Yes | No | No | fixture_preschool_patterns |
| COMPETITOR_RESEARCH | Yes | No | No | No | none |
| PRICE_RESEARCH | Yes | No | No | No | none |
| YOUTUBE_RESEARCH | Yes | Yes | No | No | fixture_yt_kids_constraints only |
| ETSY_RESEARCH | Yes | No | No | No | none |
| BOOK_MARKET_RESEARCH | Yes | Yes | No | No | fixtures |
| SOFTWARE_MARKET_RESEARCH | Yes | No | No | No | none |
| CUSTOMER_PAIN_RESEARCH | Yes | No** | No | No | manual_user (ESTIMATE) |

\* Manual ESTIMATE is not LIVE.  
\*\* Manual is ESTIMATE, not FIXTURE.

---

## Stop

Stage 2 complete. Awaiting review before Stage 3 vendor choice.
