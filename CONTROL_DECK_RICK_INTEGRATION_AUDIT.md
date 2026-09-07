# CONTROL DECK ↔ RICK INTEGRATION AUDIT

**Date:** 2026-09-07  
**Refresh:** complete-source claim rechecked — **`lib/`, `routes/`, `public/` still absent from this VM**  
**Re-verified again:** 2026-09-07 ~21:59 UTC — still only 9 files under `/workspace/control-deck/`; boot still fails on `lib/seed.js`  
**ZIP extraction attempt:** 2026-09-07 ~22:02 UTC — **no Control Deck ZIP found on this VM** (searched `/workspace`, `uploads/`, `/opt/cursor/artifacts`, `/tmp`). Cannot extract `lib/`/`routes/`/`public/`. Flat root files only.  
**Scope:** Verify both apps; boot attempt with TEST secrets only. **No merge. No rebuild. No integration code changes.**

---

## Scorecard

```text
ORIGINAL CONTROL DECK FOUND:          YES
COMPLETE CONTROL DECK SOURCE FOUND:   NO
ALL IMPORTS RESOLVE:                  NO
CONTROL DECK RUNS LOCALLY:            NO
CONTROL DECK HANDOFF DOC FOUND:       YES
RICK CONTROL DECK ANALYTICS BRIDGE FOUND: YES

CURRENT CONTROL DECK → RICK CONTRACT: INCOMPATIBLE

LIVE PLATFORM DATA CURRENTLY AVAILABLE: NO
SAMPLE DATA PRESENT:                  UNKNOWN IN THIS ENV
  (seedSampleData() called from server.js; lib/seed.js missing — cannot seed/run)

FIRST-RUN SETUP:                      NOT IMPLEMENTED
PLATFORM CONNECTION WIZARD:           PARTIAL
  (routes present in server.js; handlers not on disk)
RICK COMMAND CENTER:                  NOT IMPLEMENTED
CONTROL DECK INTERNAL READ API:       PARTIAL
  (ledger API wired in server.js; not Rick analytics-bridge contract)
CONTROL DECK LICENSING:               NOT CONFIGURED
PWA:                                  PARTIAL
  (whitelist in server.js; public/ assets missing)
SECURITY:                             NEEDS REVIEW
  (assertSecureConfig referenced; lib/security.js missing)
```

---

## Boot attempt (this session)

1. Staged sibling app at `/workspace/control-deck/` (gitignored from Rick — **not merged**).
2. Created temporary `.env` from `.env.example` with **strong random TEST** `DASHBOARD_PASSWORD`, `SESSION_SECRET`, `RICK_API_KEY`; `LICENSE_BYPASS=true`; **empty** platform OAuth/ads secrets; `PORT=3849`.
3. Ran `node --no-warnings server.js`.

**Result:**

```text
ERR_MODULE_NOT_FOUND: Cannot find module '.../control-deck/lib/seed.js'
CONTROL DECK RUNS LOCALLY: NO
```

### Imports required by `server.js` (all missing on disk)

```text
./lib/seed.js
./lib/auth.js
./lib/http.js
./lib/layout.js
./lib/license.js
./lib/security.js
./routes/auth.js
./routes/dashboard.js
./routes/settings.js
./routes/instructions.js
./routes/oauth.js
./routes/adsOauth.js
./routes/ads.js
./routes/kdp.js
./routes/api.js
./routes/license.js
```

Plus `public/` PWA assets referenced by `PUBLIC_FILES` whitelist.

**What arrived in uploads (repeatedly):** only root files (`server.js`, `package.json`, `.env.example`, `README.md`, `SETUP.md`, handoff, Claude audit, `.gitignore`). Folder upload appears to flatten — **recommend a single ZIP of the full project**.

---

## Visibility

| Artifact | Status |
|----------|--------|
| Rick (`/workspace`) | Present |
| Rick bridge `src/lib/rick-control-deck-analytics/` | Present |
| CD sibling `/workspace/control-deck/` | Partial (root only) |
| CD `lib/`, `routes/`, `public/` | **Absent** |

---

## API mismatch (verified in uploaded `server.js` vs Rick bridge)

| | Control Deck (actual router) | Rick Analytics Bridge (actual adapter) |
|--|------------------------------|----------------------------------------|
| Paths | `GET /api/ledger/summary`  
`GET /api/ledger/platform/:id` | `GET /api/analytics/businesses`  
`GET /api/analytics/metrics`  
`GET /api/analytics/health` |
| Auth | `X-Api-Key: <RICK_API_KEY>` | `Authorization: Bearer <CONTROL_DECK_ANALYTICS_TOKEN>` |
| Shape | Ledger summary / per-platform (impl in missing `routes/api.js`) | `ControlDeckBusiness[]`, `ControlDeckMetricResult[]`, `ControlDeckHealth` |

**Contract: INCOMPATIBLE.** Do not change integration yet (per STOP).

---

## 1. EXISTING CONTROL DECK ARCHITECTURE

From authentic `server.js` + docs (implementation files not on disk):

- Zero-deps Node ≥22.5, `node:http` + (claimed) `node:sqlite`
- Layered gates: browser session → Rick API key → license/trial
- Dashboard HTML routes, OAuth, ads, KDP import, settings wizard
- Rick pull surface today = **ledger** API only

---

## 2. WHAT ALREADY WORKS

**Rick:** Analytics bridge Stage 1 PASS (fixture); interface contract documented.  
**Control Deck:** Real product entrypoint confirmed; ledger API designed for Rick pulls; architecture separate from Rick.

---

## 3. WHAT IS UNFINISHED

- Deliver complete CD tree to this VM  
- Boot + sample labeling verification  
- Bridge-compatible `/api/analytics/*` (or later adapter change — frozen for now)  
- Auth header alignment  
- First-run setup wizard  
- Rick Command Center in CD  
- Live platform credentials / Lemon Squeezy config  

---

## 4. WHAT RICK'S EXISTING BRIDGE EXPECTS

See `RICK_CONTROL_DECK_INTERFACE_CONTRACT.md` — Bearer + `/api/analytics/{businesses,metrics,health}` + `sourceRef` / upstream provenance.

---

## 5. WHAT CONTROL DECK IS MISSING FOR THE BRIDGE

1. Complete source on disk  
2. Endpoints + JSON shapes Rick calls today  
3. Bearer (or dual) auth compatible with Rick env  
4. SAMPLE/LIVE/MANUAL export honesty on the wire  

Ledger API is related raw material, not a drop-in.

---

## 6. WHAT CONTROL DECK HAS THAT RICK IS NOT YET USING

Business dashboard, OAuth/ads/KDP, wizard, licensing, PWA, ledger JSON — all unused by current Rick bridge path.

---

## 7. LIVE VS SAMPLE DATA STATUS

```text
LIVE PLATFORM DATA: NO
LIVE CONTROL DECK DATA VERIFIED: NO
SAMPLE DATA: cannot execute seed — UNKNOWN IN THIS ENV
```

---

## 8. SECURITY / SECRET-HANDLING GAPS

- Test `.env` created locally under `/workspace/control-deck/.env` (gitignored) — not committed; no real platform secrets used  
- Full security review blocked until `lib/security.js` / `lib/auth.js` arrive  

---

## 9. DATABASE / SCHEMA COMPATIBILITY

Documented SQLite tables (`sales`, `metrics`, `ad_campaigns`, `source` column) are mappable to Rick metrics but not compatible without an export layer. Cannot inspect `lib/db.js` yet.

---

## 10. BEST IMPLEMENTATION ORDER

1. Upload **full Control Deck ZIP** (with `lib/`, `routes/`, `public/`) → extract to sibling `/workspace/control-deck/`  
2. Re-boot with TEST `.env`; confirm sample labeling  
3. Refresh this audit against real `routes/api.js` ledger payload  
4. After Michael + ChatGPT review: add CD compatibility layer for Rick contract **or** approve Rick adapter change — **not both blindly**  
5. Live acceptance only with non-sample data  

---

## STOP

```text
NO MERGE
NO REBUILD
NO INTEGRATION CODE CHANGES
NO PLATFORM WRITES / PUBLISH / PAYMENTS / AD BUDGET / DEPLOY / 200B
```

**Blocker:** Complete Control Deck source still not on this VM despite root-file uploads. Prefer a **ZIP** of the full project.

Michael + ChatGPT review.
