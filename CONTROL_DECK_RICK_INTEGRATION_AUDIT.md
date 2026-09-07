# CONTROL DECK ↔ RICK INTEGRATION AUDIT

**Date:** 2026-09-07  
**Re-verified:** 2026-09-07 (second pass — Control Deck source still absent from VM)  
**Scope:** Verify both codebases are visible; compare Control Deck (claimed) vs Rick bridge (actual). **No feature work. No merge. No rebuild.**

---

## Scorecard

```text
ORIGINAL CONTROL DECK FOUND:          NO
CONTROL DECK RUNS LOCALLY:            NO
CONTROL DECK HANDOFF DOC FOUND:       YES
RICK CONTROL DECK ANALYTICS BRIDGE FOUND: YES

CURRENT CONTROL DECK → RICK CONTRACT: INCOMPATIBLE
  (based on handoff vs Rick adapter; CD source not present to re-check)

LIVE PLATFORM DATA CURRENTLY AVAILABLE: NO
SAMPLE DATA PRESENT:                  UNKNOWN IN THIS ENV
  (handoff CLAIMS sample seed on first boot; cannot verify without CD source/db)

FIRST-RUN SETUP:                      NOT IMPLEMENTED
  (handoff: buyer must hand-edit .env before boot — not code-verified)

PLATFORM CONNECTION WIZARD:           PARTIAL
  (handoff: /settings/instructions wizard EXISTS after boot — not code-verified)

RICK COMMAND CENTER:                  NOT IMPLEMENTED
  (handoff: no Rick Command Center section in CD; Rick has separate /command UI)

CONTROL DECK INTERNAL READ API:       NOT IMPLEMENTED
  (handoff does not document /api/analytics/{businesses,metrics,health};
   Rick bridge requires those paths today)

CONTROL DECK LICENSING:               NOT CONFIGURED
  (handoff: Lemon Squeezy account not created; LICENSE_BYPASS for owner machines)

PWA:                                  PARTIAL
  (handoff: manifest + non-caching SW claimed; not code-verified in this env)

SECURITY:                             NEEDS REVIEW
  (handoff describes strong boot checks/CSP/rate limits; cannot review source here)
```

### Re-scan result (second pass)

Filesystem + remotes rechecked. Still **no** `server.js` / `lib/db.js` / `routes/` Control Deck tree.  
Linked cloud repos: **Rick only** (`rick-hermes-brain2`). Uploads: handoff markdown only.  
**Cannot** validate handoff claims against implementation until the CD package is attached as a sibling.

### Visibility check (this cloud VM)

| Artifact | Path / evidence | Present |
|----------|-----------------|---------|
| Rick app | `/workspace` (`package.json`, `src/`, Next.js) | **YES** |
| Rick CD Analytics Bridge | `/workspace/src/lib/rick-control-deck-analytics/` | **YES** |
| Rick interface contract | `/workspace/RICK_CONTROL_DECK_INTERFACE_CONTRACT.md` | **YES** |
| Control Deck handoff | `/workspace/CONTROL_DECK_HANDOFF.md` | **YES** |
| Control Deck `server.js` | expected at CD package root | **NO** |
| Control Deck `lib/`, `routes/`, `public/` | per handoff tree | **NO** |
| Control Deck `.env.example` | per handoff | **NO** |
| Control Deck `data/app.db` | runtime | **NO** |

**Node here:** `v22.14.0` (meets handoff’s ≥22.5 requirement) — irrelevant until CD source arrives.

**Blocker:** User message said both projects are accessible; this environment still only has Rick + the handoff markdown. An external action was requested to provide the original Control Deck source as a **sibling** package (do not merge into Rick).

---

## Handoff vs reality

`CONTROL_DECK_HANDOFF.md` opens with: *“This is the original Control Deck project, packaged as-is…”*  
**Contradiction:** only the handoff document is present — not the packaged codebase it describes.

Therefore:

- All statements below about Control Deck **implementation** are labeled **HANDOFF-CLAIMED** unless noted as Rick-verified.
- Do **not** treat handoff as verified truth until source lands and claims are re-checked file-by-file.

---

## 1. EXISTING CONTROL DECK ARCHITECTURE

**Status:** Architecture known only from handoff — **not confirmed against source**.

**HANDOFF-CLAIMED design:**

```text
server.js          hand-rolled node:http router (no framework)
lib/               db, auth, security, oauth, ads, seed, layout, license, …
routes/            dashboard, settings, ads, oauth, auth, license, kdp, api
public/            PWA assets (whitelist-served)
data/app.db        SQLite via experimental node:sqlite (runtime; not in package)
.env               DASHBOARD_PASSWORD, SESSION_SECRET, RICK_API_KEY, OAuth keys, …
```

**HANDOFF-CLAIMED data model (SQLite):**

| Table | Role |
|-------|------|
| `platforms` | Platform registry + status |
| `credentials` | Content OAuth tokens |
| `sales` | orders / revenue_cents / fees_cents + `source` |
| `metrics` | views / engagement + `source` |
| `import_batches` | KDP CSV/TSV import log |
| `app_settings` | e.g. 30-day revenue goal |
| `ad_credentials` | Ads OAuth (separate from content) |
| `ad_campaigns` | spend / impressions / clicks / conversions + `source` |

**Key CD convention (claimed):** `source` column (`sample` \| `sync` \| `manual` \| …); reads prefer non-sample.

**Rick side (verified):** separate Next.js Hermes brain; CD bridge is a READ-ONLY HTTP client only — does not embed CD.

---

## 2. WHAT ALREADY WORKS

### Rick (verified in this repo)

- Control Deck Analytics Bridge Stage 1 **PASS** (fixture-only)
- Adapter modes: LIVE HTTP / FIXTURE / UNAVAILABLE (no silent fixture on live fail)
- Sync → Analytics Engine with `CONTROL_DECK_DATA` + upstream provenance
- Tools: `control_deck_sync`, `control_deck_status`, `control_deck_business_snapshot`
- Interface contract documented: `RICK_CONTROL_DECK_INTERFACE_CONTRACT.md`
- Honest state: `LIVE CONTROL DECK DATA VERIFIED: NO`

### Control Deck (HANDOFF-CLAIMED only — not runnable here)

- Business dashboard (overview, per-platform, advertising)
- OAuth connect paths for Etsy/YouTube/Facebook/TikTok (content); ads for several platforms
- KDP CSV/TSV paste import
- Post-boot credential wizard (`/settings/instructions`)
- Licensing trial + Lemon Squeezy path (`LICENSE_BYPASS` for owner)
- Security boot gates, rate limits, CSP, PWA installability
- Sample data seed for empty installs
- Attribution honesty: no fake ad→sale linkage / blended ROAS caution

---

## 3. WHAT IS UNFINISHED

### Control Deck (from handoff; unverified)

- First-run setup wizard (still requires manual `.env` before boot)
- Amazon seller / live Amazon Ads verification
- Lemon Squeezy account creation (human)
- Automated tests (none claimed)
- DB migration tooling (none claimed)
- Real ad attribution pixel/UTM
- **Rick-facing analytics API matching Rick’s bridge** (not listed in handoff)
- Rick Command Center UI inside Control Deck (not claimed)

### Rick (verified)

- Live CD connection never verified
- Adapter still hard-codes `/api/analytics/*` (not CD’s undocumented `/api` surface)
- `SAMPLE` not yet a first-class `upstream.source` enum (contract recommends interim honesty rules)
- No dual-repo workspace wiring until CD package is attached as sibling

---

## 4. WHAT RICK'S EXISTING BRIDGE EXPECTS

Verified from `src/lib/rick-control-deck-analytics/adapter.ts` + `types.ts`:

| Item | Expectation |
|------|-------------|
| Base URL | `CONTROL_DECK_ANALYTICS_URL` (prefer localhost) |
| Auth | Optional `Authorization: Bearer ${CONTROL_DECK_ANALYTICS_TOKEN}` |
| `GET /api/analytics/businesses` | `{ businesses: ControlDeckBusiness[] }` |
| `GET /api/analytics/metrics` | Query: `periodStart`, `periodEnd`, optional `businessId`, `since`, `limit`, `metrics` → `{ metrics: ControlDeckMetricResult[] }` |
| `GET /api/analytics/health` | `{ overall, platforms[{platform,status}], mode, detail? }` |
| Metric `value` | `number \| null` (`null` = UNKNOWN; `0` = confirmed zero) |
| `sourceRef` | Stable ID for idempotency/corrections |
| `upstream` | `{ source, platform?, retrievedAt?, recordId? }` |
| Platforms | `Etsy` \| `TikTok` \| `YouTube` \| `Facebook` \| `KDP` \| `Other` |
| Writes | **Forbidden** |

Full detail: `RICK_CONTROL_DECK_INTERFACE_CONTRACT.md`.

---

## 5. WHAT CONTROL DECK IS MISSING FOR THE BRIDGE

Assuming handoff is accurate about CD’s current surface:

| Gap | Why it matters |
|-----|----------------|
| No documented `GET /api/analytics/businesses` | Rick adapter calls this first |
| No documented `GET /api/analytics/metrics` | Core ingest path |
| No documented `GET /api/analytics/health` | Platform CONNECTED / NOT_CONNECTED / AUTH_REQUIRED / … |
| No documented mapping of SQLite `sales`/`metrics`/`ad_campaigns` → Rick metric rows | Schema mismatch (cents/day/platform_id vs ISO periods + metricName + sourceRef) |
| Auth name mismatch | CD: `RICK_API_KEY` (claimed); Rick: `CONTROL_DECK_ANALYTICS_TOKEN` Bearer — wireable, but not wired |
| Business identity | CD platforms table ≠ Rick `ControlDeckBusiness` with `rickEntityId` / `brandGroupId` |
| Incremental `since` | Not described on CD API |
| Content-level records | `metrics` table has views/engagement only — may lack contentId / watch time / creator revenue as Rick expects when available |
| Provenance packing | Need `upstream.source` LIVE vs SAMPLE vs MANUAL on every exported row |

**Verdict:** Contract status **INCOMPATIBLE** until CD adds (or proxies) the three GET endpoints with Rick’s JSON shapes. Do **not** change Rick architecture yet — adapt CD’s private read API to the existing bridge when source is available.

---

## 6. WHAT CONTROL DECK HAS THAT RICK IS NOT YET USING

**HANDOFF-CLAIMED capabilities unused by Rick bridge today:**

- Full HTML dashboard UI (overview, ads, settings, license activation)
- OAuth credential storage + refresh flows
- Ads campaign tables (spend/impressions/clicks/conversions)
- KDP CSV import batches
- In-app env/credential wizard
- Lemon Squeezy licensing
- PWA shell
- Per-platform connection UX beyond health enums
- 30-day revenue goal in `app_settings`
- Prefer-real-over-sample read policy (Rick has its own LIVE/SAMPLE honesty rules, not CD’s SQL filter)

Rick should **consume** CD via the bridge later — not reimplement these inside Rick.

---

## 7. LIVE VS SAMPLE DATA STATUS

| Environment | Status |
|-------------|--------|
| This cloud VM | **No CD process, no CD DB** → no live or sample CD data |
| Rick bridge | Fixture mode only for tests; live = `CONTROL_DECK_UNAVAILABLE` without URL |
| Handoff claim | Fresh CD boot seeds **30 days labeled sample** until real sync rows exist |

```text
LIVE CONTROL DECK DATA VERIFIED: NO
```

When CD source is attached: verify sample rows are never exported as `upstream.source = LIVE_PLATFORM_DATA`.

---

## 8. SECURITY / SECRET-HANDLING GAPS

### Rick (verified)

- Token kept server-side (`CONTROL_DECK_ANALYTICS_TOKEN`)
- Redaction includes Control Deck token patterns
- Workers denied `control_deck_sync`; Analyst reads analytics snapshots only
- Localhost preferred; remote gated by `CONTROL_DECK_ALLOW_REMOTE`

### Control Deck (HANDOFF-CLAIMED — NEEDS REVIEW when source arrives)

- Boot refuses weak `DASHBOARD_PASSWORD` / `SESSION_SECRET`
- Timing-safe compares, lockouts, CSP, honeypot bot check
- PWA SW caches nothing (authenticated financial pages)
- License check acknowledged as bypassable (accepted limitation)
- **Must verify:** Rick API key not leaked to browser; OAuth tokens never in logs; `/api` routes not session-confused with Bearer routes

**Gap without source:** cannot run security regression on CD.

---

## 9. DATABASE / SCHEMA COMPATIBILITY

| Control Deck (claimed) | Rick Analytics Bridge |
|------------------------|------------------------|
| SQLite `sales` (revenue_**cents**, daily) | MetricObservation `gross_revenue` (currency units, ISO period window) |
| `metrics` (views, engagement) | Named catalog metrics + dimensions |
| `ad_campaigns` (spend_cents, …) | `ad_spend`, impressions, clicks, conversions |
| `source` column sample/sync/manual | Rick `CONTROL_DECK_DATA` + nested `upstream` |
| `platform_id` | `platform` enum string + business entity mapping |
| No `sourceRef` column described | **Required** stable `sourceRef` for idempotency |

**Compatibility:** data is **mappable** conceptually, but **not drop-in compatible**. Needs an export/adapter layer **inside Control Deck** (preferred) that emits Rick’s JSON contract — without merging apps.

---

## 10. BEST IMPLEMENTATION ORDER

Do this **after** CD source is available as a sibling directory. Still no merge.

1. **Attach & boot Control Deck alone** — confirm handoff run steps; screenshot sample-labeled dashboard; `LICENSE_BYPASS=true` for local.
2. **Code-verify handoff claims** — file tree, schema in `lib/db.js`, route list in `server.js`, existing `routes/api`.
3. **Add CD private READ API** matching Rick contract (`/api/analytics/businesses|metrics|health`) gated by integration secret; map SAMPLE/LIVE/MANUAL; stable `sourceRef`; cents→units; no writes.
4. **Point Rick** `CONTROL_DECK_ANALYTICS_URL` + token at local CD; run bridge sync; set `LIVE CONTROL DECK DATA VERIFIED` only if real non-sample rows flow.
5. **Only then** consider CD UI “Rick Command Center” as a **consumer of Rick read models** (separate phase) — still not rebuilding CD inside Rick.
6. First-run setup wizard / deeper platform polish remain CD-side product work, sequenced after the bridge contract is green.

---

## Comparison: handoff claims vs Rick contract (summary)

| Topic | Handoff | Rick bridge | Match? |
|-------|---------|-------------|--------|
| Separate apps | Yes | Yes | Aligned |
| Rick API key | `RICK_API_KEY` | `CONTROL_DECK_ANALYTICS_TOKEN` Bearer | Rename/wire only |
| Analytics GET shapes | Not documented | Required | **Missing** |
| Sample honesty | `source` column | `upstream` + dataMode | Compatible if exported honestly |
| Attribution | Honest / no fake ROAS | Same | Aligned (policy) |
| Source in this VM | Claimed packaged | — | **Handoff only — package absent** |

---

## STOP

```text
NO MERGE
NO CONTROL DECK REBUILD INSIDE RICK
NO PLATFORM WRITES / PUBLISH / PAYMENTS / AD BUDGET / DEPLOY / 200B
```

**Required next human action:** provide the original Control Deck source (zip or sibling checkout). Re-run this audit against real files before any integration coding.

Michael + ChatGPT review.
