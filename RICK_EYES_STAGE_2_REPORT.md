# RICK EYES — STAGE 2 REPORT

**Plan:** Rick Needs Eyes — Live Research Engine  
**Stage:** 2 — Capability-Based Source Registry & Research Router  
**Date:** 2026-09-07 (integrity re-audit)  
**Status:** **PASS** — stopped before Stage 3

---

## Ownership model (one canonical registry)

| Layer | Role |
|-------|------|
| **Canonical** | Private `DESCRIPTORS` → exported as `SOURCE_DESCRIPTOR_REGISTRY` |
| **Derived legacy** | `listLegacySources()` / Proxy `SOURCE_REGISTRY` / `getSource()` / `sourcesForMode()` |

**Rules:**

1. Edit sources only in the canonical descriptor list.
2. `SOURCE_REGISTRY` is a **Proxy** that re-reads `listLegacySources()` on every access — it cannot drift stale.
3. Attempts to mutate `SOURCE_REGISTRY` throw `ResearchContractError`.
4. Placeholders (`future_web_search`, `test_cached_web_search`) set `metadata.legacyExcludeFromCollect` so they stay out of Phase 2 collect lists while remaining routable.
5. `assertLegacyRegistryDerived()` proves every collectible descriptor appears in the legacy view and no orphan legacy IDs exist.

`kind: "web"` never implies `GENERAL_WEB_SEARCH` — only advertised `capabilities[]` matter.

---

## Integrity fixes (this pass)

1. **Single registry ownership** — Proxy-derived `SOURCE_REGISTRY`  
2. **Mode-aware introspection** — `liveAdapters` / `fixtureAdapters` / `availableAdapters` / `status` respect requested mode  
3. **Cached counts clarified** — `cachedAdapters` = available CACHED in mode; `registeredCachedCapableAdapters` = registered with CACHED output  
4. **requireLive rejects CACHED** — `test_cached_web_search` + `REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT`  
5. **manual_user** — ESTIMATE only; cannot make `GENERAL_WEB_SEARCH` status AVAILABLE  
6. **Wikipedia** — `PAGE_FETCH` only  

---

## Files changed (integrity)

| File | Change |
|------|--------|
| `registry.ts` | Ownership model, Proxy SOURCE_REGISTRY, cached test source, `assertLegacyRegistryDerived` |
| `router.ts` | Mode-aware introspection; distinct non-live reject reasons |
| `types.ts` | Introspection fields: `mode`, `registeredCachedCapableAdapters` |
| `sources.ts` / `index.ts` | Re-exports |
| Stage 2 smoke/audit | Scenarios A–F + integrity tests |
| Reports | This file + audit |

---

## Registered sources

| ID | Enabled | Capabilities | Output | Notes |
|----|---------|--------------|--------|-------|
| fixture_preschool_patterns | yes | MARKET/BOOK/TREND | FIXTURE | fixture/mixed |
| fixture_yt_kids_constraints | yes | MARKET/YOUTUBE/BOOK | FIXTURE | fixture/mixed |
| web_wikipedia_childrens_lit | yes | **PAGE_FETCH only** | LIVE | live/mixed |
| manual_user | yes | MARKET, CUSTOMER_PAIN | ESTIMATE | not live search |
| future_web_search | **no** | GENERAL_WEB_SEARCH | LIVE | disabled + credentials |
| test_cached_web_search | yes | GENERAL_WEB_SEARCH | **CACHED** | integrity; requireLive rejects |

---

## Required scenarios (actual results)

| Scenario | Request | Result |
|----------|---------|--------|
| **A** | GENERAL_WEB_SEARCH live requireLive | **UNAVAILABLE** |
| **B** | PAGE_FETCH live | **READY** → wikipedia |
| **C** | YOUTUBE_RESEARCH live | **UNAVAILABLE** |
| **D** | MARKET_RESEARCH fixture | **READY** + fixture adapters |
| **E** | cached-only + requireLive | **UNAVAILABLE** + `REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT` |
| **F** | disabled future_web_search | **UNAVAILABLE** + rejected `DISABLED` |

---

## Distinctions enforced

```text
capability exists
≠ source registered
≠ source enabled
≠ source credentialed
≠ source supports requested mode
≠ source outputs LIVE
≠ source is actually available
```

---

## Test results

| Command | Result |
|---------|--------|
| `smoke:eyes-stage2` | **PASS** (incl. Scenarios A–F) |
| `audit:eyes-stage2` | **24 PASS / 0 PARTIAL / 0 GAP** |
| `smoke:eyes-stage1` | PASS |
| `audit:eyes-stage1` | **33P / 0Part / 0Gap** |
| `smoke:phase2` | PASS |
| `audit:phase2` | 26P / 1Part / 0Gap |
| `smoke:phase3` | **Pre-existing FAIL** (STRAY “Phase 6” wording) |
| `smoke:phase4` | **Pre-existing FAIL** (same) |
| `smoke:foundation` | **Pre-existing FAIL** (ACTIVE-PHASE not foundation) |

---

## Capability matrix (live mode introspection)

| Capability | Declared | Fixture (mode) | Live | Cached avail | Status |
|------------|----------|----------------|------|--------------|--------|
| GENERAL_WEB_SEARCH | Yes | 0 | 0 | 1 (test) | UNAVAILABLE |
| PAGE_FETCH | Yes | 0 | 1 | 0 | AVAILABLE |
| MARKET_RESEARCH | Yes | 0* | 0 | 0 | UNAVAILABLE* |
| YOUTUBE_RESEARCH | Yes | 0* | 0 | 0 | UNAVAILABLE* |
| NEWS/ETSY/… | Yes | 0 | 0 | 0 | UNAVAILABLE |

\* Fixture adapters support `fixture|mixed` only — correctly **not** counted in `mode=live` introspection. Under `mode=fixture`, MARKET_RESEARCH is FIXTURE_ONLY / READY via router.

---

## Stage 3 readiness

Socket ready. **Do not** choose/install a search vendor until Michael orders Stage 3.

---

## Stop

Stage 2 integrity complete. Awaiting review.
