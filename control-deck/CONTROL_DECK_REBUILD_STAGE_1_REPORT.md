# CONTROL DECK REBUILD + RICK COMMAND CENTER — STAGE 1 REPORT

**Date:** 2026-09-07  
**Decision:** Intentional rebuild of Control Deck as a separate sibling app using original architectural intent + Rick’s **current** analytics bridge contract. Missing original `lib/`/`routes/`/`public/` tree was not recovered and is no longer a blocker.

## Deliverable location

```text
/workspace/control-deck/     # separate Node app (not inside Rick Next.js)
```

Running locally: [Control Deck](http://127.0.0.1:3849)

## What shipped

- Zero-dependency Node server (`node:http` + `node:sqlite`)
- Real migration system (v1 + v2) with backup-before-migrate
- First-run setup wizard (password, secrets, Rick token, licensing, sample seed)
- Business dashboard (overview, revenue, ads, connections, alerts, activity, diagnostics, security)
- Platform connection framework (Etsy/YouTube/TikTok/Facebook/KDP + ads) — **fixture adapters**
- Canonical Rick Analytics API: `/api/analytics/{businesses,metrics,health}` + Bearer
- Optional legacy `/api/ledger/*` + `X-Api-Key`
- Rick Command Center pages + `RickDataAdapter` (read-only memory/read models)
- Rick offline degradation; `RICK_INTEGRATION_ENABLED` flag
- PWA (manifest + SW that does not cache auth/financial HTML)
- Security: scrypt, sessions, CSRF, CSP, lockouts, security events, redaction
- Licensing states OWNER/TRIAL/LICENSED/EXPIRED/NOT_CONFIGURED (Lemon Squeezy placeholders only)
- Automated tests + live Rick bridge E2E against fixture CD data

## Evidence

| Check | Result |
|-------|--------|
| `npm test` (control-deck) | PASS (first-run, analytics, auth, honesty, migrations, smoke) |
| Local boot `:3849` | PASS |
| Rick `syncControlDeckAnalytics` vs live CD | **PASS** — received 10, ingested 12, snapshots 2, `upstream_live_claims=0` |
| Rick autonomy enforcement smoke | PASS |
| Rick cybersecurity stage 5 smoke | PASS |
| Live platform OAuth | **NOT DONE** |

## Honest re-score (do not inflate for missing live data)

| Area | Score | Notes |
|------|-------|-------|
| Control Deck completeness | **72** | Stage 1 product slice usable; no live platforms |
| Analytics | **60** | Bridge E2E works; still SAMPLE/FIXTURE only (was 58 fixture-only on Rick side) |
| Automation | **78** | Unchanged — no new autonomous actions |
| Business Strategy | **85** | Unchanged — Analyst can consume snapshots when fed |
| Feedback Loops | **86** | Unchanged — path exists; not newly proven end-to-end this stage beyond ingest |
| Rick observability | **80** | Command Center reads real stores when present; offline honesty |

## Biggest remaining gap

```text
BIGGEST REMAINING CONTROL DECK GAP:
Real platform credentials / OAuth not connected — LIVE PLATFORM DATA VERIFIED: NO.
Content→merch attribution and Lemon Squeezy production licensing also remain unfinished.
```

## Stop

No platform writes, autonomous publish/spend, payments, or production deployment added.
