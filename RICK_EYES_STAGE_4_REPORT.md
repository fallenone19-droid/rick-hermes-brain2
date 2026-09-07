# Rick Eyes Stage 4 Report — Page Retrieval & Content Extraction

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Stage 4 complete — **do not start Stage 5** until Michael orders it.

---

## 1. Files changed

### New
- `src/lib/rick-research/adapters/page-fetch-types.ts`
- `src/lib/rick-research/adapters/url-safety.ts`
- `src/lib/rick-research/adapters/html-extract.ts`
- `src/lib/rick-research/adapters/page-fetch.ts`
- `src/lib/rick-research/execute-page-fetch.ts`
- `scripts/rick-eyes-stage4-smoke.ts`
- `scripts/rick-eyes-stage4-capability-audit.ts`
- `RICK_EYES_STAGE_4_REPORT.md` / `RICK_EYES_STAGE_4_AUDIT.md`

### Updated
- `src/lib/rick-research/registry.ts` — `web_page_fetch` PAGE_FETCH source
- `src/lib/rick-research/pipeline.ts` — search → page fetch + provenance + partial status
- `src/lib/rick-research/collect.ts` — known-URL web collect uses Stage 4 adapter
- `src/lib/rick-research/adapters/brave-search.ts` — `evidenceKind: SEARCH_RESULT`
- `src/lib/rick-research/index.ts` — exports
- `package.json` — `smoke:eyes-stage4` / `audit:eyes-stage4` + `node-html-parser`
- Stage 3 smoke — `fetchPages: false` for search-only Stage 3 liveOK
- `rick/ACTIVE-PHASE.md`, `CONTINUE.md`

---

## 2. Fetch architecture

```text
PAGE_FETCH
  → routeResearchCapability
  → web_page_fetch adapter
  → validateResearchPageUrl (SSRF)
  → fetch (manual redirects, hop re-validated)
  → content-type gate
  → extract
  → ResearchEvidence (PAGE_CONTENT, LIVE)
```

Multi-page: `executePageFetches` with concurrency default **4**, max pages default **5**.

---

## 3. Extraction architecture

- Primary: `node-html-parser` (structured DOM walk; strip script/style/nav/footer/etc.)
- Prefer `main` / `article` / `[role=main]`
- Plain text / markdown / json content-types supported
- Regex strip **only** as last-resort fallback
- PDF/images/binary → `UNSUPPORTED_CONTENT`

---

## 4. URL / security protections

Reject before HTTP:
- Non-http(s) schemes (`file:`, `javascript:`, `data:`, `ftp:`, …)
- `localhost`, `*.local`, `*.internal`, metadata hostnames
- Private/loopback IPv4 (`127/8`, `10/8`, `172.16–31`, `192.168/16`, `169.254/16`, CGNAT)
- Local/ULA/link-local IPv6 (`::1`, `fc/fd`, `fe80`)
- Embedded URL credentials
- Redirect hops re-validated (never follow into private targets)

**Critical:** `http://127.0.0.1/...` → `BLOCKED_PRIVATE_TARGET` with **zero** HTTP requests.

---

## 5. Response limits (defaults)

| Limit | Value |
|-------|-------|
| Timeout | 12_000 ms |
| Max response body | 1.5 MB |
| Max redirects | 5 |
| Max extracted text | 40_000 chars |
| Min useful text | 40 chars |
| Concurrency | 4 |
| Max pages / run | 5 |

Truncation sets `truncated: true` explicitly (never silent).

---

## 6. Redirect handling

`redirect: "manual"` — each Location resolved relative to current URL, SSRF-checked, then followed.  
Preserves `requestedUrl` and `finalUrl` on evidence metadata.

---

## 7. Provenance

Page evidence metadata:

- `evidenceKind: "PAGE_CONTENT"`
- `discoveredFromEvidenceId` → Stage 3 search evidence id
- `searchTitle` (provider title, not page-verified)
- `requestedUrl` / `finalUrl` / `contentType` / `truncated`

Search evidence keeps `evidenceKind: "SEARCH_RESULT"` and is **not** overwritten.

---

## 8. Search vs page separation

Snippet claim (“Market grew 400%”) stays on search evidence.  
Fetched page text is separate LIVE `PAGE_CONTENT`. Stage 4 does **not** promote snippets into page-verified claims.

---

## 9. Multi-page behavior

Top N search URLs → bounded concurrent fetches.  
URL-normalized dedupe within a run.  
One blocked/timeout page does not abort the batch.

---

## 10. Partial / failure behavior

| Situation | Run status |
|-----------|------------|
| Some pages OK, some fail | `partial` |
| Search OK, all pages fail | `partial` + explicit “could not be verified/read” warning |
| Search fails (live) | `failed` (Stage 3, no fixture fallback) |
| Fixture mode | unchanged |

---

## 11. Tests

`npm run smoke:eyes-stage4` — PASS (SSRF, redirects, extract, multi-page, provenance, integrity)  
`npm run audit:eyes-stage4` — PASS

---

## 12. Regression results

| Script | Result |
|--------|--------|
| eyes-stage1 smoke/audit | PASS |
| eyes-stage2 smoke/audit | PASS |
| eyes-stage3 smoke/audit | PASS (1 PARTIAL: optional Brave key skipped) |
| eyes-stage4 smoke/audit | PASS |
| phase2 smoke/audit | PASS |

Pre-existing Phase 3/4/foundation failures: still documented in `KNOWN_PREEXISTING_TEST_FAILURES.md`.

---

## 13. Known limitations

- Not browser-grade extraction (no JS rendering / CAPTCHA / paywall bypass — by design)
- No PDF ingestion
- DNS rebinding not fully covered (literal IP/hostname guards only)
- No Stage 5 credibility scores
- No claim extraction / synthesis

---

## 14. Stage 5 readiness

Stage 4 DoD met. Ready for Michael review before credibility scoring.

**STOP.** Do not implement Stage 5+ until ordered.
