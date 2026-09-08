# CONTINUE — Control Deck Live Acceptance Stage 2.1 BLOCKED

**Saved:** 2026-09-08  
**Branch:** `main`

## Status

Stage 2 Live Read Connectors = **PASS** (architecture).  
Stage 2.1 Live Acceptance = **BLOCKED** — `LIVE CREDENTIALS / OAUTH SETUP REQUIRED`.

Platforms: YouTube / Meta / TikTok / Etsy = `NOT_CONFIGURED`.

## Commands

```bash
npm run smoke:control-deck-live-acceptance-stage21
npm run audit:control-deck-live-acceptance-stage21
npm run smoke:control-deck-live-read-stage2
```

## Demo

- Control Deck: http://127.0.0.1:3849 — password `control-deck-demo-password`
- Rick: http://127.0.0.1:3847

## Unblock live acceptance (no secrets in chat)

1. Create Google OAuth web client; redirect `http://127.0.0.1:3849/oauth/youtube/callback`
2. Set `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` as env secrets **or** paste once into Control Deck → Connections
3. Connect YouTube (read-only) → Run live acceptance
4. Re-run Stage 2.1 audit — expect `LIVE_VERIFIED` if provider responds

## STOP

No writes, budgets, publish, spend, production deploy, or Ad Intelligence until Michael + ChatGPT review.
