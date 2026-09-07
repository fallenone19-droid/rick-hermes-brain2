# CONTROL DECK ↔ RICK INTEGRATION AUDIT

**Date:** 2026-09-07  
**Re-verified:** after partial Control Deck upload (`server.js` + root docs)  
**Scope:** Verify both codebases; compare contracts. **No feature work. No merge. No rebuild.**

---

## Scorecard

```text
ORIGINAL CONTROL DECK FOUND:          YES
  (authentic server.js + package metadata; package INCOMPLETE — lib/routes/public missing)

CONTROL DECK RUNS LOCALLY:            NO
  (node fails: Cannot find module './lib/seed.js')

CONTROL DECK HANDOFF DOC FOUND:       YES

RICK CONTROL DECK ANALYTICS BRIDGE FOUND: YES

CURRENT CONTROL DECK → RICK CONTRACT: INCOMPATIBLE

LIVE PLATFORM DATA CURRENTLY AVAILABLE: NO

SAMPLE DATA PRESENT:                  UNKNOWN IN THIS ENV
  (seedSampleData() referenced in server.js; lib/seed.js not uploaded — cannot run)

FIRST-RUN SETUP:                      NOT IMPLEMENTED
  (SETUP/.env.example: hand-edit DASHBOARD_PASSWORD, SESSION_SECRET, RICK_API_KEY before boot)

PLATFORM CONNECTION WIZARD:           PARTIAL
  (server.js routes /settings/instructions + /settings/credentials — handlers not uploaded)

RICK COMMAND CENTER:                  NOT IMPLEMENTED
  (CD nav has Overview/platform/ads/settings only; no Rick sections)

CONTROL DECK INTERNAL READ API:       PARTIAL
  (EXISTS: GET /api/ledger/summary + /api/ledger/platform/:id
   MISSING vs Rick bridge: GET /api/analytics/{businesses,metrics,health})

CONTROL DECK LICENSING:               NOT CONFIGURED
  (code paths /activate + licenseStatus exist; Lemon Squeezy IDs blank in .env.example)

PWA:                                  PARTIAL
  (server.js whitelists manifest/sw/icons; public/ not uploaded)

SECURITY:                             NEEDS REVIEW
  (assertSecureConfig + headers + layered auth visible in server.js; lib/security.js not uploaded)
```

---

## Visibility (this VM)

| Artifact | Location | Status |
|----------|----------|--------|
| Rick | `/workspace` (Next.js Hermes brain) | **Present** |
| Rick CD Analytics Bridge | `/workspace/src/lib/rick-control-deck-analytics/` | **Present** |
| Rick interface contract | `/workspace/RICK_CONTROL_DECK_INTERFACE_CONTRACT.md` | **Present** |
| Control Deck sibling | `/workspace/control-deck/` (not merged into Rick app; gitignored) | **Partial** |
| CD `server.js` | verified authentic hand-rolled router | **Present** |
| CD `lib/`, `routes/`, `public/` | required by server imports | **MISSING** |
| CD handoff | `/workspace/control-deck/CONTROL_DECK_HANDOFF.md` | **Present** |
| CD-side Claude audit | `/workspace/control-deck/CONTROL_DECK_RICK_INTEGRATION_AUDIT.md` | **Present** (outdated on Rick) |

**Boot test:**

```text
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../control-deck/lib/seed.js'
```

---

## Handoff / Claude audit vs actual `server.js`

| Claim | Evidence in uploaded `server.js` | Verdict |
|-------|----------------------------------|---------|
| Hand-rolled `node:http` router | `createServer` + pathname matches | **Confirmed** |
| PWA whitelist static files | `PUBLIC_FILES` map | **Confirmed** (files missing) |
| Sample seed on boot | `seedSampleData()` | **Confirmed call** (impl missing) |
| Browser session + license gates | `requireBrowserAuth`, `requireLicenseBrowser` | **Confirmed** |
| Rick API separate from browser | `requireRickAuth` → `X-Api-Key` | **Confirmed** |
| Rick API paths | `/api/ledger/summary`, `/api/ledger/platform/:id` only | **Confirmed** |
| `/api/analytics/*` | **Not present** | Handoff never claimed these; Rick bridge expects them |
| Auth header Bearer | Rick returns `missing or invalid X-Api-Key` | **Mismatch** with Rick bridge Bearer token |
| Settings credential wizard | `/settings/instructions`, `/settings/credentials` | **Confirmed routes** |
| Ads / OAuth / KDP routes | present in router | **Confirmed routes** (handlers missing) |
| Claude audit §2 “Rick has no task/worker stores” | Written without current Rick repo | **STALE** — Rick now has Analytics, Workers, Feedback, Scout, etc. |

---

## 1. EXISTING CONTROL DECK ARCHITECTURE

**Verified from `server.js` + `.env.example` + CD docs (impl files not yet present):**

```text
control-deck/                 SEPARATE APP (sibling; not Rick)
  server.js                   entry + router + auth layering   ✅ uploaded
  package.json                name: control-deck, engines >=22.5, zero deps ✅
  .env.example                DASHBOARD_PASSWORD, SESSION_SECRET, RICK_API_KEY, OAuth… ✅
  lib/*                       db, auth, security, seed, oauth, ads, license… ❌ missing
  routes/*                    dashboard, api, ads, oauth, kdp… ❌ missing
  public/*                    PWA assets ❌ missing
  data/app.db                 runtime SQLite (created on boot)
```

**Auth layers (confirmed):**

1. Browser session (`requireBrowserAuth`) — dashboard password  
2. Rick API key (`requireRickAuth`) — `X-Api-Key` header  
3. License/trial (`requireLicenseBrowser` / `requireLicenseApi`)

**Rick-facing API today (confirmed in router):**

```text
GET /api/ledger/summary              X-Api-Key + license
GET /api/ledger/platform/:id         X-Api-Key + license
```

No write routes under `/api/ledger/*` in the router (good for Stage 1 read-only intent).

---

## 2. WHAT ALREADY WORKS

### Rick (verified)

- Full Hermes brain + Analytics Engine Stage 1  
- Control Deck Analytics Bridge Stage 1 **PASS** (fixture)  
- Expects `CONTROL_DECK_ANALYTICS_URL` + Bearer `CONTROL_DECK_ANALYTICS_TOKEN`  
- Calls `/api/analytics/businesses|metrics|health`

### Control Deck (verified from uploaded entrypoint + docs)

- Real product architecture (not a Rick rebuild)  
- Ledger API designed for Rick to **pull business data**  
- Platform OAuth / ads / KDP / licensing / PWA / wizard **routed** in `server.js`  
- Sample-vs-real data policy described consistently in handoff + Claude audit  

### Not working here yet

- Cannot boot CD without `lib/` + `routes/` + `public/`

---

## 3. WHAT IS UNFINISHED

| Item | Notes |
|------|-------|
| Complete CD source upload | `lib/`, `routes/`, `public/` still needed |
| First-run setup wizard | Still manual `.env` before boot |
| Bridge-compatible analytics API | Need `/api/analytics/*` or Rick adapter change later (architecture freeze: prefer CD adds contract) |
| Auth header alignment | `X-Api-Key` vs Rick `Authorization: Bearer` |
| Schema export mapping | cents/day/platform → Rick MetricObservation + `sourceRef` |
| Rick Command Center in CD | Not started |
| Live platform credentials | Empty in `.env.example`; no live data in this env |
| Lemon Squeezy product | Not configured |
| Automated CD tests | None claimed |

---

## 4. WHAT RICK'S EXISTING BRIDGE EXPECTS

From `/workspace/src/lib/rick-control-deck-analytics/`:

| | Rick bridge |
|--|-------------|
| URL | `CONTROL_DECK_ANALYTICS_URL` |
| Auth | `Authorization: Bearer <CONTROL_DECK_ANALYTICS_TOKEN>` |
| Endpoints | `GET /api/analytics/businesses`, `/metrics`, `/health` |
| Bodies | `ControlDeckBusiness[]`, `ControlDeckMetricResult[]`, `ControlDeckHealth` |
| Idempotency | stable `sourceRef` |
| Zero honesty | `null` = UNKNOWN; `0` = confirmed zero |
| Writes | none |

See `RICK_CONTROL_DECK_INTERFACE_CONTRACT.md`.

---

## 5. WHAT CONTROL DECK IS MISSING FOR THE BRIDGE

1. **`GET /api/analytics/businesses|metrics|health`** (or equivalent reverse-proxy aliases)  
2. Response shapes matching Rick types (`upstream`, `sourceRef`, ISO periods, metric names)  
3. Auth compatible with Rick’s Bearer token **or** a documented adapter change (do not change architecture yet — prefer CD-side compatibility layer)  
4. Export of SAMPLE vs LIVE vs MANUAL without labeling sample as live  
5. Full source tree so CD can actually run for live acceptance  

Existing `/api/ledger/*` is valuable raw material but **not** what the bridge calls today → contract **INCOMPATIBLE**.

---

## 6. WHAT CONTROL DECK HAS THAT RICK IS NOT YET USING

- HTML business dashboard (overview, platforms, ads)  
- OAuth content + ads flows  
- KDP CSV import  
- Credential wizard  
- Licensing / trial  
- PWA install path  
- Ledger summary/platform JSON (different shape than bridge)  
- Prefer-real-over-sample SQL pattern  

Rick should consume these via bridge later — not reimplement inside Next.js.

---

## 7. LIVE VS SAMPLE DATA STATUS

```text
LIVE PLATFORM DATA CURRENTLY AVAILABLE: NO
LIVE CONTROL DECK DATA VERIFIED:        NO
```

- No OAuth tokens / no running CD / no `data/app.db` in this VM  
- Sample seed cannot execute without `lib/seed.js`  
- Rick bridge remains UNAVAILABLE without live URL  

---

## 8. SECURITY / SECRET-HANDLING GAPS

**Confirmed in `server.js`:** security headers applied; boot `assertSecureConfig()`; Rick API key gate separate from browser session; license gate on API.

**Gaps / needs review when full tree arrives:**

- Confirm `RICK_API_KEY` never rendered to HTML  
- Confirm OAuth tokens only in SQLite/`.env`, never logs  
- Align Rick env names: `RICK_API_KEY` (CD) vs `CONTROL_DECK_ANALYTICS_TOKEN` (Rick)  
- CSP / rate-limit / timing-safe compare code in `lib/security.js` not yet reviewable  

---

## 9. DATABASE / SCHEMA COMPATIBILITY

| CD (documented) | Rick bridge |
|-----------------|-------------|
| `sales` revenue_cents / day | `gross_revenue` + ISO period |
| `metrics` views/engagement | catalog metrics + dimensions |
| `ad_campaigns` spend_cents… | `ad_spend`, impressions, clicks, conversions |
| `source` sample/sync/manual | `CONTROL_DECK_DATA` + `upstream` |
| platform_id | platform enum + business entity |

**Mappable, not drop-in.** Needs CD export layer producing Rick JSON + stable `sourceRef`.

---

## 10. BEST IMPLEMENTATION ORDER

1. **Upload remaining CD folders** (`lib/`, `routes/`, `public/`) — boot CD alone.  
2. Re-audit handoff claims against full source.  
3. Keep apps separate; add CD **compatibility read API** matching Rick contract (wrap ledger/DB).  
4. Wire auth (`X-Api-Key` ↔ Bearer mapping on CD or documented dual-accept).  
5. Point Rick `CONTROL_DECK_ANALYTICS_URL` at local CD; fixture remains for tests.  
6. Live acceptance only when non-sample rows flow.  
7. Rick Command Center UI in CD **after** bridge is green (read Rick models; no consequential actions).

**Do not** change Rick bridge architecture until Michael + ChatGPT review.

---

## STOP

```text
NO MERGE INTO RICK NEXT.JS
NO CONTROL DECK REBUILD
NO PLATFORM WRITES / PUBLISH / PAYMENTS / AD BUDGET / DEPLOY / 200B
```

**Next human action:** upload `lib/`, `routes/`, and `public/` for Control Deck.

Michael + ChatGPT review.
