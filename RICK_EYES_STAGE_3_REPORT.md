# Rick Eyes Stage 3 Report — First Genuine Live GENERAL_WEB_SEARCH Adapter

**Status:** PASS (mocked); optional real Brave API skipped (no `BRAVE_SEARCH_API_KEY` in this environment)  
**Date:** 2026-09-07  
**Stop condition:** Stage 3 complete — **do not start Stage 4** until Michael orders it.

---

## 1. Files changed

### New
- `src/lib/rick-research/adapters/types.ts` — provider interface + typed `SearchProviderError`
- `src/lib/rick-research/adapters/brave-search.ts` — Brave Search adapter
- `src/lib/rick-research/execute-search.ts` — capability → router → adapter executor
- `scripts/rick-eyes-stage3-smoke.ts`
- `scripts/rick-eyes-stage3-capability-audit.ts`
- `KNOWN_PREEXISTING_TEST_FAILURES.md`
- `RICK_EYES_STAGE_3_REPORT.md` (this file)
- `RICK_EYES_STAGE_3_AUDIT.md`

### Updated
- `src/lib/rick-research/registry.ts` — `brave_search` descriptor
- `src/lib/rick-research/pipeline.ts` — live/mixed path via `executeResearchSearch`; no silent fixture fallback
- `src/lib/rick-research/index.ts` — exports
- `src/lib/rick-core/tools.ts` — `research_run` live/mixed uses `formatLiveResearchReport`
- `.env.local.example`, `hermes/.env.example` — `BRAVE_SEARCH_API_KEY=`
- `package.json` — `smoke:eyes-stage3`, `audit:eyes-stage3`
- Stage 1/2 audit/smoke scripts — Brave-aware without breaking offline regressions
- `rick/ACTIVE-PHASE.md`, `CONTINUE.md`

---

## 2. Brave adapter architecture

```text
Rick / research_run(mode=live)
  → runResearch
  → executeResearchSearch
  → routeResearchCapability(GENERAL_WEB_SEARCH, requireLive)
  → braveWebSearch (adapters/brave-search.ts)
  → Brave HTTP API
  → normalizeBraveResults → ResearchEvidence[] (dataKind=LIVE)
```

No other Rick module imports Brave HTTP details. Opportunity/Books/Video call `runResearch` only.

---

## 3. Registry changes

| Field | Value |
|-------|--------|
| id | `brave_search` |
| capabilities | `GENERAL_WEB_SEARCH` only |
| outputDataKinds | `LIVE` |
| supportsModes | `live`, `mixed` |
| requiresCredentials | true |
| credentialEnvVars | `BRAVE_SEARCH_API_KEY` (name only) |
| enabled | true (available only when key present) |
| legacyExcludeFromCollect | true |

`future_web_search` remains **disabled** for Stage 2 DISABLED-rejection integrity.  
`test_cached_web_search` remains for requireLive rejection of CACHED-only.

---

## 4. Execution path

1. Validate/route capability (`requireLive` in live mode)
2. Select `brave_search` when credentials OK
3. Call Brave with bounded timeout (12s)
4. Normalize → LIVE evidence (dedupe URLs)
5. Merge into `ResearchRun` (fixture path untouched for `mode=fixture`)

Live failure → `status: failed`, `LIVE RESEARCH FAILED`, **empty evidence** (no fixtures).

---

## 5. Credential handling

- Read only from `process.env.BRAVE_SEARCH_API_KEY` in server/adapter code
- Never logged, never in evidence/metadata, never in introspection blobs
- Example env files list empty placeholder only
- No client (`tsx`/`jsx`) imports of adapter / executor / env var

---

## 6. Error behavior

Typed `SearchProviderError` codes:

`MISSING_CREDENTIALS` · `AUTHENTICATION_FAILED` · `RATE_LIMITED` · `PROVIDER_UNAVAILABLE` · `NETWORK_ERROR` · `INVALID_RESPONSE` · `INVALID_QUERY` · `NO_RESULTS`

`NO_RESULTS` ≠ provider failure. Executor status distinguishes `NO_RESULTS` / `FAILED` / `UNAVAILABLE`.

---

## 7. Evidence normalization

Each Brave hit → Stage 1 `ResearchEvidence`:

- `dataKind: LIVE`
- `sourceName` = destination domain
- `url` = destination URL
- `retrievedAt` = ISO at retrieval
- `claims: []` (Stage 6 later)
- `metadata.searchProvider: "brave"`, `destinationDomain`, `providerRank`

---

## 8. No-fallback proof

Critical smoke/audit:

> Brave HTTP 503 + fixtures available + `mode=live` → `failed` + `LIVE RESEARCH FAILED` + zero FIXTURE/LIVE-from-fixture evidence.

---

## 9. Test results

| Script | Result |
|--------|--------|
| `smoke:eyes-stage3` | PASS |
| `audit:eyes-stage3` | **14 PASS / 1 PARTIAL** (optional real API skipped) / 0 GAP |
| `smoke:eyes-stage1` | PASS |
| `audit:eyes-stage1` | PASS |
| `smoke:eyes-stage2` | PASS |
| `audit:eyes-stage2` | PASS |
| `smoke:phase2` | PASS |
| `audit:phase2` | PASS (1 PARTIAL on live mode note — expected) |

---

## 10. Optional real API test

**Skipped** — `BRAVE_SEARCH_API_KEY` not configured in this environment.

When Michael sets the key, run:

```bash
BRAVE_SEARCH_API_KEY=… npm run audit:eyes-stage3
```

One controlled query: `artificial intelligence news`.

---

## 11. Capability matrix (after Stage 3)

| Capability | LIVE |
|------------|------|
| GENERAL_WEB_SEARCH | **YES — Brave** (when key set) |
| PAGE_FETCH | YES — Wikipedia static URL |
| MARKET_RESEARCH | not fully live |
| NEWS_SEARCH | not dedicated |
| YOUTUBE_RESEARCH | NO |
| ETSY_RESEARCH | NO |
| BOOK_MARKET_RESEARCH | fixture / not specialized live |
| SOFTWARE_MARKET_RESEARCH | not specialized |

Without key: GENERAL_WEB_SEARCH → Declared yes / Registered yes / Available **no** / `MISSING_CREDENTIALS`.

---

## 12. Known limitations

- Search snippets only — no deep page extraction (Stage 4)
- No Tavily / multi-provider / query planner / claim extraction / synthesis
- Opportunity ranking still heuristic from keyword signals
- Real Brave API not exercised in this run

---

## 13. Regression results

Eyes Stage 1–3 + Phase 2: green.  
Pre-existing Phase 3/4/foundation failures: see `KNOWN_PREEXISTING_TEST_FAILURES.md` (not Stage 3 regressions).

---

## 14. Stage 4 readiness

Stage 3 DoD met for mocked path. Ready for Michael review.

**STOP.** Do not implement Stage 4 page retrieval expansion, Tavily, multi-provider search, claim extraction, or opportunity ranking changes until ordered.
