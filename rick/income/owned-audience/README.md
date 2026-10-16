# Owned audience + newsletter drafts

One **email list from day one** (fixture signup URL until Michael's gate). Every income product copy includes the same list CTA. Newsletter issues are **markdown drafts only** — no ESP sync or send.

## Authority

- **List / ESP / send:** Michael approves provider, signup page, and first broadcast.
- **Fixture URL:** `https://example.invalid/rick-owned-audience-signup-fixture` — replace before any live listing references a real URL.

## Commands

```bash
npm run build:owned-audience
npm run smoke:income-owned-audience
```

Fixture output: `generated/` (tracked). Private list config: `config/list.private.json` (gitignored; copy from `.example`).

## Playbook

`RickVault/07 Knowledge/Skills/newsletters.md` and `income-owned-audience.md`.

Source: `01 Human/Goals.md` · `roadmap_item=michael-income-owned-audience-2caff8` · `task_id=rt_d829090e0e92`

**Ships switched OFF** for ESP sync, send, and live signup pages — nothing changes until you enable a provider behind a gate.
