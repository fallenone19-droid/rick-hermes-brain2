---
title: Digital products (non-Etsy: templates, workflows, Gumroad-class SKUs)
type: knowledge
status: DRAFT
written_by: Cursor worker (income-skills-pass)
roadmap_item: income-skills-pass
task_id: rt_0f4bfb077829
---

# Digital products (templates, workflows, datasets)

```yaml
area: digital-products
manager: agent_marketer
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-15
next_review_due: 2026-01-13
confidence: medium            # opportunity-pool research only
has_real_results: no
```

---

## 1. What this is and how it makes money

**What we make:** downloadable templates and kits (Notion/Cursor rules/n8n workflows, UI/icon packs, niche CSV+PDF research products, resume kits) sold on Gumroad, Etsy digital, or own site. **Who pays:** solopreneurs and creators.

**Evidence for priority (research-only, not launched):** `income-opportunity-pool.md` ranked **AI workflow templates** (#1 composite 7.1) and **design asset packs** (#2) highest for skill fit and time-to-first-dollar (task rt_94aa96c8ced8, 2026-10-15). **Deprioritize licensed audio** (#10) unless tied to video/book IP.

---

## 2. The playbook (step by step)

1. Pick **one wedge** from pool seeds (`control-center/lib/income-opportunity-pool-seeds.js`) — do not launch all ten.
2. Trademark + originality check (`income-trademark-check.md`).
3. Build smallest SKU (one template + README + licence).
4. Use **Etsy digital playbook** when listing on Etsy (`etsy-digital.md`); use **own site** under Runelock only with gates (`websites.md`).
5. Quality: real screenshots of real files; no placeholder PDFs (shared `rick-pdf-render` rules from PR 616).
6. Gate batch of 3 where a pipeline exists; otherwise single-SKU gate.
7. **14-day** experiment check → `digital-experiments.md` when avenue `digital`.

Weekly opportunity scout remains **OFF** until `INCOME_OPPORTUNITY_WEEKLY_ENABLED=1` (`income-opportunity-engine.md`).

---

## 3. Tools and cost per unit

Cheap: glm-5.3 + code-generated assets. Paid marketplaces or SEO tools = spending gate.

---

## 4. Platform rules (dated)

| Platform | Rule | Checked | Status |
|---|---|---|---|
| Etsy digital | See `etsy-digital.md` §4 | 2026-10-14 | DRAFT sibling |
| Gumroad/Payhip | Not researched | 2026-10-15 | `[UNVERIFIED]` — future `gumroad-payhip.md` |

---

## 5–6. Quality and compliance

Same as `etsy-digital.md` §5–6 for listings; add **honest scope** for workflow templates (what Rick/Hermes does and does not do). No implied income guarantees.

---

## 7. Reusable assets

| Pipeline | Note |
|---|---|
| Etsy gate | `income-etsy-gate.md` |
| Kids printables | `income-kids-printables.md` |
| Market demand report | `real-market-data.md` when keys set |

---

## 8. Teardowns

Use `income-opportunity-pool.md` table as research backlog; replace with live teardowns per `research-method.md` when a wedge is chosen.

---

## 9. Experiments log

Empty.

---

## 10. What we have learned (rules)

1. `[RESEARCH]` **Pool rows are heuristic scores, not sales proof** (`income-opportunity-pool.md`).
2. `[RESEARCH]` **Rick-built tool licensing** scores high recurring potential but slow time-to-first-dollar — needs packaging and buyer conversation before spend (pool rank #7).
3. `[RESEARCH]` **Resume products** — fast to list, extreme competition (pool seed `resume_products`).

---

## 11. Open questions

Which single wedge gets the first 3-SKU gate batch after Etsy experiments?

---

## 12. Hand-offs

`etsy-digital.md`, `websites.md`, `income-opportunity-pool.md`, `digital-experiments.md`.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-15 | Cursor worker (income-skills-pass) | Created avenue note; merged opportunity-pool queue rankings. | Digital lane lacked a playbook |
