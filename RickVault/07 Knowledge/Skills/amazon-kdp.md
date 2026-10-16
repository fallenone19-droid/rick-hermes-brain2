---
title: Amazon KDP books (activity and puzzle interiors)
type: knowledge
status: DRAFT for Michael to read
written_by: Cursor worker (income-skills-pass)
roadmap_item: income-skills-pass
task_id: rt_0f4bfb077829
follows: etsy-digital.md (shared PDF pipeline), research-method.md
---

# Amazon KDP books (activity and puzzle interiors)

```yaml
area: amazon-kdp
manager: agent_marketer
owner_model: glm-5.3
status: DRAFT                   # no KDP account, no uploads
last_verified: 2026-10-15
next_review_due: 2026-01-13
confidence: low                 # pipeline exists; no sales
has_real_results: no
covers: KDP activity-book pipeline (PR 592); experiment avenue `kdp` / `books` / `product`
```

---

## 1. What this is and how it makes money

**What we make:** low-content and activity books (mazes, word search, sudoku, dot-to-dot, crosswords) with answer keys, plus cover — delivered as print-ready PDFs. **Who pays:** Amazon KDP buyers; Amazon pays royalties on net print/revenue per their schedule.

**Money model:** unknown RPM and rank until section 9 has data. Starter policy note (not re-checked on kdp.amazon.com): **AI-generated content must be disclosed**; **new title cap 3 per day** (`platform-policy.md`, Roadmap 2026-10-13, `[SINGLE SOURCE]`).

**Milestone:** first $100 is many small royalty units or one higher-priced bundle; activity books compete on volume and niche keywords.

---

## 2. The playbook (step by step)

1. **Pick niche** (age band, puzzle mix). Avoid trademarked characters/themes (`income-trademark-check.md`).
2. **Run procedural pipeline** — `runActivityBookPipeline` builds **3 drafts** + human gate batch (`income-activity-book-pipeline.md`). Done = gated folder.
3. **PDF technical quality** — interiors rendered via `src/lib/rick-pdf-render` from real SVG pages. Pipeline **FAILS** if interior &lt; 24 KDP pages, malformed PDF, label-only pages, missing answers, or manifest mismatch (`income-activity-book-pipeline.md`, PR 616). Done = PASS receipt in smoke output.
4. **Buyer-quality bar** — `src/lib/rick-product-quality/bars.ts`: adult books need ≥100 puzzles (aim 200–1,000+ vs comparables), kids maze books ≥60, KDP ≥24 pages, quality gate PASS. Comparables are **PROVISIONAL** (Etsy 403 / Amazon 503 on 2026-10-15); confirm top sellers in browser before trusting counts. CLI `npm run check:product-buyer-bars`.
5. **Disclosure JSON** — pipeline emits KDP AI disclosure fields; Michael confirms against live KDP form.
6. **Compliance** (section 6) before gate.
7. **Gate:** Michael creates/uses KDP account and uploads (RED).
8. **Check at 14 days** (product kind) — rank, royalties, returns; decide scale/improve/kill → `kdp-experiments.md`.

---

## 3. Tools and cost per unit

| Step | Tool | Cost | Notes |
|---|---|---|---|
| Puzzles | `src/lib/rick-activity-books/` | $0 AI | Procedural |
| PDF | `src/lib/rick-pdf-render` | Tokens | Shared with Etsy printables |
| Trademark | `rick-trademark-check` bundled lists | $0 | Live USPTO OFF |
| Cover | SVG template in pipeline | $0 | |

Target: **pennies** in compute per book after template exists.

---

## 4. Platform rules (dated)

| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| Amazon KDP | Disclose AI-generated content | `platform-policy.md` | 2026-10-13 | `[SINGLE SOURCE]` — verify on KDP help |
| Amazon KDP | New titles capped at 3/day (claimed) | `platform-policy.md` | 2026-10-13 | `[SINGLE SOURCE]` |
| Amazon | Keyword/trademark policies for titles | Not researched | 2026-10-15 | `[UNVERIFIED]` |

---

## 5. Quality checklist (before any gate)

- [ ] Interior ≥ 24 pages; answer key matches puzzles.
- [ ] PDFs open and print; no placeholder-only pages.
- [ ] Cover title readable; niche honest.
- [ ] Trademark screen on title/subtitle.
- [ ] AI disclosure accurate.
- [ ] `income-sale-ready-quality` content gates (when enabled) pass for puzzle types shipped.

---

## 6. Compliance checklist

- [ ] Bundled trademark proof saved.
- [ ] No copied puzzle layouts from bestsellers — pattern only.
- [ ] KDP content guidelines read in browser before first upload.

---

## 7. Reusable templates and prompts

| Asset | Where |
|---|---|
| Activity book pipeline | `rick/income/activity-books/README.md`, `npm run smoke:income-activity-book-pipeline` |
| CC constants | `control-center/lib/income-activity-book-pipeline-core.js` |

---

## 8. Teardowns

No KDP bestseller teardown in repo yet. Next: pick one sub-niche (e.g. large-print mazes), record 10 visible listings from Amazon search in browser with date — `research-method.md` §4.

---

## 9. Experiments log

Empty. Product check window: **14 days**.

| Date | What we made | Where | Hypothesis | Check date | Result | Decision | Lesson |
|---|---|---|---|---|---|---|---|

---

## 10. What we have learned (rules)

1. `[RESEARCH]` **Well-formed PDF ≠ shippable** — stage 1 gates file validity; stage 2 gates puzzle quality (`income-activity-book-pipeline.md`, PR 616–617 queue).
2. `[RESEARCH]` **Three drafts per gate batch** matches Etsy/kids pipelines — one Discord human gate (`income-etsy-gate` pattern).
3. `[RESEARCH]` **Books avenue appends decisions to `kdp-experiments.md`** (`income-experiment-core.js`, 2026-10-15).
4. `[RESEARCH]` **CC `books_kdp` provider is manual-only** — no live KDP API in CC (`market-analysis.md`).

---

## 11. Unverified and open questions

1. Live KDP page experience for activity books (categories, trim, bleed).
2. Real royalty per unit for our trim/size choice.
3. Whether 3/day title cap affects a 3-book batch launch day.

---

## 12. Hand-offs

- **Sibling:** `etsy-digital.md` (shared PDF tooling and trademark CLI).
- **Task note:** `income-activity-book-pipeline.md`.
- **Experiments:** `kdp-experiments.md`.
- **Command Center:** manual KDP income rows; ledger when entered (`money-ledger.md`).

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-15 | Cursor worker (income-skills-pass) | First KDP avenue playbook; folded pipeline + PDF quality lessons from income queue. | Was only a row in `etsy-digital.md` 7A |
| 2026-10-16 | Cursor worker (stage-3 buyer bars, rt_082d19da77e5) | Step 4 + checklist point to coded buyer bars and PROVISIONAL comparables. | `michael-income-sale-ready-quality-stage-3-0088a7` |
