---
title: Local business websites — outdated-site research
type: knowledge
project: income
status: draft
updated: 2026-10-15
authority: research-only
owner: Michael
human_contact: Michael
outreach_approval: Michael required before any contact
confidence: medium
tags:
  - local-business
  - websites
  - outreach
  - saas_websites
source: 01 Human/Goals.md
roadmap_item: income-local-sites-research
task_id: rt_5a590d686ce9
live_vault_rel: 07 Knowledge/Skills/local-business-websites.md
companion_files:
  - 07 Knowledge/Skills/local-business-do-not-contact.csv
hermes_skill: .hermes/skills/local-business/SKILL.md
---

# Local business websites — research draft

Research and drafting only. **No outreach has been sent.** Michael is the human contact; Rick/workers do not email, call, or text prospects.

`01 Human/Goals.md` is not mounted in this Linux worker checkout. This note implements the job intent from the worker card: find outdated local sites ethically, start a do-not-contact list, and map a path to **first $100**, then **$500/month** recurring.

Hermes skill (synced with brain): `.hermes/skills/local-business/SKILL.md`.

## Milestones

| Stage | Target | Realistic offer shape |
| --- | --- | --- |
| M1 | **$100** first cash | Paid **30-minute site audit** (written report + 3 prioritized fixes) or **single-page refresh** (hero, hours, click-to-call, SSL check) |
| M2 | **$500/month** total recurring | Mix of **2–3 care clients at ~$149–199/mo** or **one $499/mo** “always-on” plan (hosting pass-through + monthly update block) |

Record wins only in Control Center income / experiments when money actually settles (`revenue-os`).

## Ideal customer (start narrow)

Pick **one metro + one trade** for the first prospecting sprint (reduces drive time and copy reuse).

| Trait | Why |
| --- | --- |
| 3–20 employees, owner still answers the phone | Fast yes/no; feels pain from missed calls |
| Already on Google Business Profile | Proves they care about local search |
| Website looks 5+ years old or is Facebook-only | Clear before/after story |
| Not a franchise with corporate web lock-in | You can actually ship |

**Starter niches (rotate one at a time):** HVAC, dental, independent auto repair, boutique law (estate/wills), landscaping, local catering.

## How to find prospects (manual, ToS-safe)

Do **not** bulk-scrape Maps, Yelp, or social graphs. Use human-paced research:

1. **Google Maps (browser)** — search `{trade} near {city}`; open each **public website** from the listing (stay under ~15 reviews/hour; you're qualifying, not harvesting).
2. **Chamber of commerce / BBB directory** — public member pages often list legacy URLs.
3. **Drive-by / local knowledge** — Michael’s own neighborhood beats random national lists.
4. **“Website” field empty** — note “GBP-only”; offer micro-site or GBP landing sync as upsell later.

For each candidate, open the site once in Chrome device toolbar (mobile + desktop). Log results in the table below — **no PII beyond what’s already public on the site**.

### Outdated signals (score 1–5)

| Score | What you saw |
| --- | --- |
| 5 | Dead link, HTTP-only, or obvious template from 2010-era |
| 4 | Mobile broken, no clear CTA, copyright ≤ 2019 |
| 3 | Dated but functional; minor refresh could win |
| 2 | Decent; only copy/SEO tune-up |
| 1 | Recently redesigned; skip |

Also note: HTTPS yes/no, has contact form, loads in &lt;5s on LTE (subjective), linked from GBP.

## Prospect log (template)

Copy rows as you research. Replace `PROSPECT-001` with a neutral id until Michael names a business in approved outreach.

| id | trade | city_area | public_url | outdated_1_5 | https | mobile_ok | next_step | outreach_status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PROSPECT-001 | example HVAC | north metro | `https://…` | 4 | no | no | draft audit bullets | not_contacted |
| PROSPECT-002 | | | | | | | | |

`outreach_status`: `not_contacted` → `draft_ready` → `michael_approved` → `sent_by_michael` → `replied` / `declined` / `do_not_contact`.

## Do-not-contact list

**File:** `07 Knowledge/Skills/local-business-do-not-contact.csv` (append-only).

Before any outreach draft, grep the CSV for the business name, phone, or domain. If listed, **stop** — no exceptions.

Reasons to add: owner asked no contact, wrong number, competitor, personal connection off-limits, legal/professional restriction, or Michael says stop.

## Offer ladder (draft pricing — validate with Michael)

| Tier | Price | Deliverable | Fits milestone |
| --- | --- | --- | --- |
| Audit | **$99–149** | PDF/Loom: 10-point score, 3 fixes, no implementation | M1 → first **$100** |
| Quick win | **$299–499** one-time | Single page or homepage rebuild on Michael’s stack (WordPress, static, or CC template) | Bridge to care |
| Care Basic | **$99–149/mo** | Hosting monitor, plugin/security updates, 30 min edits | Part of M2 |
| Care Plus | **$199–249/mo** | Basic + monthly content tweak + uptime report | M2 with 2 clients |
| Care Pro | **$449–549/mo** | Plus local SEO hygiene (GBP post draft for Michael to publish) | One client ≈ **$500/mo** |

Market reference (not our prices): SMB subscription sites often land **$34–300/mo** all-in; WordPress care plans **~$95+/mo** (SiteCare-style). Position as **local, fast, one throat to choke** — not cheapest.

## Audit outline (what Rick drafts, Michael delivers)

1. **First impression (5 sec)** — headline, phone visible, trust (license/insurance/reviews)?
2. **Mobile** — tap-to-call, address/map, readable text
3. **Technical** — HTTPS, broken links, form test (manual submit to test inbox)
4. **Local SEO basics** — title tag, city in H1, GBP link match
5. **Speed sanity** — obvious huge images or render-blocking junk (no need for paid tools on v1)
6. **Next 3 actions** — ordered by impact vs effort

## Outreach copy (draft — Michael sends)

**Subject:** Quick note about `{Business}`’s website

**Body:**

> Hi — I’m Michael, a local developer. I was looking at `{trade}` businesses in `{area}` and noticed your site `{specific_observation}` (for example: didn’t load well on my phone / still shows copyright 2017).
>
> I’m not selling a big agency package. I help owners with a short paid audit ($99) or a small refresh if it’s useful. If you’d rather I not follow up, just say so and I’ll add you to my do-not-contact list.
>
> — Michael  
> `{phone}` · `{email}`

Rick must **not** send this. Status stays `draft_ready` until Michael sets `michael_approved`.

## Competition & positioning

| Alternative | Weakness you exploit |
| --- | --- |
| DIY Wix/Squarespace | Stalled half-finished sites |
| Offshore $299 one-shot | No ongoing care; ghost after delivery |
| Big agency $5k+ | Overkill for 5-page service business |

Your wedge: **fast audit → visible fix → optional monthly care** with a real local contact (Michael).

## Risks

| Risk | Mitigation |
| --- | --- |
| CAN-SPAM / TCPA | No automated email/SMS; Michael sends; honor DNC immediately |
| Scraping ToS | Manual lists only |
| Scope creep | Fixed audit template; care plan caps edit minutes |
| Invented revenue | Ledger + experiments only |

## Next actions (numbered)

1. Michael picks **city + trade** for sprint 1.
2. Manually fill **10 rows** in the prospect log (delete example rows).
3. Rick drafts **3 audit outlines** for highest `outdated_1_5` scores — still no send.
4. Michael approves one outreach target; sends one email; log `sent_by_michael`.
5. On first **$100** payment, open income experiment with 14-day **scale/improve/kill** (`revenue-os`).
6. Remove template row from `local-business-do-not-contact.csv` when adding first real DNC entry.

## Experiment hook

When M1 hits, create Control Center experiment:

- **Hypothesis:** Local `{trade}` owners pay for audit/refresh when shown mobile screenshot of their own site.
- **Check:** 14 days after first send batch of 5 (Michael-sent).
- **Kill:** Zero replies after 5 thoughtful emails → new niche or offer tweak.

---

*Research draft complete for task `rt_5a590d686ce9`. No live prospects logged; no contact attempted.*
