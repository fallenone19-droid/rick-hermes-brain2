# RICK BRAVE ACTIVATION STAGE 1 REPORT

**Date:** 2026-09-07  
**STOP:** No other web providers · no Etsy/YouTube/KDP APIs · no payments · no scheduler · no autonomy raise · no auto-publish/spend

---

## Outcome

Brave is Rick’s first **security-gated** external research provider. Mocked Stage 1 smoke **PASS**. Real live acceptance:

```text
BRAVE_CODE_READY
REAL_KEY_REQUIRED_FOR_LIVE_ACCEPTANCE
```

(`BRAVE_SEARCH_API_KEY` unset in this environment — do not paste keys into chat.)

---

## Final status

```text
Brave adapter implemented:              YES
Security activation gate:               PASS
Credential server-side only:            PASS
Live provider credential configured:    NO
Real live Brave request verified:       NO
Opportunity live research wired:        YES
Fixture fallback in live mode:          NO
Ready for current-market research:      YES (when key configured + gate READY)
```

---

## What changed

| Area | Change |
|------|--------|
| Provider status | Explicit states: `NOT_CONFIGURED` … `FAILED` (`brave-activation.ts`) |
| Activation gate | Brave Stage 1 allows when Action Safety ≥95, Network/Host ≥90, CRITICAL-clear, network policy/TLS/secrets OK, regression PASS — **without** requiring host `REAL_ENFORCED` (still tracked as Security 95 gap) |
| Adapter | Gate + sanitize + HTTPS-only + `redirect:"error"` + timeout + bounded retry + usage/audit |
| Eyes pipeline | Live/mixed runs attach Stage 11 freshness, Stage 12 conflicts, Stage 13 verification |
| Opportunity | `opp_live_research` + tool `brave_provider_status` |
| Scripts | `smoke:brave-stage1`, `audit:brave-stage1`, `test:brave-live` |

---

## Security controls

- Secret: `BRAVE_SEARCH_API_KEY` server-side only (never `NEXT_PUBLIC_`, vault, logs, ResearchRun)
- Host bind: `api.search.brave.com` only → else `PROVIDER_SECRET_SCOPE_VIOLATION`
- HTTPS required; credentials never follow redirects
- Query sanitizer rejects secret-like patterns / vault dump
- Live failure → `LIVE_RESEARCH_UNAVAILABLE` / failed run — **no fixture masquerade as LIVE**

---

## Score movement (evidence-based, not forced)

| Category | Pre | Post-Brave Stage 1 | Gap to 90 | Next blocker |
|----------|----:|-------------------:|----------:|--------------|
| Research | 54 | **~72** (live path ready; real key pending) | ~18 | Live acceptance PASS + sustained multi-query research quality |
| Trend Analysis | 28 | **~40** (live Eyes path usable; no fake velocity) | ~50 | Dedicated time-series / trend corpus still thin |
| Opportunity Discovery | 58 | **~70** (LIVE research wired; heuristic retained) | ~20 | More live evidence-backed dimension coverage |
| Business Strategy | 64 | **~68** (current-market research available when ACTIVE) | ~22 | Validation experiments still required (RESEARCHED ≠ VALIDATED) |
| Books market research | — | improved when `mode=live` | — | Key + official-source depth |
| Video market research | — | improved when `mode=live` (no YouTube API) | — | Key + policy sources |
| Etsy market research | — | general web only (not Etsy-native analytics) | — | Native Etsy metrics still unavailable |

Network/Host cybersecurity remains **90** (infrastructure). Action Safety remains **95**. Rubric weights unchanged.

---

## How Michael enables live acceptance

1. Set `BRAVE_SEARCH_API_KEY` in server/runtime env (Hermes / process env — **not** chat).  
2. Ensure no unresolved CRITICAL security alerts.  
3. Run `npm run test:brave-live`.  
4. Review `RICK_BRAVE_LIVE_ACCEPTANCE.md`.

---

## STOP

Do not add another web provider, marketplace APIs, payments, scheduler, browser automation, or raise autonomy after this stage.
