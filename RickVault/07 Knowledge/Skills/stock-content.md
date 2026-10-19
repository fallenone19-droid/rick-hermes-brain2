---
title: Stock content (disclosed drafts; do not upload)
type: knowledge
status: DRAFT
written_by: Cursor worker (skills-remaining-areas)
roadmap_item: michael-skills-remaining-areas-429dea
task_id: rt_86e806e78208
---

# Stock content (images / video for libraries)

**Decision:** **do not upload** anything and **do not create a contributor account.** Draft **one disclosed sample** locally (prompt + human edits + caption that says AI was used). Contributor sites' AI rules were **not readable** this run (Shutterstock, Adobe Stock blocked). Confidence: **low** for whether any major library will accept our files. Method: [`research-method.md`](research-method.md). Later upload work is `income-stock-content`; this note is the playbook it should merge into.

```yaml
area: stock-content
manager: agent_marketer
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-19
next_review_due: 2027-01-17
confidence: low
has_real_results: no
```

## 1. What this is and how it makes money

**What we make:** stills or short clips licensed through a stock library. **Who pays:** a designer or brand who licenses the file; the library pays a contributor share.

**Profit per license (unknown):**

| Piece | Amount | Label |
|---|---|---|
| Buyer license price | unknown | Adobe/Shutterstock storefronts unread |
| Contributor share | unknown | Contributor agreements unread |
| Generation cost | `[ESTIMATE] $0` if local/code-generated on an allowed model; paid APIs = gate | Must match `asset-library.md` license rule |
| Profit | **unknown** | Do not rank libraries on money |

US Copyright Office (Federal Register, effective 2023-03-16, text retrieved 2026-10-19): when AI determines expressive elements, that material is **not** copyrighted and **must be disclaimed** on a registration application; applicants have a **duty to disclose** AI-generated content (https://www.govinfo.gov/content/pkg/FR-2023-03-16/pdf/2023-05321.pdf — this run retrieved a copy via `d9p7civm2914u.cloudfront.net/.../Copyright-AI-Guidance.pdf`). Confidence: **medium** for the registration rule (official FR text); **low** for whether a stock site will accept the file. Marked `[STALE]` vs the 90-day platform-fee clock; re-read before any registration.

**Kill rules (proposed):**
- Kill a site that forbids AI and we cannot meet the rule honestly.
- Kill a batch if the caption hides AI use.
- Do not upload on the first “maybe they allow it” blog. Need the library's own help page (Michael screenshot if bots are blocked).

## 2. The playbook (step by step)

1. **Read the library's contributor AI page in a normal browser** (Michael, if this worker is blocked). Record URL, date, allow/deny/disclose. Done = table row in §4.
2. **Generate locally** with an **allowed** model only (MIT/Apache/BSD/ISC/Zlib/Unlicense/CC0 weights; record in asset library first). No Llama/Gemma/LTX/Hunyuan. Cost $0 if already installed.
3. **Human pass:** crop, text, composition. Pure prompt-and-ship is likely unregisterable (FR 2023, above).
4. **Caption template** in §7. Done = one sample on disk, **not** uploaded.
5. **Trademark check** on any readable text in the image (`income-trademark-check.md`).
6. Upload, if ever: Michael Approve bound to the file hash.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Image | Local allowed model or code/SVG | Free first | $0 `[ESTIMATE]` | Paid APIs gated |
| Video | ffmpeg CLI already used in `video-editing.md` | Free as a local tool | $0 | Do **not** bundle ffmpeg into a sold app until its exact build license is recorded in the asset library (unknown this run) |
| Upload | none | — | $0 | |

Cost target: **$0** until an approved contributor account.

**ffmpeg note:** this worker did not re-open FFmpeg's license file this run. Treat bundling as **UNVERIFIED**; using a preinstalled CLI on the PC for drafts is the cheap path already used in `video-editing.md`.

## 4. Platform rules (dated)

| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| U.S. Copyright Office | Disclose AI-generated material on registration; AI-determined expression is not copyrightable | FR 2023-03-16 policy, retrieved 2026-10-19 | 2026-10-19 | CURRENT legal policy; `[STALE]` vs 90-day ops clock |
| Adobe Stock contributor AI | unknown | helpx.adobe.com **rejected** this run | 2026-10-19 | unknown — Michael screenshot |
| Shutterstock contributor AI | unknown | shutterstock.com **not fetched** | 2026-10-19 | unknown |
| Canva | Canva content may not be used to create your own stock clipart | `etsy-digital.md` [S30] (Canva 403) | 2026-10-14 | CURRENT in sibling; do not launder Canva into stock |
| Asset license | Only allowed licenses in anything we sell | `asset-library.md` + Goals license rule | 2026-10-19 | CURRENT policy |

## 5. Quality checklist (before any gate)

- [ ] Looks like something a stranger would license (not a muddy prompt dump)
- [ ] No celebrity, brand, or trademarked text
- [ ] AI disclosure in the caption and in any copyright form
- [ ] Model/weights recorded in the asset library
- [ ] File is original to us this run (not scraped)

## 6. Compliance checklist

- [ ] Site ToS re-read the day of upload
- [ ] Releases for recognizable people/places if the site requires them
- [ ] No mass scraping of other stock sites for “inspiration packs”
- [ ] Honest marketing only

## 7. Reusable templates and prompts

- **Caption:** “Generative AI used for [base render]; human edited [list]. Not a photograph of a real person.”
- **Reject prompt:** no named brands, no “in the style of [living artist]”, no photoreal kids.

Sample draft (not uploaded): one 16:9 SVG or local render of a generic workshop bench, no logos. File stays in a private folder until a gate; do not commit binary dumps.

## 8. Teardowns: why the top performers win

No top-10 stock listing teardown (library search pages unread). Pattern from public contributor blogs is **UNSOURCED** and unused. Next allowed route: Michael screenshots of 10 live similar listings (title, price if shown, keyword tags, whether AI is labelled).

## 9. Experiments log

| Date | What we made | Where | Hypothesis | Check date | Result (views, clicks, sales, payout) | Decision (scale, improve, kill) | Lesson |
|---|---|---|---|---|---|---|---|

## 10. What we have learned (rules)

1. `[RESEARCH]` If AI chose the expression, disclaimer is required for U.S. registration (FR 2023-03-16, retrieved 2026-10-19).
2. `[RESEARCH]` Do not guess a library's AI policy when the page cannot be read (`research-method.md` §1; this run).
3. `[RESEARCH]` Canva assets are not a stock source (`etsy-digital.md` [S30]).

## 11. Unverified and open questions

1. Exact Adobe Stock and Shutterstock generative-AI contributor rules — Michael screenshot.
2. Contributor payout tables.
3. Whether a human-edited local render is worth uploading at all versus selling the same file as an Etsy/digital SKU we already know (`digital-products.md`).

## 12. Hand-offs

Depends on `research-method.md`, `asset-library.md`, `platform-policy.md`, `digital-products.md`. Pointer from `etsy-digital.md` related notes. Command Center: no stock adapter.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Created playbook; no upload; FR AI-registration source | Remaining stub list |
