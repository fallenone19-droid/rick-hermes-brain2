# The Control Deck — Handoff for Cursor

This is the original Control Deck project, packaged as-is for Cursor to work on alongside Rick. Nothing was rebuilt or rewritten to produce this package — it's a direct copy of the working codebase, minus real secrets and the local runtime database.

## How to run it

Requires Node.js 22.5+ (for `node:sqlite`). No `npm install` step — zero external dependencies, Node built-ins only.

```bash
cp .env.example .env
# edit .env — at minimum set DASHBOARD_PASSWORD, SESSION_SECRET, RICK_API_KEY
npm start
# equivalent to: node --no-warnings server.js
```

Then open `http://localhost:3000` (or whatever `PORT` is set to) and log in with `DASHBOARD_PASSWORD`. It boots straight into 30 days of clearly-labeled sample data for every platform — that's expected until real accounts are connected.

The app **refuses to start** if `DASHBOARD_PASSWORD` or `SESSION_SECRET` are missing, left as the placeholder values, or too short — see `lib/security.js` → `assertSecureConfig()`. That's the most common "why won't it boot" issue.

## Main entry point

`server.js` — a single hand-rolled HTTP router (`node:http`, no framework). It:
1. Loads `.env` into `process.env` (own small parser, no `dotenv` package).
2. Runs `assertSecureConfig()` — exits with a plain error message if secrets are weak/missing.
3. Seeds sample data (`lib/seed.js`) — only fills tables that have zero real (`source != 'sample'`) rows.
4. Routes every request through explicit method+pathname matches, gated by up to three checks per route: browser session, license status, and (for Rick's own API) an API key — see the big if-chain in `server.js` for the exact gate combination per route.

## Database / schema

SQLite via the experimental `node:sqlite` built-in (`DatabaseSync`) — no separate DB server, no ORM. One file per install: `data/app.db` (created on first run; not included in this package since it's per-install runtime data, not source).

Schema is defined inline in `lib/db.js` (no separate migration files — this project has never needed one, since it's `CREATE TABLE IF NOT EXISTS` run at every boot):

```
platforms         (id, label, status)
credentials       (platform_id PK, access_token, refresh_token, expires_at, connected_at, meta)   -- Etsy/YouTube/Facebook/TikTok content-API OAuth
sales             (id, platform_id, date, orders, revenue_cents, fees_cents, source)
metrics           (id, platform_id, date, views, engagement, source)
import_batches    (id, platform_id, filename, row_count, imported_at)                              -- KDP CSV/TSV paste-import log
app_settings      (key, value)                                                                     -- e.g. the 30-day revenue goal
ad_credentials    (platform_id PK, access_token, refresh_token, expires_at, connected_at, meta)     -- separate OAuth for each platform's ADS api
ad_campaigns      (id, platform_id, name, status, date, spend_cents, impressions, clicks, conversions, source)
```

Key convention: every fact table has a `source` column (`'sample' | 'sync' | 'manual' | ...`). Reads always prefer real rows (`source != 'sample'`) over the seeded sample rows — so the dashboard flips from sample to real data automatically the moment a sync inserts real rows, with no toggle or migration needed. Keep this pattern for any new tables.

## Important folders

```
server.js              entry point / router
lib/                    non-route logic
  db.js                 schema + all queries
  auth.js                browser-session + Rick-API-key auth
  security.js            headers, boot-time secret checks, bot check (honeypot + form-token)
  rateLimit.js            login/activation lockouts
  license.js              trial/license status, Lemon Squeezy polling
  oauth.js / platforms.js         content-API OAuth (Etsy/YouTube/Facebook/TikTok)
  adOauth.js / adPlatforms.js / adSync.js   ads-API OAuth + per-platform sync jobs
  envStore.js / credentialFields.js         writes .env from the in-app credential wizard
  layout.js               shared HTML page shell + all CSS (server-rendered, no client framework)
  csv.js                  KDP CSV/TSV parsing
  http.js                 tiny response/redirect helpers
  seed.js                 sample-data generator
routes/                 one file per page/flow (dashboard, settings, instructions, ads, adsOauth, oauth, auth, license, kdp, api)
public/                 PWA-only static assets (manifest, service worker, register script, icons) — served via an explicit whitelist in server.js, not a general static file server
data/                   created at runtime; holds app.db (not included in this package)
```

## Platform integrations — status

| Platform | Content API | Ads API |
|---|---|---|
| Etsy | Real OAuth (PKCE), connectable | No public ads API exists at all (confirmed via research) |
| YouTube | Real OAuth, connectable | via Google Ads — needs an approved Google Ads developer token (~5 business day review) |
| Facebook/Meta | Real OAuth, connectable | Real, connectable — reuses the same app, needs `ads_read` + an ad account ID |
| TikTok | Real OAuth (PKCE), connectable, but needs TikTok app review | Real, but a genuinely separate app/portal from the content API — its own registration + review |
| Amazon KDP | No API exists — `/kdp/import` accepts pasted CSV/TSV | n/a |
| Amazon (seller) | Intentionally not built — on hold | On hold (async Reporting API v3 implemented in `lib/adSync.js` but untestable without a live account) |

## What's finished

- Full dashboard: Overview (with 30-day revenue goal tracking + per-platform bar chart), per-platform detail pages, Advertising tab.
- Real OAuth for Etsy/YouTube/Facebook/TikTok (content) and Facebook/TikTok/Google/Amazon (ads), all inactive until credentials are supplied.
- KDP CSV/TSV paste-import.
- In-app "Connect Your Stores" wizard (`/settings/instructions`) — buyers paste credentials into a form instead of hand-editing `.env`; writes to disk and updates the live process immediately, no restart.
- Licensing: 30-day trial → Lemon Squeezy license-key check, `LICENSE_BYPASS=true` for owner machines.
- Security: refuses to boot on weak secrets, rate limiting + lockouts, timing-safe comparisons, strict CSP/security headers, honeypot + timing bot check on forms (not a CAPTCHA).
- PWA: installable on desktop (Chrome/Edge), Android, and iPhone home screens — manifest + minimal non-caching service worker + two first-party scripts.
- Modern light/red UI, server-rendered, zero client JS beyond the two PWA scripts.

## What's unfinished

- Amazon (seller) integration — deliberately not started.
- Amazon Ads — code exists (`lib/adSync.js`) but has never been tested against a live account.
- Lemon Squeezy account itself hasn't been created yet (a human step, not a code gap) — `.env.example` shows where the resulting store/product IDs go.
- No first-run setup wizard yet — a brand-new buyer still has to set three `.env` values (`DASHBOARD_PASSWORD`, `SESSION_SECRET`, `RICK_API_KEY`) by hand before the server will boot at all. Everything past that first boot is wizard-driven.
- No automated tests exist in this project (none were built during development — verification so far has been manual + live API research).
- No database migration tooling — schema changes today mean editing the `CREATE TABLE IF NOT EXISTS` statements in `lib/db.js` directly; there's no migration runner or version history.
- No real ad-attribution pixel/UTM tracking — the Advertising tab is deliberately honest that it can't currently link a specific ad click to a specific sale (see in-app copy and the "Blended ROAS" note in `claude/control-deck-plan.md` if that project doc is available to you).

## Licensing setup

`lib/license.js` + `routes/license.js`. 30-day trial from first boot, then requires a Lemon Squeezy license key entered at `/activate`. Set `LICENSE_BYPASS=true` in `.env` to skip this entirely (used for the owner's own machines). See `SETUP.md` section 8 for the Lemon Squeezy product-setup steps, including the note that turning the Lemon Squeezy product into a **Subscription** (not Single Payment) automatically ties license validity to live subscription status with no code changes.

## Security setup

See `lib/security.js` for the implementation and `SETUP.md` section 9 for what's operationally on whoever deploys this: put it behind HTTPS before it's internet-facing, keep `.env` and `data/` off the public internet, back up `data/app.db`. The CSP is `script-src 'self'` (not `'none'`) specifically to allow the two first-party PWA scripts — no third-party or inline scripts are permitted either way.

## PWA setup

`public/manifest.webmanifest`, `public/sw.js` (deliberately caches nothing — pages are authenticated financial data), `public/pwa-register.js`, plus icon files. Served via the explicit `PUBLIC_FILES` whitelist in `server.js`. See `SETUP.md` section 11.

## Known issues

- `node:sqlite` is still flagged "experimental" by Node itself (hence `--no-warnings` in the `npm start` script) — has been reliable in testing, but worth knowing if Cursor sees a runtime warning about it.
- The license check can be patched around by anyone reading the source — documented as an accepted limitation (same as most indie desktop software), not real DRM.
- No multi-tenant support anywhere by design — one SQLite file, one `.env`, one dashboard password per install. Do not add shared/central state without revisiting the whole self-hosted-per-buyer model this app is built around.
- This package's `.env` was intentionally stripped and replaced with nothing — copy `.env.example` to `.env` and fill in real values before running.
- `CONTROL_DECK_RICK_INTEGRATION_AUDIT.md` (included in this package) has additional detail on what a deeper Rick integration would need, and flags that Rick's actual current architecture (per the last handoff available at package time) doesn't yet expose the kind of structured task/research/approval data such an integration would read from.
