# RICK BRAVE LIVE ACCEPTANCE

**Date:** 2026-09-07T18:38:27Z  
**Overall:** FAIL

```text
configured: YES
```

```text
EXPECTED BRAVE ENV SOURCE: /workspace/.env.local → process.env.BRAVE_SEARCH_API_KEY
SERVER_ONLY = PASS
Rick server: restarted (Next loaded Environments: .env.local)
```

---

## Security gate

```text
Security gate:                PASS
securityReady: true
providerAllowed: true
credentialsPresent: true
pre-request provider_state: READY
gateCode: CYBERSECURITY_READY
```

Outbound HTTPS request was made to `api.search.brave.com` only.

---

## Acceptance matrix

```text
BRAVE LIVE SEARCH:            FAIL
Security gate:                PASS
Real provider response:       FAIL
LIVE labeling:                FAIL
Fixture contamination:        PASS (no fixture fallback)
Secret leakage:               PASS
PAGE_FETCH chain:             NOT RUN
Eyes provenance:              NOT RUN
Stage 11 freshness:           NOT RUN
Stage 12 conflict handling:   NOT RUN
Stage 13 verification:        NOT RUN
Opportunity live research:    NOT RUN
```

```text
RAW BRAVE KEY MATCHES: 0
```

Brave API response (sanitized):

```text
HTTP 422
code: SUBSCRIPTION_TOKEN_INVALID
Mapped error: AUTHENTICATION_FAILED
```

---

## Provider final status

```text
Live provider credential configured: YES
Real Brave request verified:         NO
Provider status:                      FAILED
Ready for current-market research:   NO
```

---

## What Michael should do next (no chat paste)

1. Open Brave Search API dashboard and copy the **full** Search API subscription token.
2. Replace the value in `/workspace/.env.local` on the line `BRAVE_SEARCH_API_KEY=...`
3. Save the file (keep it gitignored).
4. Ask the agent to rerun `npm run test:brave-live`.

Non-secret hint: the stored token looks **shorter than a typical Brave Search key** (those often begin with `BSA` and are longer). A truncated or wrong token produces exactly this Brave error.

---

## Capability scores

**Not re-scored upward** — live Brave not verified.
