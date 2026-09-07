# Rick Eyes Stage 3 Audit

**Verdict:** **PASS** (14P / 1Part / 0Gap on Stage 3 audit; optional live API PARTIAL = skipped)  
**Critical test (no silent fixture fallback):** **PASS**

---

## Checklist

| # | Item | Status | Evidence |
|---|------|--------|----------|
| 1 | Brave in registry | PASS | `brave_search` |
| 2 | Advertises GENERAL_WEB_SEARCH | PASS | capabilities |
| 3 | Advertises LIVE | PASS | outputDataKinds |
| 4 | Missing key → unavailable | PASS | MISSING_CREDENTIALS |
| 5 | Key never in introspection | PASS | secret scrubbed |
| 6 | Mocked search → evidence | PASS | ResearchEvidence[] |
| 7 | dataKind LIVE | PASS | all results |
| 8 | retrievedAt present | PASS | ISO-8601 |
| 9 | Destination URL preserved | PASS | url field |
| 10 | Provider separate from domain | PASS | metadata.searchProvider |
| 11 | URL dedupe | PASS | 3→2 |
| 12 | Empty query rejected | PASS | INVALID_QUERY |
| 13 | Auth error mapped | PASS | AUTHENTICATION_FAILED |
| 14 | Rate limit mapped | PASS | RATE_LIMITED |
| 15 | Network failure mapped | PASS | NETWORK_ERROR |
| 16 | Malformed rejected | PASS | INVALID_RESPONSE |
| 17 | NO_RESULTS distinct | PASS | executor status |
| 18 | Live fail ≠ fixture LIVE | PASS | CRITICAL |
| 19 | Fixture research works | PASS | mode=fixture |
| 20 | Book fixture consumer | PASS | runBookMarket |
| 21 | Video fixture consumer | PASS | runVideoResearch |
| 22 | Stage 1 audit | PASS | regression |
| 23 | Stage 2 audit | PASS | regression |

---

## Architecture integrity

- Only adapter layer knows Brave HTTP / `X-Subscription-Token`
- Executor routes via `routeResearchCapability` before calling Brave
- `research_run` live path surfaces `Research mode: LIVE`, Retrieved, Provider, URLs
- Fixture pipeline unchanged for `mode=fixture`

---

## Security

Repo search for `BRAVE_SEARCH_API_KEY`: env examples + registry name + adapter constant + tests — **no committed secret**.  
No client component imports of Brave adapter.

---

## Pre-existing failures (not Stage 3)

Documented in `KNOWN_PREEXISTING_TEST_FAILURES.md`:

- `smoke:phase3` / `smoke:phase4` — STRAY Phase 6 copy  
- `smoke:foundation` — ACTIVE-PHASE tracker drift  

---

## Stage 4 gate

**STOPPED after Stage 3.** Awaiting Michael before any Stage 4 work.
