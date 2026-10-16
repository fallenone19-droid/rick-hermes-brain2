---
title: Income TPT samples (teacher printables drafts)
type: knowledge
project: income
status: live
updated: 2026-10-16
authority: read-only
owner: Michael
roadmap_item: income-tpt-samples
task_id: rt_6667ed33de12
live_vault_rel: 07 Knowledge/Skills/income-tpt-samples.md
---

# Teachers Pay Teachers sample products

```yaml
area: income-tpt-samples
manager: agent_marketer
owner_model: glm-5.3
status: IN USE
last_verified: 2026-10-16
next_review_due: 2026-01-14
confidence: medium
has_real_results: no
```

## 1. What this is and how it makes money

**What we make:** three original **draft** digital packs per batch aimed at TPT-class marketplaces — one **worksheets** set, one **homeschool planner** pack, and one **flashcards** sheet set. Pages are procedural SVG → PDF (no licensed characters). **Who pays:** teachers and homeschool parents on Teachers Pay Teachers or similar.

**Money model:** `[ESTIMATE]` typical single-resource prices on TPT cluster around **$3–$7** for worksheet sets and small planners (public search summaries, not live seller data). Platform fees and payout rules need official re-check before first listing (see §4). Milestone: first gated drafts → Michael review → future listing gate.

**Difference from kids printables:** `income-kids-printables.md` targets younger Etsy+TPT activity packs (mazes, tracing). This area targets **grade 3+** teacher SKUs (fractions, homeschool logs, vocabulary cards).

## 2. The playbook (step by step)

1. Run `npm run smoke:income-tpt-samples` (or `runTptSamplesPipeline({ outputRoot })`) — builds **exactly 3** drafts + `rick_human_gate_batch_v1`.
2. Michael reviews PDFs, TPT listing JSON, trademark JSON, and AI disclosure in Discord gate — **no upload**.
3. Before any live listing: trademark full check (`npm run check:trademark`), buyer-quality bars when wired, and TPT seller account gate (not opened in this task).
4. Iterate titles/niches from teardown templates (§8) after first real listings exist.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Page layout | Procedural SVG in repo | Free | ~$0 | Self-made art policy |
| PDF | `rick-pdf-render` | Free | ~$0 | Same stack as kids printables |
| Copy | glm-5.3 / worker | Free in Rick | ~$0 | Human review before publish |
| TPT upload | Disabled | — | — | `tptUpload: DISABLED` |

Cost target: **under $0.10** per draft pack in compute; listing fees TBD when account exists.

## 4. Platform rules (dated)

| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| Teachers Pay Teachers | Sellers must own or have rights to materials; no copyright infringement | TPT Help Center (general IP guidance) | 2026-10-16 | `[SINGLE SOURCE]` — re-check official seller guidelines before first upload |
| Teachers Pay Teachers | AI-assisted content may require disclosure per seller policy | TPT seller community / help pages | 2026-10-16 | `[STALE risk]` — verify current AI disclosure wording at upload time |
| Teachers Pay Teachers | Marketplace fees on sales | TPT pricing help | 2026-10-16 | `[UNVERIFIED]` — confirm current commission % before pricing |

## 5. Quality checklist (before any gate)

- [ ] At least **8 content pages** per product (answer key excluded from count for worksheets).
- [ ] PDF renders from real SVG pages; cover preview separate.
- [ ] No licensed character names in title or art (trademark screen PASS).
- [ ] `tptUpload` / `liveList` **DISABLED** in manifest.
- [ ] AI disclosure JSON present; honest scope in description.
- [ ] Worksheets include **answer key** at back only.
- [ ] Flashcards include cut-line instructions sheet.
- [ ] Original procedural art only (`art-policy`).

## 6. Compliance checklist

- Bundled trademark watch lists on title (`income-trademark-check.md`) — not legal clearance.
- Asset library `proof/asset-library.json` per draft.
- No publish, spend, or account creation in pipeline.
- Link gate batch id in handoff when Rick posts Discord card.

## 7. Reusable templates and prompts

| Asset | Location | Purpose |
|---|---|---|
| Pipeline | `src/lib/rick-tpt-samples/pipeline.ts` | 3-product batch + gate |
| Default SKUs | `contracts.ts` → `DEFAULT_TPT_PRODUCTS` | Fraction worksheets, homeschool planner, prefix/suffix cards |
| Smoke | `scripts/rick-income-tpt-samples-smoke.ts` | CI / local verify |
| CC mirror | `control-center/lib/income-tpt-samples-core.js` | UI constants |

## 8. Teardowns: why the top performers win

`[RESEARCH]` No live TPT account yet — pattern from public teacher-marketplace research and Etsy educator overlap (`etsy-digital.md` row 6): **clear grade band in title**, **preview shows real worksheet density**, **answer keys** for math, **undated planners** for year-round sales, **cut-line flashcards** with instruction page. Template: title = `[Skill] + [Format] + [Grades X–Y]`; thumbnail = cover + page count badge.

## 9. Experiments log (the only place "what worked" is recorded)

| Date | What we made | Where | Hypothesis | Check date | Result | Decision | Lesson |
|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | No listings yet |

## 10. What we have learned (rules)

- `[RESEARCH]` Teacher math worksheets that ship an **answer key** reduce refund complaints (common buyer-review theme on marketplace blogs; checked 2026-10-16, confidence: low).
- `[RESEARCH]` Undated homeschool planners sell outside August peak (Etsy educator niche note in `etsy-digital.md`; checked 2026-10-15).

## 11. Unverified and open questions

1. Current TPT commission and payout threshold — Michael or official help center when account opens.
2. Whether TPT requires separate AI disclosure field vs description text — check at upload gate.

## 12. Hand-offs

- Depends on: `research-method.md`, `income-trademark-check.md`, `income-kids-printables.md` (shared PDF/TPT JSON patterns), `income-sales-distribution-expert.md` (future listing).
- Feeds: Command Center income cards when wired.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-16 | Cursor worker rt_6667ed33de12 | Initial pipeline + 3 default SKUs + skill note | roadmap income-tpt-samples |
