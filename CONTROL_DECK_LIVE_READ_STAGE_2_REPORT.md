# CONTROL DECK LIVE READ CONNECTORS — STAGE 2 REPORT

**Date:** 2026-09-08  
**Boundary:** READ ONLY — no publish, spend, budget, campaign, or account mutation.

## What shipped

Sibling app `control-deck/lib/connectors/`:

| Module | Role |
|--------|------|
| `types.js` | Canonical connection states, data modes, sync result contract |
| `http-safe.js` | HTTPS allowlisted hosts only; secrets never logged |
| `youtube.js` / `meta.js` / `tiktok.js` / `etsy.js` | Read connectors (fixture + live path when creds exist) |
| `kdp.js` | CSV/TSV **IMPORT** path (never LIVE API) |
| `ads.js` | Meta/TikTok/Google Ads read framework; ROAS only with attributed revenue |
| `persist.js` | Dedup by `source_ref`, correction support, observation history |
| `index.js` | Registry + orchestrated sync; **no fixture fallback on live fail** |

Also:

- Migration `003_live_read_connectors` (live_verified, source_observations, sync_cursors)
- Health API per-platform `live_verified` + global flag
- UI: Connections detail columns, `/data-health`, Ads read-only sync buttons, Rick CC platform health line
- `npm run smoke:control-deck-live-read-stage2` / `audit:control-deck-live-read-stage2`

## Live acceptance

```text
LIVE ACCEPTANCE NOT RUN — CREDENTIALS NOT CONFIGURED
```

No Google/Meta/TikTok/Etsy tokens present in environment. Architecture still PASS.

## Evidence

| Check | Result |
|-------|--------|
| Connector unit tests | PASS (12) |
| Stage 2 smoke | PASS |
| Rick bridge E2E (fixture) | PASS — snapshots generated; upstream LIVE contamination = 0 |
| Autonomy / Cyber5 / Multi-agent / Feedback / Trend / CD Analytics Stage1 | PASS |
| Etsy Ads | NOT_SUPPORTED (honest) |

## Re-score (honest)

| Capability | Before | After | Gap to 90 |
| ---------- | -----: | ----: | --------: |
| Analytics | 58 | 62 | 28 |
| Automation | 78 | 78 | 12 |
| Feedback Loops | 86 | 86 | 4 |
| Business Strategy | 85 | 85 | 5 |
| Control Deck completeness | 72 | 80 | 10 |
| Live Data Capability | 20 | 35 | 55 |

Analytics + Live Data rise only for connector plumbing + import path — **not** inflated for missing live credentials.

## Biggest remaining gap

```text
BIGGEST REMAINING LIVE DATA GAP:
No platform OAuth credentials configured in this environment — LIVE ACCEPTANCE NOT RUN.
Need read-only YouTube/Meta/TikTok/Etsy tokens (and public HTTPS callback if providers require it) before LIVE_PLATFORM_DATA_VERIFIED can become YES.
```

## Stop

PLATFORM WRITES / AD BUDGET CHANGES / AUTONOMOUS PUBLISHING / SPENDING / PRODUCTION DEPLOY — all DISABLED.
