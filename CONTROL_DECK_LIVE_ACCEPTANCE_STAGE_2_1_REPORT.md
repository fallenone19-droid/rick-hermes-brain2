# Control Deck Live Acceptance — Stage 2.1 Report

## Verdict

```text
CONTROL DECK LIVE ACCEPTANCE STAGE 2.1:
BLOCKED
```

Reason:

```text
LIVE CREDENTIALS / OAUTH SETUP REQUIRED
```

No Google/YouTube, Meta, TikTok, or Etsy OAuth client secrets or access tokens were present in the secure environment, Control Deck secret store, or process env during this run. Architecture and fixture paths remain intact from Stage 2; this stage does **not** treat fixture success as live acceptance.

## What shipped (infrastructure for live)

- Server-side OAuth credential store (`control-deck/lib/oauth-store.js`) — secrets never returned to UI/API
- YouTube read-only OAuth start + callback (`youtube.readonly`, `yt-analytics.readonly`)
- Live acceptance runner (`live-acceptance.js`) — marks `LIVE_VERIFIED` only after real LIVE sync + persistence
- Connections UI: secure config forms, acceptance status labels, live sync (no fixture fallback), acceptance sweep
- Rick Command Center source-health line uses Stage 2.1 statuses
- Commands:
  - `npm run smoke:control-deck-live-acceptance-stage21`
  - `npm run audit:control-deck-live-acceptance-stage21`

## Platform status

| Platform | Status |
| -------- | ------ |
| YouTube | `NOT_CONFIGURED` |
| Meta / Facebook | `NOT_CONFIGURED` |
| TikTok | `NOT_CONFIGURED` |
| Etsy | `NOT_CONFIGURED` |

## Human setup required (no secrets in chat)

1. Create a Google Cloud OAuth client (Web application).
2. Authorized redirect URI exactly:
   `http://127.0.0.1:3849/oauth/youtube/callback`
3. Configure Client ID + Client Secret via **Control Deck → Connections** forms, or environment secrets:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
4. Click **Connect YouTube (read-only OAuth)** and complete consent.
5. Run **Run YouTube live acceptance** (or the sweep).
6. Optional later: Meta / TikTok / Etsy with the same Connections UI — read tokens only.

## Proven checks without live credentials

- Live sync without credentials → `UNAVAILABLE` / `AUTH_REQUIRED` — **not** fixture
- Explicit fixture sync still works when `forceFixture=1`
- Acceptance sweep → `BLOCKED` with reason `LIVE CREDENTIALS / OAUTH SETUP REQUIRED`
- UI shows honest `NOT_CONFIGURED` / config presence without echoing secrets
- Secret safety scan: **0** raw secret matches in UI/logs for injected test secret
- Platform writes / ad budget / publish / spend: **DISABLED**

## LIVE EVIDENCE

```text
LIVE EVIDENCE:
- platform: (none)
- provider response verified: NO
- records received: 0 (live)
- records ingested: 0 (live)
- Rick observations: N/A (no live run)
- AnalyticsSnapshot: N/A (no live run)
- fixture contamination: NONE
```

## Capability scores

| Capability           | Before | After | Gap to 90 |
| -------------------- | -----: | ----: | --------: |
| Analytics            |     62 |    62 |        28 |
| Live Data Capability |     35 |    38 |        52 |
| Feedback Loops       |     86 |    86 |         4 |
| Business Strategy    |     85 |    85 |         5 |
| Automation           |     78 |    78 |        12 |

Live Data Capability +3 reflects OAuth/acceptance plumbing readiness only — **not** `LIVE_VERIFIED` provider proof.

## BIGGEST REMAINING LIVE DATA GAP

```text
No platform OAuth credentials configured — cannot call a real provider until Michael completes Google (preferred) or other platform OAuth app setup and stores secrets via Control Deck UI / secure env.
```

## STOP

No campaign controls, ad-budget mutations, publishing, financial actions, banking, purchases, external-account browser automation, production deploy, or 200B work added.

Michael + ChatGPT review before Ad Intelligence or any write-capable stage.
