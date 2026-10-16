# Local service AI customer-service core

Reusable **FAQ, lead capture, scheduling intake, quote requests, draft follow-ups, and escalation** for local service businesses. **Ships switched OFF:** `safety.liveWidget` and all outbound paths stay `DISABLED`; Rick does not contact businesses or turn this on for a client.

## Config

| File | In git | Purpose |
| --- | --- | --- |
| `config/clients.fixture.json` | yes | CI/smoke codename client |
| `config/clients.private.json` | **no** | Real client packs (copy from vault) |

Override: `RICK_LOCAL_CS_CLIENTS=/absolute/path.json`

## Build

```bash
npm run build:local-cs-core
```

Output:

- Fixture → `dist/<slug>/` (static site guide preview + `follow-up-drafts/` + `GATE-READINESS.md`)
- Private config → gitignored `dist-private/` (override with `RICK_LOCAL_CS_OUT`)

## Quality gate

The builder runs a **quality pre-check** (websites.md 2D + local-business.md D) before writing output. Failures block the build with `QUALITY_FAIL`.

## Smoke

```bash
npm run smoke:income-local-cs-core
```

## Pricing (Runelock offer, not enforced in code)

Setup plus monthly care per `local-business.md` package **D** (`[ESTIMATE]`): standard **$750 setup + $150/mo**; founding **$500 setup + $100/mo** for the first 3 months.

Source: `01 Human/Goals.md` · `roadmap_item=income-local-cs-core`
