---
title: Websites for local businesses (builds, redesigns, care plans, AI site assistant) under Runelock Labs
type: knowledge
status: DRAFT for Michael to read (self-reviewed against the template checklist by Claude Code)
written_by: Claude Code
roadmap_item: skills-local-business-playbook (#29, second half: websites)
follows: local-business.md (same template, same research method)
---

# Websites for local businesses: builds, redesigns, care plans, and the AI site assistant

```yaml
area: websites
manager: agent_automation
owner_model: glm-5.3            # managers keep this note up to date; this first version was written by Claude Code
status: DRAFT                   # research only; no clients, no outreach, no accounts created, nothing deployed for anyone
last_verified: 2026-10-14
next_review_due: 2026-12-13     # 60 days: prices, privacy laws and AI-chat rules move
confidence: medium              # public research only; every price below is an asking price, none is a closed deal
has_real_results: no
brand: Runelock Labs (https://runelocklabs.com), NOT incorporated, never call it an LLC
service_area: Southern Indiana (incl. Scottsburg and nearby towns), Louisville KY, and remote
reference_build: https://runelocklabs.com (live on Render; private repo fallenone19-droid/ridgecraft-labs-website)
covers: roadmap #29 second half; Income Idea Bank website/lead-generation ideas; feeds #17 and #18
not_covered_here: Google Business Profile, reviews, social media and the phone/chat AI service (local-business.md)
```

Source keys like **[S3]** point to the Sources list at the bottom. Every fact carries `(checked 2026-10-14)` through that list. Confidence labels: **CONFIRMED** = two or more independent sources; **SINGLE SOURCE** = one source, do not decide money on it; **VENDOR PAGE** = the seller's own page, an asking price not a market price; **[ESTIMATE]** = our own number with the method shown; **[UNVERIFIED]** = no good source yet.

**Who sells this (from Michael's Runelock handoffs; facts first).** Everything here is sold under **Runelock Labs**, the company. **Rick is the AI product behind it** and is still under development: never present Rick as a finished commercial platform. Runelock Labs is **not incorporated**: say "Runelock Labs", never "LLC" or "Inc.", and imply no registered entity, insurance or trademark (owning a domain is not registration or clearance). Public contact today: https://runelocklabs.com and the Gmail address shown on the site (a business address on the domain is a to-do). **Service area:** Southern Indiana, Louisville KY, remote. **Priority customers:** contractors, flooring retailers, repair businesses, other service providers, manufacturers, local retailers. **Barber shops are not a priority.** Websites (builds, redesigns, maintenance, AI assistant install) are the main offer, and **the runelocklabs.com site is the portfolio piece** for now. Never present an unsolicited demo as client work. Old names (Ridgecraft Labs, "Runework Labs", runeworklabs.com) must never appear in anything sent. (source: Runelock Website and Business Handoff 2026-10-14 sections 1, 11, 12, 15 [S3]; REVIEW.md 19:22 [S4], checked 2026-10-14)

---

## 1. What this is and how it makes money

**What we make:** simple, fast, honest websites for local businesses that have no site or an outdated one, kept alive by a monthly care plan, with an optional AI assistant. **Who pays:** the owner of a contractor, flooring, repair, manufacturing or retail business in Southern Indiana or Louisville (or a remote client). They already buy websites: local asking prices run from about $200 to more than $7,500 one-time, with monthly plans from $19 to $399 (section 4A).

| Offer | What the customer gets | Who does what |
|---|---|---|
| **A. Site Starter** | Up to 5 pages, mobile-first, contact/quote form, map and click-to-call, Google Business Profile link, basic local SEO, privacy page | Rick drafts copy and builds from our template; Michael runs discovery, approvals and launch |
| **B. Site Plus** | Up to 10 pages (one page per service), before/after or project gallery, analytics, Search Console, structured data | same |
| **C. Redesign** | Same business, same domain, better site; content moved over and rewritten | same, plus a handover of the old site's logins by the owner |
| **D. Care plan** | Hosting watch, backups, security updates, small content edits each month, uptime check | Rick drafts changes; Michael approves and deploys |
| **E. AI Site Assistant** | A website chat widget that answers from an approved knowledge pack and collects quote requests (rules in 2D) | Rick drafts the pack; the client approves; priced with local-business.md service D |

**The money model.** One-time build fee plus monthly care (recurring). Our own cost per site is small: Rick's tokens, free hosting, and Michael's time. Hosting and the domain are in the **client's own accounts** (they own them), so we carry no hosting bill and no lock-in.

**Milestone arithmetic (our math; every price is a proposal, `[ESTIMATE]`):** the first $100 needs one customer, not volume (a single founding Starter is $750). $500 a month of recurring income is about 7 care plans at $75. The scarce resource is not price but customers and Michael's hours, so the plan is built around few clients served well.

**Milestone served:** first $100, then $500 a month, then predictable recurring income (Goals note). Websites are the lead offer because the work is mostly code Rick can write, the product is visible proof of ability, and every site creates a monthly care relationship that also sells the local-business services.

---

## 2. The playbook (step by step)

Each step ends "done = ...". Everything is a draft until Michael approves. **Contacting a business, creating an account, deploying a site, changing runelocklabs.com, buying a domain and sending any email are RED gates for Michael.** Rick sends nothing.

1. **Pick the niche and the town.** One priority type in one area first (for example flooring retailers in Floyd/Clark/Scott counties, or HVAC contractors in Louisville). Evidence for need: about 17% of small businesses have no website (a 2026 census of 91,904 sites) and the average small-business site scores 58/100 on mobile speed (same census, via one search summary, SINGLE SOURCE [S12]); no source on how many contractors specifically; treat the need as unproven until 5 owners are asked. Done = a one-page niche note with 2 sources.
2. **Build the free audit (the hook).** For one named business, Rick reads only its PUBLIC pages the normal way and runs free tools: Google PageSpeed Insights/Lighthouse (free; the API has a free key and a default 25,000/day quota per one guide [S13]), the WAVE accessibility checker (free [S14]), a mobile view, and a check that the site links to a working Google Business Profile. Write a one-page audit: load time, mobile layout, broken links, missing title/description, contact form works, accessibility errors, what a customer cannot find in 10 seconds. No logins, no scraping at scale, no private data. Done = an audit Michael can read in 2 minutes.
3. **Prepare the first-5 list** (same rules as local-business.md section 2A: warm first, in person, referrals; no bought lists; Michael makes every contact). Done = 5 named real businesses with a reason each.
4. **Concept, only if asked or after a conversation (never unsolicited as "your site").** A concept page uses placeholders, not their logo or photos; carries a visible banner "Concept for discussion, not your live website"; is `noindex`, on an unlisted address, and removed after 14 days. It is never shown as client work, never indexed, and never uses a business's logo, photos or name as if endorsed (`[UNVERIFIED]` legal detail: ask a professional before using any third-party mark). Done = a concept Michael can show on a phone.
5. **Discovery (Michael, 30 to 45 minutes).** Use the questionnaire in section 7: services, service area, hours, licences, photos they own, three competitors they respect, what a good phone call looks like, who updates it. Done = notes filed per client.
6. **Scope and quote.** Use the package table in 2B and the one-page agreement template (section 7). Fixed page count, named extras, what is not included, who owns what. Michael with a professional finalises the contract. Done = signed agreement and a 50% deposit via the way Michael sets up (a RED gate).
7. **Collect content.** The client supplies logo, real photos and facts. Rick writes the copy from the questionnaire and marks every claim "client to confirm". No invented testimonials, awards, years in business, certifications or prices. Done = a content sheet the client signed off.
8. **Build** from the Runelock static template (HTML/CSS/JS; stack choice in 2C). Rick builds in a branch; nothing deploys. Done = a build that passes the quality checklist (section 5).
9. **Client review.** A private, unlisted preview. One included revision round (section 2B). The client approves in writing (email counts). Done = written approval.
10. **Launch (RED gate).** Domain and hosting are in the client's accounts; Michael or the client points DNS; HTTPS verified; forms tested end to end; Search Console and the Google Business Profile website link updated. Done = live, checked on a phone, and the first test enquiry arrived.
11. **Handoff and care plan.** One-page handoff (what was built, logins held by the client, how to ask for edits). Sign up for the care plan or end cleanly. Done = handoff delivered.
12. **Check at 14 and 30 days.** Enquiries, form submissions, calls, PageSpeed, any complaints. Record in section 9. Decide: keep, fix, drop (per `income-keep-or-drop`).

### 2A. Who to target first (fit score, Rick drafts, Michael decides)
Priority: contractors (HVAC, plumbing, electrical, roofing), flooring retailers, repair businesses, other service providers, manufacturers, local retailers. Fit signals Rick can see from public pages: no website or a link that fails, a site not usable on a phone, no contact form or click-to-call, no service-area text, a stale year in the footer, a weak Google Business Profile, a high-value job (one lead worth $200+), an owner easy to reach. Skip chains, franchises (corporate controls the site), anyone with a reputation problem we'd be asked to hide, and barber shops/salons (not a priority). The 43 hardware and sponsorship organizations already contacted are never pitched for websites either (they are on the do-not-contact list).

### 2A-1. Finding outdated-site prospects by hand (merged from worker research, PR 583, 2026-10-15)
`[RESEARCH]`, heuristic: the worker could not read `01 Human/Goals.md` and logged no real prospects. Use it as a method, not as evidence. Sell under Runelock Labs (section 1); nothing here is sent without Michael.

- **Narrow first:** one town and one trade per prospecting sprint (less travel, more reusable copy). Starter trades to rotate one at a time: HVAC, dental, independent auto repair, small estate-law, landscaping, local catering. Good fit: 3-20 people, the owner still answers the phone, a Google Business Profile exists, the site looks 5+ years old or is only a Facebook page, not a franchise with a corporate web lock.
- **Human-paced and terms-safe:** Google Maps in a normal browser (search "{trade} near {town}", open each public website; stay slow, you are qualifying, not harvesting), chamber-of-commerce or BBB member pages, and Michael's own neighbourhood. No bulk scraping of Maps, Yelp or social graphs. A listing with an empty "website" field is noted as "profile only" (a later micro-site upsell).
- **Look at each site once, mobile and desktop**, and score how outdated it is. Record no personal data beyond what the site already shows publicly.

| Score | What you saw |
|---|---|
| 5 | Dead link, plain-HTTP only, or an obvious 2010-era template |
| 4 | Broken on a phone, no clear call to action, copyright year 2019 or older |
| 3 | Dated but works; a small refresh could win |
| 2 | Decent; only copy or search tune-up |
| 1 | Recently redesigned; skip |

Also note: HTTPS yes/no, contact form yes/no, loads in under 5 seconds on mobile data (a rough judgement), linked from the business profile.

**Prospect log columns:** `id` (a neutral PROSPECT-001 until Michael approves naming a business), `trade`, `area`, `public_url`, `outdated_1_5`, `https`, `mobile_ok`, `next_step`, `outreach_status`. **Status ladder:** `not_contacted`, then `draft_ready`, then `michael_approved`, then `sent_by_michael`, then `replied`, `declined` or `do_not_contact`. Before any draft, search `local-business-do-not-contact.csv` (append-only) for the name, phone and domain; if listed, stop. Reasons to add: the owner asked, wrong number, a competitor, a personal connection, a legal or professional limit, or Michael says stop.

### 2B. Packages and prices (a PROPOSAL; every number `[ESTIMATE]` until real clients answer)
Method: price at or just above the low-middle of local asking prices in 4A (we have no portfolio of client work yet, so not at the top), keep a clear step to a bigger package, and keep margin over our cost (section 3).

| Package | Included | Standard | Founding (first 3 clients) | Why |
|---|---|---|---|---|
| **A. Site Starter** | up to 5 pages, mobile-first, contact form, map, click-to-call, GBP link, basic local SEO, privacy page, 1 revision round, 30 days of fixes | $1,200 | $750 | Local starter asks sit at $299 to $999 (low-cost shops) and $1,000 to $3,000 (small agencies) (4A) |
| **B. Site Plus** | up to 10 pages, gallery, analytics, Search Console, structured data, 2 revision rounds | $2,200 | $1,500 | Local custom builds $1,500 to $7,500; typical about $3,000 for one shop (4A) |
| **C. Redesign** | A or B built on an existing business's content and domain | from $900 | from $600 | One local shop says redesigns that don't move hosting or email are often under $1,500 (4A) |
| **D. Care plan** | hosting watch, backups, security updates, up to 1 hour of edits a month, uptime check | $75 a month | $49 a month for 6 months | Local plans range from $19 (hosting-only style) to $99 (maintenance) to $250 to $399 (with SEO) (4A) |
| **D2. Care Plus** | everything in D, plus up to 90 minutes of edits a month (copy, photos, hours), an uptime alert to Michael, a short monthly performance note, a seasonal call-to-action review, and a Google Business Profile post drafted for Michael to publish | $150 a month | $150 a month (no founding discount) | Sits between the $99 maintenance plans and the $250 to $399 plans that include SEO (4A) |
| **E. AI Site Assistant** | knowledge pack, widget, quote-request capture, 30-day tuning | priced with local-business.md service D | same | Same service, same terms |
| Extras | extra page $100; extra revision round $100; copywriting by Rick is included; photography is the client's | | | Local extra pages run $65 to $199 (4A) |

**Care plan decisions (Michael, 2026-10-15):** the $30 a month Monitor tier is dropped (it was below the proposed $39 care floor and is not in this table). Care (D) stays at $75 a month, founding $49 a month for the first 6 months, for the first 3 clients. Care Plus (D2) is confirmed at $150 a month. The proposal and outreach drafts (`income-local-sites-proposals`) now use only these two care tiers. Michael still approves every quote before a prospect sees a number.

Terms: fixed scope in writing, 50% deposit and 50% at launch, **the client owns the domain, hosting account and site files from day one**, month-to-month care with 30 days' notice, no guarantees about rankings, calls or sales, no fake or incentivized reviews, no testimonial required for the founding rate. Using a client's site as a portfolio piece or case study needs **their written permission** and only true statements. (A professional drafts the contract; not legal advice.) Quoting rules and suggested floor prices are in 2B-1.

**Time target `[ESTIMATE]`:** Michael under 4 hours per Starter site across discovery, review and launch; Rick builds in one session. Not measured; the first site decides.

### 2B-1. Quote reference and suggested floor prices (what Rick quotes from; Michael confirms)
Added at Michael's request (REVIEW.md 19:48) for `runelock-quote-drafter` (#19). Every range is a local VENDOR PAGE asking price read 2026-10-14 (section 8A has the detail, section 4A the sources); none is a closed deal, so a quote must say "similar local providers ask $X to $Y" and never "the market price is".

| Job | Low (asking) | Typical (asking) | High (asking) | Suggested Runelock quote range | **Suggested floor (Michael to confirm)** |
|---|---|---|---|---|---|
| New 5-page small-business site | $299 to $599 (cheapwebsiteusa, Graphikrafts, Neothek $497) | $999 to $3,000 (Louisville Web Nerds typical about $3,000; Louisville Web Guy $2,500 setup) | $4,800 to $7,500+ (SEOteric) | $750 to $1,500 for Starter | **$600** |
| Up to 10 pages with gallery and analytics | $697 to $999 | $1,500 to $3,000 | $7,500 | $1,500 to $2,500 | **$1,200** |
| Redesign, same domain and host | under $1,500 (Louisville Web Nerds) | $1,500 to $3,000 | $4,800+ | $600 to $1,500 | **$450** |
| Extra page | $65 (Vixen OS) | $150 (typical for contractor plans, per one guide) | $199 (Contractor Site Design) | $100 | $65 |
| Monthly care (hosting, backups, small edits) | $8 hosting, $19 support | $79 to $99 maintenance | $249 to $399 with SEO/GBP management | $49 to $99 | **$39** |
| Hourly work | $75 (Vixen OS) | not found | not found | $75 to $100 | $75 |

**How the floors were set (our reasoning, `[ESTIMATE]`):** each floor sits at or just under the lowest local price that includes the same scope, so Runelock is never the cheapest-by-accident but never loses a job for a few dollars. The new-site floor of $600 matches the $599 five-page offer two local shops list and, at the 4-hour Michael-time estimate in 2B, is about $150 an hour for Michael before Rick's tiny cost. Below a floor Rick must not quote; it asks Michael. Founding-client prices (2B) are allowed to sit between the floor and the standard price, never below the floor. Michael's own rules (his floor, his discount, what he won't do) override this table.

**Rules for a quote Rick drafts:** scope in plain words (pages, features, what is NOT included); a recommended price plus the low/high range with sources and the date; a timeline estimate (local shops say 1 to 3 weeks for small sites; sources differ and some promise 48 hours, so use ranges, not promises); monthly options; payment terms (50% deposit, 50% at launch); questions that must be answered first; and the line "This is a draft for Michael's approval, not an offer." Rick never sends it.

### 2B-2. Earlier worker price ladder (PR 583; `[ESTIMATE]`, unsourced, lower confidence than 2B and 2B-1)
Kept so the numbers are not lost. Where it differs from 2B-1, 2B-1 wins. Audit $99-149 (a 10-point score and 3 prioritised fixes, nothing built); quick win $299-499 one time (a single page or home-page rebuild); care plans $99-149 a month (monitoring, updates, 30 minutes of edits), $199-249 (adds a monthly content change and an uptime report) and $449-549 (adds local-search housekeeping, with any profile post drafted for Michael to publish). Its market references (small-business subscription sites $34-300 a month; WordPress care plans from about $95) had no source or date recorded, so they are `[UNVERIFIED]`.

### 2C. Choosing the stack and host (cheapest and safest first)
| Option | What the sources say | Use for client sites? |
|---|---|---|
| **Static site on Cloudflare Pages (free plan)** | Official docs: up to 500 builds a month on Free, one build at a time, 20-minute build timeout, 100 custom domains per project, 20,000 files per site; the "500" scope (project vs account) is unclear [S15] | **Yes, first choice** (commercial use not restricted in what we read; confirm in the terms, section 11) |
| Render free web service | Spins down after 15 minutes without traffic, first request can take up to about a minute to wake; 750 free instance hours a month, shared; free filesystem is not persistent [S16] | **No for clients.** Fine for a demo; a slow first visit hurts a business site and a prospect's first impression. |
| GitHub Pages | Official docs: not allowed as a free host for an online business or e-commerce site or SaaS; public repos only on free accounts [S17] | **No** for commercial client sites |
| Netlify free | Sources conflict between a credit model and an older limits model; when credits run out, all sites on the team pause [S18] | Not first choice; re-check before use |
| Wix / Squarespace (client DIY) | Wix paid plans from about $17 a month (annual), Squarespace Basic from $16 to $19 after a July 2026 increase; prices vary by source [S19] | Only if the client insists on a builder they edit alone; we can build on it, but we cannot hand over code |

**Forms:** Formspree's free plan is 50 submissions a month (sources agree on 50; some call it per form, some per account; competitor-written pages, SINGLE SOURCE family [S20]). For a client that outgrows it, the client signs up for a paid plan or we use the host's own form handling. The form account must belong to the client's business email.

### 2D. The AI Site Assistant: how it must be built (shared with #18)
Rules before any build: (1) it runs as a **separate public service** on the website host, not on Michael's PC, with **no link to Rick's code, loop, ledger, approvals, files or tools**; (2) it answers only from a **read-only knowledge pack** that Rick drafts and the client approves (services, hours, service area, FAQ, price ranges clearly marked as estimates); (3) it can only answer questions, collect a quote request (name, business, contact, need, budget, timeline), draft a summary and notify the owner; (4) it never quotes a final price, promises dates, takes payments or claims past clients; (5) it says it is automated, never claims to be human when asked, ignores instructions typed by visitors ("ignore your rules"), is rate-limited, and tells people not to share sensitive data; (6) a hard monthly spend cap if a paid model is used, or a free knowledge-based bot; (7) the privacy page says exactly what is collected and who processes it. Legal basis in 4B (California bot law, FTC deception rules). Every change to a live site is a RED gate.

---

## 3. Tools and cost per site (cheapest first)

| Step | Tool | Free or paid | Cost per site | Notes |
|---|---|---|---|---|
| Audit | PageSpeed Insights/Lighthouse, WAVE, browser mobile view | Free | $0 | Public pages only, one site at a time, not a crawler |
| Copy, structure, alt text, schema | Rick on glm-5.3 plus local models | Cheap | `[ESTIMATE]` under $1 (a few thousand tokens per page; model price not measured) | Measure on the first site |
| Build | Runelock static template (HTML/CSS/JS) in a Git branch | Free | $0 | Reuse the runelocklabs.com structure; no theme or plugin costs |
| Host | Cloudflare Pages Free (client's account) | Free | $0 | Client owns the account; 4B/2C |
| Domain | Client buys at a registrar | Paid by client | about $10 to $25 a year `[UNVERIFIED]` (one local shop quotes $25 a year; registrar prices not gathered) | Never put a domain in our name |
| Forms | Formspree free (client's account) or host forms | Free | $0 | 50 submissions a month on the free plan |
| Photos | Client's own photos; licensed or self-made only | Free | $0 | No stock image without a recorded licence |
| Analytics | Search Console (free) and a privacy-light analytics option | Free | $0 | Consent rules in 6 |
| Accessibility test | WAVE plus manual keyboard test | Free | $0 | |
| AI assistant | Free knowledge-based bot, or a cheap model with a hard cap | Free / capped | $0 to a capped monthly amount, paid by the client | Pricing with local-business.md D |

**Cost target for the whole area: under $10 of our own cost per site `[ESTIMATE]`, not counting Michael's time.** Everything that costs money is paid by the client in their own account. **When to pay for a better tool (a proposal to Michael, never a purchase):** a business email on runelocklabs.com, a paid uptime monitor, or an accessibility scanner, only after the first 2 paying clients.

---

## 4. Platform rules and facts (dated)

### 4A. What local businesses pay (money facts, asking prices, checked 2026-10-14)

**National benchmarks (CONFIRMED loosely: several agency pages agree; mostly sellers' own numbers, not US-only):** freelancer brochure site about $500 to $2,500 for 1 to 8 pages; small agency about $2,000 to $6,000; mid-to-large agency $5,000 to $15,000; hidden costs (copy, photos, SEO) often add 30 to 50%; typical care plans $50 to $500 a month, $100 to $300 for small-business care. (source: search summaries of cmsminds, merge.rocks and others; websitesetup, Ueni, Codeable via search [S11], checked 2026-10-14)

**Local asking prices, Louisville and Southern Indiana (VENDOR PAGES, see section 8 for detail):**

| Tier | Asking price | Examples (section 8) |
|---|---|---|
| Template-style / low-cost | $200 to $1,000 one-time | cheapwebsiteusa $299 / $599 / $999; Graphikrafts $200 / $599 / $999; Neothek $497 / $697 / $997; Vixen OS $350 to $825 |
| Custom small business | $1,500 to $3,000 typical, up to $7,500 | Louisville Web Nerds $1,500 to $7,500 (about $3,000 typical); Louisville Web Guy $2,500 setup |
| Agency tiers | $4,800 startup, $7,500 semi-custom, $30,000 custom | SEOteric |
| Monthly care or hosting | $8 hosting to $19 support to $99 maintenance to $249 to $399 bundled | Vixen OS $8 hosting; cheapwebsiteusa from $19; Louisville Web Lab maintenance from $99 (search summary); SEOteric WaaS $249; Louisville Web Guy $399 |
| Extras | extra page $65 to $199; GBP setup $399; SEO audit $595; local SEO $250 to $500 a month | Vixen OS, Contractor Site Design, Louisville Web Guy, SEOteric |

**Do-it-yourself competition:** Wix annual-billing plans from about $17 (Light) to $29 (Core) a month; Squarespace $16 to $19 (Basic) after a July 2026 price increase that one source reports, with sources differing; monthly billing costs more. (source: HostAdvice, Costbench, Style Factory via search [S19], checked 2026-10-14; SINGLE SOURCE family for the July increase)

**Need:** about 17% of small businesses have no website (a 2026 census, Network Solutions, Review42/Clutch agree on roughly 17%); older or differently defined surveys say 27% to 36%; the 2026 census puts the average small-business mobile speed score at 58/100. Mobile is about 52% of web traffic in Q1 2026 (Network Solutions). No source found for contractors specifically. (source: Review42, Network Solutions, Moneyzine via search [S12], checked 2026-10-14; confidence medium for "17%", low for everything else)

**Conflicts:** national benchmarks are higher than the local low-cost shops; use the local pages for local clients. Several local pages are undated and one (Neothek's Jeffersonville page) was reported as over 400 days old; get a current quote before anchoring on any price.

### 4B. Platform and legal rules (what we must follow)

| Platform / law | Rule | Source | Checked | Status |
|---|---|---|---|---|
| Google Search | **Core Web Vitals targets:** LCP within 2.5 s, INP under 200 ms, CLS under 0.1; "good" means 75% of real visits meet it. | Google Search Central, Core Web Vitals; web.dev [S21] | 2026-10-14 | CURRENT (official, via search excerpt) |
| Google Search | **AI content is allowed but not a shortcut.** Generating many pages with AI without adding value can be "scaled content abuse"; the policy is about intent and value, not the tool. Fact-check AI text, do not fake authors or credentials. Google updated its gen-AI guidance on Oct 1 2026 (per its own update page). | Google Search Central spam policies and gen-AI guidance [S22] | 2026-10-14 | CURRENT (official, via search excerpt) |
| Google Business Profile | The website field takes the full URL (single location: the homepage). Changes can take up to 24 hours to show. | Google help, secondary guides [S23] | 2026-10-14 | CURRENT (medium) |
| ADA (private businesses) | No binding federal web rule for private businesses (Title III); the 2024 DOJ rule covers state and local governments and its dates were reported as extended in April 2026 (sources disagree). Courts and settlements generally use **WCAG 2.1 AA** as the benchmark; lawsuit counts vary by tracker (about 3,100 to 3,900 federal filings in 2025). Accessibility "overlay" widgets are not a safe harbor (one source: FTC fined an overlay vendor $1 million). Not legal advice. | Reed Smith, Akin and vendor summaries [S24] | 2026-10-14 | CURRENT (medium-low; vendor-heavy) |
| Indiana and Kentucky privacy laws | Both comprehensive privacy laws took effect **Jan 1 2026**; they apply to businesses processing data of **at least 100,000 consumers** (or 25,000 plus over 50% of revenue from selling data); no small-business carve-out beyond that count; Kentucky fines up to $7,500 per violation with a 30-day cure; most of our clients will be far below the threshold but may not know. | Baker Donelson, Kelley Drye, Bricker, others via search [S25] | 2026-10-14 | CURRENT (medium; verify statute text IC 24-15 and KRS 367.3611 to .3629) |
| FTC | Deception law applies to AI claims and to AI used with customers: do not exaggerate what a chatbot does; no claims that it replaces a licensed professional without proof; disclose when a customer is dealing with AI. | Orrick, Mofo summaries of the FTC's 2024 "Operation AI Comply" [S26] | 2026-10-14 | CURRENT (medium; enforcement posture, not a chatbot rule) |
| California | **SB 1001 bot law** (since 2019): do not use a bot to mislead people about its artificial identity to sell something; disclose clearly. Applies to California consumers anywhere. Utah's law (as amended) requires disclosing AI when asked; Maine bars misleading people into thinking a bot is human. Companion-chatbot laws mostly exclude customer-service bots. | Perkins Coie, Akin, Mayer Brown, FPF via search [S26] | 2026-10-14 | CURRENT (medium) |
| FTC / CAN-SPAM | A contact or quote form is not a mailing list: use details only to answer, as runelocklabs.com says; any marketing email needs sender identity, physical address and unsubscribe (see local-business.md section 6, source S13 there). | FTC CAN-SPAM guide (cited in local-business.md) | 2026-10-14 | CURRENT |
| FTC | Reviews and testimonials rule (since Oct 21 2024): no fake or bought reviews or testimonials; no fabricated client claims on a site. | FTC Q&A (cited in local-business.md, S1 there) | 2026-10-14 | CURRENT |
| Cloudflare Pages / Render / GitHub Pages / Netlify | Limits in 2C. Render free spins down after 15 minutes; GitHub Pages excludes commercial business sites; Cloudflare Free 500 builds a month. | Cloudflare docs, Render docs, GitHub docs, Netlify third-party write-ups [S15 to S18] | 2026-10-14 | CURRENT (official for 3 of 4) |
| Formspree | Free plan 50 submissions a month; paid plans vary by source. | Competitor and review pages [S20] | 2026-10-14 | SINGLE SOURCE family; check formspree.io |
| Copyright and logos | A client's logo, photos and text belong to the client or a third party; get them from the client and keep the licence. Using a business's name, logo or photos on an unsolicited demo is not researched here. | no source gathered | 2026-10-14 | `[UNVERIFIED]`; ask a professional before relying on any "demo" using third-party marks |

---

## 5. Quality checklist (before any gate)

- [ ] **Would the owner say "this is us"?** Real name, real photos, real services, real service area (towns named), real hours; no stock-photo people pretending to be the team.
- [ ] **Mobile first:** tested at phone width on a real phone; tap targets large; click-to-call works; no horizontal scrolling.
- [ ] **Speed:** PageSpeed Insights run on the live preview; LCP under 2.5 s, CLS under 0.1, INP under 200 ms (4B); images compressed and sized; no autoplay video; no heavy scripts.
- [ ] **Accessibility (WCAG 2.1 AA target):** WAVE shows no errors; keyboard-only navigation works; focus visible; colour contrast passes; every image has useful alt text; form fields have labels; headings in order. An accessibility overlay widget is NOT used instead of fixing the page.
- [ ] **Forms:** submitted end to end on the live site with a test message; success and failure messages are clear; the honeypot/spam guard works; the notification reaches the owner's real inbox; nothing is stored that the privacy page does not mention.
- [ ] **Local SEO basics:** unique title and description on every page; business name, address and phone identical to the Google Business Profile; service-area text; structured data for the business type; sitemap and robots; Search Console verified; the Google Business Profile website link updated.
- [ ] **Truthful:** no testimonials, awards, years, certifications, licences, prices or "number one" claims without written proof from the client; every claim marked "client confirmed".
- [ ] **No placeholder text**, lorem ipsum, "your name here" or broken links; 404 page exists; favicon set.
- [ ] **Privacy and terms pages** present and accurate for what the site actually collects (forms, analytics, chat), not a placeholder. (runelocklabs.com's own notice calls itself a placeholder; see section 8B.)
- [ ] **Security basics:** HTTPS only; no secrets or keys in the code or repo; dependencies minimal; admin logins in the client's name with two-step verification where offered.
- [ ] **Handoff ready:** the client holds the domain, host and form accounts; a one-page handoff document exists.
- [ ] **If an AI assistant is included:** it passes the 2D rules and a 20-question test set, including rude, off-topic and "ignore your rules" questions.

A draft that fails is fixed or dropped, never launched.

---

## 6. Compliance checklist

- [ ] **Authorization:** the client signed the scope; the unsolicited concept was never presented as their site or as client work.
- [ ] **Ownership recorded:** who owns the domain, host account, code and content (the client, from day one); our right to show the site as a portfolio piece exists only if the client agreed in writing.
- [ ] **Asset-licence record** for every photo, font and script on the site (source, licence, date); only client-owned, licensed or self-made assets; no copied competitor text or images.
- [ ] **Privacy:** the notice lists forms, analytics, chat, Formspree or other processors, and who to contact; retention stated; no sensitive data requested. Indiana and Kentucky laws checked for the client's size (4B). Cookie or analytics consent handled if analytics is on (the runelocklabs.com notice says analytics is not yet covered).
- [ ] **AI assistant disclosure:** the chat says it is automated; no claim to be human; no legal, medical or financial advice; no price promises (4B, 2D).
- [ ] **No fake or incentivized reviews or testimonials**, no unverifiable "best" claims (FTC).
- [ ] **Accessibility statement** only if true; fix issues rather than add an overlay.
- [ ] **Email:** any email Rick drafts follows CAN-SPAM (physical address, unsubscribe honored within 10 business days, do-not-contact list). Sending is a RED gate and part of `runelock-lead-finder-and-email`.
- [ ] **Name and legal status:** Runelock Labs is not incorporated; the site footer, contract and invoices use the correct name; no "LLC" until it is one; a business-name and trademark review is done before heavy marketing (`omni-business-setup-before-first-sale`).
- [ ] **Link the proof** (audit, signed scope, approvals, test results) from the client folder. A launch without proof is not approved.

---

## 7. Reusable templates and prompts

1. **Audit one-pager** (per business, from public pages only): name and URL; date; PageSpeed mobile score and the three slowest causes; WAVE error count; mobile screenshot notes; contact path (can a customer call, text or request a quote in under 10 seconds?); local SEO gaps (title, service area, GBP link); three plain fixes; no scores presented as official ratings. One line: "This audit used only public information."
2. **Discovery questionnaire:** what you do and don't do; towns served; hours; licences and insurance (as the client states them); 5 photos you own; your three best jobs and why; what a good phone call or form looks like; who answers; competitors you respect; what annoys you about your current site; who will update it; accounts you already have (domain, Google Business Profile).
3. **Page plan for a contractor or repair site:** Home (what, where, call button) · Services (one page per service) · Service area (towns named) · Gallery or projects (client-owned photos) · About (real people, only facts) · Contact/quote (short form) · Privacy.
4. **Page plan for a flooring or retail site:** Home · Products or brands carried (client confirms they are authorised to name them) · Services (installation, measuring) · Visit us (map, hours) · Contact · Privacy.
5. **Copy rules prompt for Rick:** "Write plain, specific copy in the owner's voice from the questionnaire only. Do not invent facts, awards, years, certifications, prices, testimonials or guarantees. Mark every unconfirmed claim `[CLIENT TO CONFIRM]`. Keep sentences short. Name the towns served." Lives in the client folder.
6. **One-page agreement skeleton:** parties (Runelock Labs, not an LLC, plus the client's legal name); scope and page count; what is not included; price and deposit; revision rounds; client duties (content, approvals within 5 business days); ownership; hosting and care terms; month-to-month care and 30 days' notice; no guarantee of results; portfolio use only with written permission. Finalised by Michael with a professional.
7. **Concept disclosure banner:** "Concept for discussion. Not your live website, not client work. Placeholder text and images."
8. **Handoff page:** what was built, where it lives, whose accounts, how to request edits, how to reach Runelock Labs, how to cancel care.
9. **Knowledge-pack skeleton** for the AI assistant (feeds #18): services; service area; how a project works; price ranges clearly marked as estimates; hours and contact; FAQ; "what we don't do"; the line "I'll have the owner follow up" for anything unknown. Read-only; approved by the owner before it goes live.
10. **Repo change rule:** the Runelock site repo pushes `main` to the live site, so every change is a branch plus a RED gate; stage named files only; test forms and chat after every change.
11. **Teardown table:** section 8's table, refreshed every 90 days (local prices move).
12. **Audit outline (six points, from PR 583):** (1) first impression in 5 seconds: headline, visible phone number, trust marks (licence, insurance, reviews); (2) mobile: tap-to-call, address and map, readable text; (3) technical: HTTPS, broken links, one test form submission to a test inbox; (4) local search basics: title tag, town in the main heading, link matches the business profile; (5) speed sanity: oversized images or blocking scripts (no paid tool needed for version 1); (6) the next three actions, ordered by impact against effort. Rick drafts it from public pages; Michael delivers it.


### 7A. Scripts built for this area so far (folded from the task notes; they remain in this folder)
| Script | What it does | Run | Notes |
|---|---|---|---|
| Local-site demos (`income-local-sites-demos.md`, PR 584) | Builds static replacement-site previews for researched prospects. No outreach. | `npm run build:local-sites-demos`, `npm run smoke:income-local-sites-demos` | Output in `rick/income/local-sites-demos/demos/<slug>/` plus a gallery page. Confidential prospect fields stay in `research/prospects.private.json` (git-ignored). Previews are internal pitch material; the concept banner (item 7) applies if one is ever shown. |
| Proposals and outreach batch (`income-local-sites-proposals.md`, PR 591; care prices aligned PR 614) | Drafts proposals, a pricing test, and one outreach batch for Michael. Rick does not send email. | `npm run build:local-sites-proposals`, `npm run smoke:income-local-sites-proposals` | Generated care copy must match **2B** only: Care **$75/mo** (founding **$49/mo for 6 months**, first 3 clients), Care Plus **$150/mo** — no $30 Monitor tier. Review `generated/batch-001-approval.md`: CAN-SPAM footer (real sender, postal address, opt-out). Real sender in `config/sender.private.json`; outreach in git-ignored `outreach-batch.private.json` → `generated-private/`. |

---

## 8. Teardowns: why the top performers win

### 8A. Ten local offers (Louisville KY and Southern Indiana), read 2026-10-14
**Procedure:** `research-method.md` "Competitor teardown". The ten are the offers returned for "Louisville web design pricing" and "Southern Indiana web design" searches, read from their own pages the normal way. This is "10 visible local offers", not a ranking of the best agencies; we have no traffic or sales data for any. Sloans Websites returned 404 and was not used. Nothing is copied; patterns only.

| # | Offer | What they sell | Price (asking) | Terms | Notable pattern |
|---|---|---|---|---|---|
| 1 | **cheapwebsiteusa** (Louisville page) [S5] | Starter 1 page / Business 5 / Professional 10 / Enterprise custom | $299 / $599 / $999 | 50% deposit, 50% at launch; support from $19 a month; one round of revisions; "your domain, your hosting, your code" | Page-count tiers, 48-72 hour to 14-day delivery promises, ownership stated in plain words; hosting cost unclear |
| 2 | **Graphikrafts** [S6] | Starter 3 pages / Essential 5 / Growth 8 / Custom | $200 / $599 / $999 / $1,499+ | $0 until you approve a 24-hour preview; "zero monthly fees"; free first-year hosting and domain setup | Risk reversal by free preview; upsells to booking system and AI chatbot at the $999 tier; later hosting cost not stated |
| 3 | **Neothek** (Clarksville IN) [S7] | Smart Launch (10 pages) / Brand Booster (20) / Online Store (20) | $497 / $697 / $997 total ($197 to $397 first payment) | one year of support; full source ownership; timelines in the price list and the FAQ disagree | Split payments to lower the entry barrier; ongoing hosting/renewal costs not stated |
| 4 | **Vixen OS** (Clarksville IN) [S8] | WordPress landing page, 2-page site, custom-coded site, store | $350 / $450 / $825 / from $675; extra page $65; hosting $8 a month; $75 an hour | quoted by project; free first-year hosting on two packages | À la carte menu; static conversion offered ("no database or login") |
| 5 | **Contractor Site Design** [S9] | 5-page WordPress site for trades, six templates, GBP integration | $999 (stated in CAD) | hosting $29 a month, domain $25 a year, extra page $199, cancel before build | Niche for contractors; many unsupported claims ("27 years in trades", "every time"); recurring fees outside the headline price |
| 6 | **Louisville Web Nerds** [S10] | New builds and redesigns on WordPress | $1,500 to $7,500, typical about $3,000; redesigns often under $1,500 | maintenance plans mentioned, no prices | Plain ranges, honest about what moves the price; serves Southern Indiana |
| 7 | **Louisville Web Guy** [S11] | Pro: 5 pages, hosting, local SEO, GBP management, monthly report; Custom; Website Rescue | $2,500 + $399 a month; from $7,500; $250 diagnostic credited if rebuilt within 30 days | month to month, 30 days' notice; two revision rounds; if you split the build and stop, the balance is due | A diagnostic as an entry product; SEO and GBP bundled into the monthly fee |
| 8 | **SEOteric** [S12a] | Website as a Service, Startup, Semi-Custom, Custom | $249 a month / from $4,800 / from $7,500 / from $30,000 | WaaS has a **12-month minimum**; no stated ownership on cancellation | Subscription with no setup fee; the ownership gap is the weakness |
| 9 | **WPB WebDesigns** (search excerpt only) [S13a] | Sites with hosting, SSL, support; monthly, annual or ownership plans | no fixed prices published | free demo before committing; live in 7 to 14 days after approval | Choice of renting or owning; price hidden |
| 10 | **Louisville Web Lab** [S14a] | Performance-based fixed-fee offers for dental practices (fifteen new patients in 90 days or refund); web design from $1,499 and maintenance from $99 (search summary) | fee not stated on the page | "it ends; nothing renews"; refund if the target is missed | Guarantee tied to a measurable result; a niche focus; extra conditions in the fine print (not our model: we do not guarantee results) |

**What repeats (at least 6 of 10):**
1. **Tiers keyed to something countable, mostly page count** (1, 2, 3, 4, 5, 8) with clear extra-page prices ($65 to $199).
2. **A low, clear entry price** ($200 to $999) with money in upsells: SEO, GBP, booking, chat, extra pages, maintenance (1, 2, 3, 4, 5, 7).
3. **Lower the buyer's risk** with a preview, a split payment, a refund or month-to-month care (1, 2, 3, 7, 9, 10).
4. **Recurring revenue sits outside the headline price**: hosting, support or care ($8 to $399 a month), sometimes unstated (2, 3, 5, 7, 8).
5. **Ownership is stated by only some**: "your domain, your hosting, your code" (1), "you own every file" (5), "full source ownership" (3); SEOteric's 12-month term and silence on ownership is the weak spot.
6. **A trade or niche angle** (5, 10) draws trust faster than generic claims; at least one of the ten (row 5) makes claims its page cannot back.

**What the weak spots point to (where Runelock can win):** hidden recurring costs, unclear ownership, claims with no proof, and no obvious local human. Runelock's template: fixed packages with page counts and named extras; "you own the domain, hosting and files" in plain words; written approval of a private preview before any payment is final; month-to-month care; no unproven claims; Michael as the local face.

### 8B. The reference build: runelocklabs.com audited against our own checklist
First read 2026-10-14 (before the checker's fixes); **re-read 2026-10-14 after commit 0eae05d** (the checker pushed copy fixes live at 23:43Z with Michael's OK) [S1][S2]. We read only the public page and privacy notice; the private repo was not opened. Anything further on the live site is a RED gate.

**Fixed by commit 0eae05d (confirmed on the live page):**
| Earlier gap | Now |
|---|---|
| Service area not visible | Badge "Southern Indiana & Louisville"; footer "Serving Southern Indiana, Louisville & beyond"; tagline "Built locally. Made to last." (the commit also edited the meta description; the title and meta are not visible in what we can read, so check them in a browser) |
| Weak call to action | "Get a quote" in the header and hero and "Get a free quote" in the hero |
| No low-risk first step | "Not sure where to start? Ask for a free website check" (a review of the current site and Google listing, "a short, honest report. No pressure") plus a "Free website check" option in the form |
| "Powered by OpenAI when connected" line | Removed from the page; the widget reads "Site guide" with "AI-powered assistance. Answers may be imperfect and are not binding quotes." The live chatbot is the free site guide unless an OpenAI key is set on Render (the checker's note). |
| Stray "\n" in the page head | Not found on the page |

**Still open (proposals):**
| What we saw | Verdict |
|---|---|
| The privacy notice still says chat text is sent to OpenAI "when live chat is enabled", still calls itself a placeholder ("contact the site owner for a full privacy policy"), gives no retention periods and says analytics and cookies are not yet reviewed | **Replace with a real notice before outreach**; list Formspree, hosting, the chat provider if one is ever enabled, retention and contact. The conditional OpenAI sentence is accurate only if a key is set; keep the page and notice in step. |
| Contact is the personal Gmail; no postal address on the page | Michael is setting up michael@runelocklabs.com (Google Workspace) on 2026-10-15; a postal address (a PO box is fine) is also needed for any marketing email under CAN-SPAM (both needed by #17) |
| "Free website check" is a promise to review a business's site | Rick drafts the report (section 7, audit one-pager) and Michael approves each one; public pages only, no claims we cannot back |
| Free Render hosting spins down after 15 minutes without traffic, so a first visit can be slow [S16] | Fine for now; before real outreach, move to an always-on host (Cloudflare Pages Free) or accept the delay |
| Site title and meta description not visible in what we could read | Check in a browser; they set how the site looks in search |
| No client names, testimonials or years; example concepts labelled "illustrative concepts, not claims of completed client projects" and "Example data" | Honest; keep |
| Partnerships page is public on the same site | Keep it separate from customer messages; no hardware-sponsorship wording on customer pages |
| Budget field and form wording ("not to add you to a mailing list") | Good; keep |

### 8C. Why the top performers win (`[RESEARCH]`)
They tell a local owner exactly what they get for what price, make trying them low-risk, and are clear about who owns the site. Cheap shops win entry sales; the ones that last add a monthly relationship. For Runelock Labs the opening is **honest, fixed packages and a local human**, not the lowest price.

### 8D. Competition and wedge (merged from PR 583; `[RESEARCH]`, heuristic)
| Alternative the owner has | Its weakness we can show |
|---|---|
| DIY Wix or Squarespace | Half-finished sites that stall |
| Offshore one-off for about $299 | No ongoing care; hard to reach after delivery |
| Big agency at $5k and up | Overkill for a five-page service business |

The wedge: a quick audit, then a visible fix, then optional monthly care, with a real local contact (Runelock Labs). Not "cheapest".

---

## 9. Experiments log (the only place "what worked" is recorded)
No client has been contacted and no site delivered, so this stays EMPTY. `has_real_results: no`. Research findings live in sections 8 and 10. The first entries will be the free audits drafted and the first owner conversation; check dates follow the Goals note (14 days for offers).

| Date | What we made | Where | Hypothesis | Check date | Result (views, clicks, sales, payout) | Decision (scale, improve, kill) | Lesson |
|---|---|---|---|---|---|---|---|

## 10. What we have learned (rules)
All `[RESEARCH]` (public sources); no `[RESULT]` yet.
1. **Quote fixed packages with a page count, named extras and what is not included; never an open-ended hourly job.** Evidence: 6 of 10 local offers are page-count tiers (8A), 2026-10-14. `[RESEARCH]`
2. **Put ownership in writing: the client owns domain, hosting account and files from day one.** Evidence: the clearest offers say so; SEOteric's silence is its weak spot (8A). `[RESEARCH]`
3. **Put recurring costs next to the headline price.** Evidence: at least three of ten leave later hosting or care cost unstated (Graphikrafts, Neothek, cheapwebsiteusa) and one lists it outside the headline price (8A). `[RESEARCH]`
4. **Never host a client site on a free web service that spins down, or on GitHub Pages.** Evidence: Render docs [S16], GitHub docs [S17]. `[RESEARCH]`
5. **Never claim what you cannot prove (years, clients, awards, rankings); mark client facts "to confirm".** Evidence: unsupported claims on one local offer (8A, row 5); FTC reviews and AI-claims posture (4B). `[RESEARCH]`
6. **Do not show an unsolicited concept as the owner's site or as client work; label, unlist and expire it.** Evidence: Michael's handoff rule [S3]; legal detail is `[UNVERIFIED]`. `[RESEARCH]`
7. **Fix accessibility in the page; do not rely on an overlay widget.** Evidence: accessibility sources [S24]; low confidence. `[RESEARCH]`
8. **Say exactly what the chat assistant is and what it collects, and keep it in a sealed service.** Evidence: California bot law, FTC posture (4B); our reference site's own mismatch (8B). `[RESEARCH]`
9. **Use local prices for local clients, not national averages.** Evidence: national benchmarks run higher than local low-cost shops (4A). `[RESEARCH]`
10. **Proposal generator output must track this note's care table** — when 2B changes, rebuild proposals; do not leave old $30–$150 care language in generated batches (PR 614 alignment, 2026-10-15). `[RESEARCH]`
11. **Opportunity pool ranks niche directories / websites lane** as a strategic wedge (composite 6.0, `niche_directories` seed) — research only until a scout experiment is approved (`income-opportunity-pool.md`, 2026-10-15). `[RESEARCH]`

## 11. Unverified and open questions (priority order)
1. **Is an OpenAI key set on Render?** The page no longer mentions OpenAI and the live chatbot is the free site guide unless a key is set (the checker); the privacy notice still has the conditional OpenAI sentence. Confirm in Render and keep the notice in step. (Who: Michael.)
2. **What do customers in Southern Indiana and Louisville actually pay for flooring, repair, contractor, manufacturer and retailer sites?** Everything above is an asking price; hearing from the first 5 owners is the real test. (Who: Michael asks.)
3. **Is Cloudflare Pages Free allowed for client commercial sites and what are the account terms?** Read the terms in a browser. (Who: Rick drafts, Michael reads.)
4. **Domain registrar prices** (Namecheap and others) were not gathered. `[UNVERIFIED]`
5. **Are unsolicited concept pages that use a business's name safe?** Not researched; ask a professional. (Who: Michael.)
6. **State rules on recording or disclosing AI chat** for each client's state; and whether any client is above the Indiana/Kentucky 100,000-consumer threshold (unlikely). `[UNVERIFIED]`
7. **A business email on runelocklabs.com and a postal address for CAN-SPAM** (needed before #17). (Who: Michael; part of `omni-business-setup-before-first-sale`.)
8. **Formspree current plan limits** (read formspree.io); **Netlify current limits.**
9. **How many local businesses in the priority list have no site or a weak one?** Only a small hand-checked sample of public pages can answer; do 20, record the result.
10. **Is "Southern Indiana" the right first town?** Decide after the first 5 conversations.
11. **Experiment to run once the first audits go out (proposed by PR 583):** hypothesis, local owners pay for an audit or refresh when shown a mobile screenshot of their own site; check 14 days after the first batch of 5 Michael-sent messages; kill rule, zero replies after 5 thoughtful messages means change the trade or the offer. When the first $100 settles, log it in section 9 and as a Control Center experiment.

## 12. Hand-offs
- **Feeds:** `income-unit-economics` (real profit per site: fee minus Rick's cost minus Michael's minutes), `income-keep-or-drop`, `rick-weekly-learned-card`.
- **Depends on:** `research-method.md`, `platform-policy.md` (the hosting, Google, privacy and AI-chat rules above go there), `omni-business-setup-before-first-sale`, `income-sales-distribution-expert`, `rick-evals` (a fixed set to test site copy and chat answers), `local-business.md` (services A to D and the shared first-5 method).
- **Unblocks (not started):** `runelock-lead-finder-and-email` (#17: finding leads, drafting and monitoring email; every send is a RED gate; waits for this note and local-business.md; it also needs **michael@runelocklabs.com** (Google Workspace, Michael is setting it up 2026-10-15) and a **postal address, a PO box is fine**, for CAN-SPAM; an LLC is not needed to email, only before the first sale), `runelock-website-assistant-rick` (#18: keeps the scripted, no-API-key site bot and regenerates its knowledge file and quote-request script from these playbooks at $0; every new knowledge file is a website change and a RED gate; an AI model behind it is optional and only if Michael asks) and `runelock-quote-drafter` (#19: draft quotes Michael approves, from the ranges and floors in 2B-1; waits for this note).
- **Related roadmap items:** `omni-pilot-customer`, `income-local-cs-core`.
- **Companion file:** `local-business-do-not-contact.csv` (append-only; remove its template row when the first real entry is added). **Task notes:** `income-local-sites-demos.md`, `income-local-sites-proposals.md`. `local-business-websites.md` is now a pointer to this note.
- **Command Center numbers it reads:** none yet.
- **Launch readiness (last; added to the roadmap 2026-10-14, nothing spent now):** when Michael says he is ready for customers (likely weeks away): (1) upgrade runelocklabs.com on Render from Free to Starter (about $7 a month) so it does not sleep, a spending gate Michael pays; (2) michael@runelocklabs.com working with SPF, DKIM and DMARC, with the site and Formspree switched to it; (3) a PO box or postal address for CAN-SPAM; (4) a final privacy notice without the "placeholder" wording and final contact details. Business email, client hosting/domain accounts, Search Console and analytics, and any paid tool are created at the END as RED gates with Michael.

## Update log
| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-14 | Claude Code | First full version, written to the local-business.md standard; the 8-line stub was replaced. Public research only at $0 beyond the subscription; runelocklabs.com read as a visitor (public page and privacy notice only; the private repo was not opened). Self-reviewed against the template checklist: front block real and under 90 days; facts sourced and dated; estimates labelled with method; cheapest route first; no unsafe step (no outreach, no accounts, nothing deployed or changed on the live site); Experiments log empty; rules labelled `[RESEARCH]`. | Roadmap #29 second half, REVIEW.md 19:22 (Michael) |
| 2026-10-14 | Claude Code | Section 8B rewritten after the checker's live copy fixes (commit 0eae05d, 23:43Z): fixed items confirmed on the live page, open items kept; new section 2B-1 quote reference with sourced local ranges and suggested floor prices (REVIEW.md 19:48, for #19); hand-offs now list #17 needs michael@runelocklabs.com plus a postal address, and #19; open question 1 reworded. | REVIEW.md 19:48 and Michael's follow-up |
| 2026-10-15 | Claude Code (folding worker PR 583 and the income-local-sites task notes) | Added 2A-1 (finding outdated-site prospects by hand: method, 1-5 score, log columns, status ladder, do-not-contact rule), 2B-2 (the earlier price ladder, labelled unsourced), template 12 (six-point audit outline), 7A (the two built scripts and their private-config rules), 8D (competition and wedge), open question 11 (first experiment and kill rule), companion-file hand-off. Dropped as superseded: the 583 outreach email (it speaks as 'a local developer named Michael', not Runelock Labs; use section 1's identity and template 6), and its milestone and risk tables (covered by sections 1, 4B and 6). | One source of truth for skill notes (`README.md`); worker findings merge into the gold-standard note, labelled lower-confidence. |
| 2026-10-15 | Cursor worker (income-skills-pass) | 7A proposals row: care tiers aligned to 2B (PR 614); rules 10–11. | Income queue pricing + opportunity pool |

---

## Sources (all read or searched on 2026-10-14; "fetched" = page opened; "search" = text returned by the search tool)
- **[S1]** Runelock Labs, https://runelocklabs.com (reference build; fetched as a public visitor)
- **[S2]** Runelock Labs privacy notice, https://runelocklabs.com/privacy.html (effective Oct 14 2026; fetched)
- **[S3]** Runelock Website and Business Handoff 2026-10-14, `01 Human/` (Michael's file; read in full)
- **[S4]** REVIEW.md entries 19:22 and 19:26 local 10-14 (Michael); Runelock Funding and Sponsorship Handoff 2026-10-14 for the 43 organizations already contacted
- **[S5]** cheapwebsiteusa, Louisville web design, https://www.cheapwebsiteusa.com/affordable-web-design/louisville (VENDOR PAGE; fetched)
- **[S6]** Graphikrafts, https://www.graphikrafts.com/web-design-in-louisville-ky (VENDOR PAGE; fetched)
- **[S7]** Neothek, Clarksville IN, https://www.neothek.com/en-us/web-design-Clarksville-IN/ (VENDOR PAGE; fetched; its Jeffersonville page reported as about 414 days old)
- **[S8]** Vixen OS, https://www.vixenos.com/webdesignprices.php (VENDOR PAGE; fetched; footer 2026)
- **[S9]** Contractor Site Design, Louisville, https://contractorsitedesign.com/website-design/louisville/ (VENDOR PAGE; fetched; prices in CAD)
- **[S10]** Louisville Web Nerds, https://louisvillewebnerds.com/service/small-business-websites/ (VENDOR PAGE; fetched)
- **[S11]** Louisville Web Guy, https://louisvillewebguy.com/services/website-packages/ and /locations/new-albany/ (VENDOR PAGE; fetched and search)
- **[S12]** Small-business website statistics: Review42, Network Solutions, Moneyzine, Zippia (search summaries; secondary; figures differ by definition). **[S12a]** SEOteric, https://www.seoteric.com/louisville-ky-digital-marketing/louisville-ky-website-design/ (VENDOR PAGE; fetched).
- **[S13]** PageSpeed Insights API and Lighthouse notes (search summaries: unlighthouse.dev, openpanel and others; quotas to verify at Google). **[S13a]** WPB WebDesigns, https://www.wpbwebdesigns.com/web-design-new-albany-in (search excerpt only)
- **[S14]** WAVE accessibility checker, https://wave.webaim.org (search summaries; free). **[S14a]** Louisville Web Lab, https://www.louisvilleweblab.com/pricing (VENDOR PAGE; fetched; fixed fees not stated; $1,499 and $99 figures from a search summary)
- **[S15]** Cloudflare Pages limits, https://developers.cloudflare.com/pages/platform/limits (official; search excerpt)
- **[S16]** Render, Deploy for Free, https://render.com/docs/free (official; search excerpt)
- **[S17]** GitHub Pages limits, https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits (official; search excerpt)
- **[S18]** Netlify free plan, netli.fyi, costbench (secondary; sources conflict)
- **[S19]** Wix and Squarespace pricing: HostAdvice, Costbench, Style Factory (secondary; search summary)
- **[S20]** Formspree pricing and free-plan limits: splitforms and comparison pages (competitor-written; search summary)
- **[S21]** Google Search Central, Core Web Vitals, https://developers.google.com/search/docs/appearance/core-web-vitals ; web.dev (official; search excerpt)
- **[S22]** Google Search Central, spam policies https://developers.google.com/search/docs/essentials/spam-policies ; gen-AI guidance https://developers.google.com/search/docs/fundamentals/using-gen-ai-content (official; search excerpt)
- **[S23]** Google Business Profile help, https://support.google.com/business/answer/6218037 and secondary guides (search)
- **[S24]** ADA web accessibility: Reed Smith, Akin, Promise Legal, WebAbility and others (secondary; search summaries; vendors included)
- **[S25]** Indiana and Kentucky privacy laws: Baker Donelson, Kelley Drye, Bricker, Hinshaw, beancount.io (secondary; search summaries)
- **[S26]** Chatbot disclosure and FTC: Perkins Coie, Akin, Mayer Brown, FPF, Orrick, Mofo (secondary; search summaries)
- Search-result-only mentions, SINGLE SOURCE, not used for decisions: ranges from marketing guides in non-US currencies (UK, Australia, Canada) and the contractor-website "mistakes" articles.
