# Kids puzzle game template (income)

Reusable **offline-first** puzzle pack Rick can reskin for store-ready kids apps: **match**, **slide**, **memory**, and **shape sort**.

**Do not publish** from this repo. Dev-account spend and store submission stay behind Michael’s gates.

## Compliance (built in)

| Topic | Default |
| --- | --- |
| COPPA / kids privacy | No account, no analytics SDKs, no ad SDKs |
| Google Play Families | Designed for Families; no personalized/third-party ads |
| Apple Kids category | No external links in kid UI; parent area behind gate |
| Data collection | **Off** — optional local progress only (no PII) |
| Ads | **Ships OFF** — see `ADS_POLICY.md`; Families-certified SDKs only if Michael approves a separate gate |

## Monetization (default)

- **Paid app** ($1–2) on store listing, or
- **One-time unlock** in-app behind the **parent gate** (demo mode uses `reskin/default.json` → `monetization.mode`)

No third-party or personalized ads in the default template.

## Reskin

Edit `reskin/default.json` (title, colors, tile emoji, shape labels). Rebuild:

```bash
npm run build:kids-puzzle-game-template
```

Output: `rick/income/kids-puzzle-game-template/dist/` (gitignored build output; source stays in `app/`).

## Play locally

```bash
npm run build:kids-puzzle-game-template
npx --yes serve rick/income/kids-puzzle-game-template/dist -p 4173
```

Open `http://127.0.0.1:4173` — static files only.

## Smoke

```bash
npm run smoke:income-kids-puzzle-game-template
```

Source: worker job `michael-income-kids-puzzle-game-template-5b9265` · `task_id=rt_2415dd5af24f`
