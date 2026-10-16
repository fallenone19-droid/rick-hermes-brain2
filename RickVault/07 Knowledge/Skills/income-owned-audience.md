---
title: Income — owned audience (list + product CTAs)
type: knowledge
project: income
status: live
updated: 2026-10-16
roadmap_item: michael-income-owned-audience-2caff8
task_id: rt_d829090e0e92
---

# Owned audience (email list from day one)

Extends **income-newsletter-draft** (markdown issues only). One canonical list; every income SKU appends the same signup CTA. **ESP sync, send, and live signup pages ship OFF.**

## Run

```bash
npm run build:owned-audience
npm run smoke:income-owned-audience
```

## Code

- Core: `src/lib/rick-income-owned-audience/`
- CC constants: `control-center/lib/income-owned-audience-core.js`
- Fixture bundle: `rick/income/owned-audience/generated/`

## Playbook

See `newsletters.md` for CAN-SPAM, double opt-in, and provider gates.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-16 | Cursor worker rt_d829090e0e92 | Task note + wired CTAs across income pipelines | roadmap michael-income-owned-audience-2caff8 |
