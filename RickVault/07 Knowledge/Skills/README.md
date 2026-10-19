---
title: Skill notes — one source of truth
type: knowledge
status: APPROVED rule (proposed by Claude Code 2026-10-15, lands with PR "Skill notes: one source of truth")
---

# Skill notes: one source of truth

**The repo copy of this folder is the source of truth.** Cloud workers can only read the repo, so the playbooks live here. The copy on Michael's PC (`RickVault/07 Knowledge/Skills/` in OneDrive) is a mirror for reading in Obsidian; edit the repo file through a pull request, then copy it down. Two versions of the same note must never drift apart.

## The gold-standard playbooks (follow these)
| File | What it is |
|---|---|
| `_SKILL-NOTE-TEMPLATE.md` | The 12-section template every area note follows, plus the review checklist. |
| `research-method.md` | How to research: sources, dates, confidence labels, teardowns. |
| `platform-policy.md` | Platform rules per platform, dated (starter). |
| `local-business.md` | Local-business services (the reference note). |
| `websites.md` | Websites for local businesses (reference build: runelocklabs.com). |
| `etsy-digital.md` | Etsy digital products; section 2C holds the worker niche ranking. |
| `asset-library.md` | Licensed or self-made assets only; `proof/asset-library.json` records. |
| `video-editing.md` | Short/long video production and publishing (YouTube, Shorts, TikTok). |
| `amazon-kdp.md` | KDP activity/puzzle books (shared PDF pipeline with Etsy printables). |
| `digital-products.md` | Non-Etsy digital SKUs (templates, workflows, Gumroad-class). |
| `income-sales-distribution-expert.md` | Sales and distribution research, teardowns, trend radar, and marketing scorecard (all income streams). |
| `sales-distribution.md` | Cross-lane SEO, A/B tests, pricing drafts, and launch playbooks. |

Remaining-area notes (filled 2026-10-19, `skills-remaining-areas`; this also covers the matching `income-skills-pass` stub list). Research method: [`research-method.md`](research-method.md). Merge into these files; do not fork.

| File | What it is |
|---|---|
| `newsletters.md` | Owned list + markdown issues; ESP send gated |
| `personal-assistant.md` | Email drafts only; Michael sends |
| `affiliate.md` | FTC disclosure first; no network signup |
| `stock-research.md` | Paper log only; not advice; never trade |
| `stock-content.md` | Disclosed local sample; do not upload |
| `saas.md` | Micro-SaaS ranking (approval ledger first) |
| `mobile-games.md` | Local game slice; store accounts gated |
| `mobile-apps.md` | Utility apps after the game slice |

Other files here are older stubs or **task notes** (`income-*.md`, `*-experiments.md`, `market-analysis.md`, `money-ledger.md`, `real-market-data.md`, `local-business-websites.md`). `local-business-websites.md` is now a pointer: its content was folded into `websites.md` (2026-10-15). `income-local-sites-*`, `income-etsy-gate`, `income-kids-printables` and `income-activity-book-pipeline` are run guides for built tools; their lasting facts live in `websites.md` 7A and `etsy-digital.md` 7A. Task notes describe one tool or run; they are not playbooks.

## Rules for workers (and for Claude Code)
0. **License rule (standing):** only MIT / Apache-2.0 / BSD / ISC / Zlib / Unlicense / CC0 software and models may go into anything Rick builds, sells or hosts. Never GPL/LGPL/AGPL, non-commercial, capped (LTX, Llama, HunyuanVideo, Gemma) or fair-code/source-available licenses (MPL-2.0 only if used unmodified); unknown = not allowed; check model weights separately; record each one in the asset library first. Hybrid rule: local first for volume work once the 3090 PC exists, Cursor for code, Claude for hard problems and quality control.
1. **Before you write about an area**, read `_SKILL-NOTE-TEMPLATE.md` and `research-method.md`, then check whether `<area>.md` already exists in this folder.
2. **If it exists, merge into it.** Put your findings in the matching numbered section (2 playbook, 3 tools and cost, 4 platform rules, 5 and 6 checklists, 8 teardowns, 10 rules, 11 open questions). Keep what is already there. Add a row to its Update log (date, who, what changed, why). Label new material with its confidence and source/date as the template requires.
3. **If it does not exist, create `<area>.md` from the template** (all 12 sections; say "no data yet" where true). Do not create `<area>-research.md`, `<area>-notes.md` or any parallel file for the same area.
4. **Never overwrite a gold-standard note** with a shorter or different version. A disagreement goes in the note as a dated, labelled entry (see how `etsy-digital.md` section 2C sits beside 2A).
5. **Task notes are fine** for a tool or a run (for example a builder's README), but any lasting finding (a rule, a number, a platform fact) belongs in the area note too, and the task note links to it.
6. Real results go in section 9 only. Research is never written there.
