# Local business website demos (income)

Replacement-site **design previews** for researched local prospects. **Do not contact businesses.** Real client identifiers belong in `research/prospects.private.json` (gitignored), synced from your vault — never commit legal names, addresses, or live URLs from outreach.

## Research input

| File | In git | Purpose |
| --- | --- | --- |
| `research/prospects.fixture.json` | yes | CI/smoke + safe placeholder prospects |
| `research/prospects.private.json` | **no** | Your researched prospects (copy from vault) |

Override path: `RICK_LOCAL_SITES_RESEARCH=/absolute/path.json`

## Build demos

```bash
npm run build:local-sites-demos
```

Output: `demos/` for the fixture; real-prospect research (anything but `prospects.fixture.json`) goes to the gitignored `demos-private/` so real names are never committed (override with `RICK_LOCAL_SITES_DEMOS_OUT`). Each slug is a static `index.html` + `styles.css` (no inline styles, no Google Fonts).

## Smoke

```bash
npm run smoke:income-local-sites-demos
```

Source: `01 Human/Goals.md` · `roadmap_item=income-local-sites-demos`
