# CONTINUE — TikTok Desktop OAuth ready (await portal config)

**Saved:** 2026-09-08  
**Branch:** `main`

## Status

YouTube = **LIVE_VERIFIED**.  
TikTok OAuth upgrade = **PASS** (Desktop Login Kit + PKCE). Live acceptance **not run** — Michael configures TikTok developer portal next.

## TikTok portal values

- Platform type: **Desktop** Login Kit
- Redirect URI: `http://127.0.0.1:3849/oauth/tiktok/callback`
- Scopes: `user.info.basic`, `user.info.stats` only
- PKCE: required (S256, hex SHA256)

## After portal setup

1. Save Client Key + Secret on http://127.0.0.1:3849/connections
2. Click **Connect TikTok**
3. Run TikTok live acceptance / Sync live
4. LIVE_VERIFIED only after provider + Rick proof

## STOP

No platform writes / budgets / publish / spend.
