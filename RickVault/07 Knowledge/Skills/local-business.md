---
title: Local business services (AI setup, Google Business Profile and reviews, social media)
type: knowledge
status: APPROVED as the gold-standard example (self-reviewed against the checklist; Michael to read)
written_by: Claude Code (the example the managers copy)
roadmap_item: skills-local-business-playbook (#29)
---

# Local business services: AI setup, Google Business Profile and reviews, social media

```yaml
area: local-business
manager: agent_automation
owner_model: glm-5.3            # managers keep this note up to date; this first version was written by Claude Code
status: IN USE                  # research only; no clients, no accounts, nothing sent
last_verified: 2026-10-14
next_review_due: 2026-12-13     # 60 days: prices and platform rules move fast
confidence: medium              # public research only; every price below is an asking price, none is a closed deal
has_real_results: no
covers: Income Idea Bank #9 (social media), #10 (Google Business Profile and reviews), #14 (AI setup)
brand: Runelock Labs (runelocklabs.com), NOT incorporated, never call it an LLC
service_area: Southern Indiana, Louisville KY, and remote
not_covered_here: small-business websites (the other half of roadmap #29) are in websites.md
```

Source keys like **[S3]** point to the Sources list at the bottom. Every fact carries `(checked 2026-10-14)` through that list. Confidence labels: **CONFIRMED** = two or more independent sources; **SINGLE SOURCE** = one source, do not decide money on it; **VENDOR GUIDE** = written by someone who sells the thing, an asking price not a market price; **[ESTIMATE]** = our own number with the method shown; **[UNVERIFIED]** = no good source yet.

**Who sells this (updated 2026-10-14 from Michael's Runelock handoffs).** Everything here is sold under **Runelock Labs** (https://runelocklabs.com, contact the Gmail address shown on the site until a business address on the domain exists). Runelock Labs is the company; **Rick is the AI product behind it** and is still under development: never present Rick as a finished commercial platform, and never confuse the two. Runelock Labs is **not incorporated**: say "Runelock Labs", never "Runelock Labs LLC" or "Inc.", and do not imply a registered entity, insurance or a trademark (domain ownership is not registration or clearance). **Service area:** Southern Indiana (including Scottsburg and nearby towns), Louisville KY, and remote clients where the work can be done remotely. **Priority customers:** contractors, flooring retailers, repair businesses, other service providers, manufacturers and local retailers. **Barber shops and salons are not a priority.** The main Runelock offer is websites (builds, redesigns, maintenance, AI assistant install); the services in this note are the local-marketing and AI-setup add-ons that share the same customers. See [websites.md](websites.md). (source: Runelock Website and Business Handoff 2026-10-14 sections 1, 2, 11 and REVIEW.md 19:22, checked 2026-10-14)

---

## 1. What this is and how it makes money

**Three services, one customer.** Small local businesses in the priority list above (a roofing or HVAC contractor, a flooring store, an auto or appliance repair shop, a machine shop or small manufacturer, a local retailer) already pay people for these three things. One conversation with one owner can sell all three, so they are sold as a set:

| Service | What the customer gets | Who does what |
|---|---|---|
| **A. Google Business Profile (GBP) care** | Profile kept accurate and active: weekly posts, photos, Q&A watch, monthly report | Rick drafts; Michael (with client consent) posts or the client approves |
| **B. Review replies and requests** | Every review answered fast; a fair way to ask ALL customers for reviews | Rick drafts replies; the owner or Michael approves and posts |
| **C. Social media management** | A month of posts (captions plus image briefs) for 1 to 2 platforms | Rick drafts; the client approves every post before it goes live |
| **D. AI setup** (website chat and missed-call answering) | An AI assistant that answers common questions and catches leads after hours | Rick configures and drafts the scripts; the client owns the account |

**The money model.** Monthly recurring fees plus, for D, a setup fee. Our costs are small: Rick's drafting on the cheap model, a few free or low-cost tools, and Michael's time. Michael is the trusted human face: he talks to clients, approves everything sent in their name, and posts. Rick never contacts a business, never posts, never creates an account.

**Milestone served:** first $100, then $500 a month, then predictable recurring income (Goals note). Services like this earn from the first client, and every client teaches Rick what customers want.

**Why these three first (Michael's order):** local-business offers rank first in the Goals note; they share customers; customers already buy them (see section 4A).

## 2. The playbook (step by step)

Each step ends with "done = ..." and is a draft until Michael approves it.

1. **Pick the niche list (research, free).** Choose 3 of Michael's priority business types where one missed call or one bad review costs real money: contractors (HVAC, plumbing, electrical, roofing), flooring retailers, repair businesses; manufacturers and local retailers come next. Source: the niche price table in [S11] shows HVAC and plumbing already paying for AI chat and intake ($500 to $3,000 a month in one vendor guide, VENDOR GUIDE); for flooring, repair, manufacturers and retailers no price evidence has been gathered yet `[UNVERIFIED]`. Done = a one-page niche shortlist for Southern Indiana and Louisville with 2 sources each.
2. **Build the free audit (the hook).** For a named local business, Rick reads only PUBLIC pages the normal way (its Google listing, website, public social pages) and drafts a one-page audit: profile completeness, how fast and how often reviews are answered, how often it posts, whether the website answers the top 5 customer questions. No login, no scraping at scale, no private data. Done = an audit Michael can read in 2 minutes.
3. **Prepare the first-5 list** (section 2A below). Done = 5 named, real businesses Michael knows or can visit, with a reason each is a good fit. No list is bought or scraped.
4. **Draft the offer** (section 2B): packages, price, one page of plain terms. Done = Michael edits and approves it.
5. **Michael makes contact.** In person, by a personal introduction, or by a manual, honest email he writes and sends himself (CAN-SPAM rules, section 6). Rick sends nothing. Done = a conversation, logged.
6. **Pilot with a founding client.** 30 days, month to month, no long contract. Before anything goes live the client approves it in writing (email is fine). Done = signed agreement and access set up the right way (see "access" below).
7. **Run the weekly workflow** (section 2C) and the monthly report. Done = month 1 report delivered.
8. **Check and decide** at day 30: what the client got, what it cost in Rick's tokens and Michael's minutes, whether they stay. Record it in the Experiments log (section 9) and the verdict (keep, fix, drop, per `income-keep-or-drop`).
9. **Ask for a referral** (not for a review in exchange for anything): "Is there another owner you think would want this?"

**Access, done correctly.** For GBP the owner invites Michael's Google account as a **Manager** via Business Profile settings, People and access, Add, Manager; each person needs their own Google account and nobody shares a password [S9]. Managers can do almost everything an owner can but cannot add or remove users or delete the profile [S9]. Agencies must have the business owner's consent for what they submit [S8]. Rick never holds a client password.

### 2A. How to find and pitch the first 5 customers (permission-based, no spam)

**Rules first.** No automated calls or texts, ever. No bought or scraped lists. No fake urgency, no guarantees about rankings or sales. Keep a do-not-contact list; anyone who says "no" or "stop" is on it permanently. Emails follow CAN-SPAM [S13]. (Goals note: Rick researches and drafts; Michael approves every outreach batch and is the human contact.)

**Order of approach (warmest first):**
1. **Businesses Michael already buys from or knows** (his mechanic, a flooring or hardware store, a contractor he has hired, a family friend's shop). Warm, honest, and they will tell him the truth. Target: 2 of the 5.
2. **In person.** Michael walks in during a quiet hour with the one-page audit, introduces himself, leaves it, offers to explain in 10 minutes. Target: 2 of the 5.
3. **Referrals.** Each of the first clients is asked for one introduction. Target: 1 of the 5.
4. **Local business groups** (a chamber of commerce meeting, a trade or business association in Southern Indiana or Louisville): in person, as himself, introducing Runelock Labs. [UNVERIFIED: which groups exist near Michael; he knows.]
5. **A short personal email, only to a person he has already met or been introduced to.** A cold email to a stranger is allowed by law if it follows CAN-SPAM [S13], but the first 5 should not need it.

**What the pitch says (plain, no hype):** "I looked at your Google listing. You have N reviews with no reply, you have not posted since March, and when your phone is not answered the caller gets nothing. I would like to fix those three things for 30 days, month to month, and show you the numbers. You approve everything before it goes out."

**Rules specific to Runelock Labs:** introduce yourself as Runelock Labs (not as Rick, not as an LLC); never present an unsolicited demo or audit as client work or as "your site"; check every document, email signature and PDF for the old names (Ridgecraft Labs, "Runework Labs", runeworklabs.com) before it leaves; the 43 hardware and sponsorship organizations already contacted are on the do-not-contact list and are never re-pitched. Finding leads and sending email by Rick is a separate roadmap item (`runelock-lead-finder-and-email`) that waits for this note, `websites.md` and a business email address; until then Michael makes every contact himself.

**Who to target first (fit score, Rick drafts, Michael decides):** unanswered reviews, an incomplete or stale profile, an inactive social page, a high-value job (one lead is worth $200 or more), and an owner who is easy to reach. Skip chains and franchises (corporate controls their pages) and anyone with a reputation problem we would be asked to hide.

**Pricing for the first 5.** A "founding client" rate for the first 3 months, no strings and **not tied to a review or testimonial** (that would be paying for sentiment, section 6). After 3 months the standard rate.

### 2B. Service packages and pricing (a PROPOSAL, all numbers `[ESTIMATE]` until real clients answer)

Method: start at or below the low-middle of the published asking prices in section 4 (we have no track record yet), keep a clear step up to a bundle, and set the standard price where our cost (section 3) still leaves margin. Revisit after the first 5 clients.

| Package | What is included | Standard price | Founding price (first 3 months) | Why this price |
|---|---|---|---|---|
| **A. GBP Care** | Weekly post, photo suggestions, Q&A watch, monthly report, profile kept accurate | $350 a month, plus $250 setup | $250 a month, setup waived | Four independent GBP offers sit at $300 to $600 for basic care (4A). Under $200 is warned against as "usually automated" [S5]. |
| **B. Review Care** | Draft replies within 48 hours, a simple, fair review-request process for ALL customers (templates the owner sends), monthly review summary | $199 a month per location | $149 | Done-for-you review services list $299 to $500 per location (one vendor page plus two listings, medium confidence, 4A); we do replies and a request process but no review-request software. |
| **C. Social Starter** | 1 to 2 platforms, 12 posts a month (captions plus image briefs), client approves each post, weekly engagement drafts, no ads | $450 a month | $325 | Local packages cluster at $500 to $1,200 for 8 to 16 posts (4A). Video is NOT included until the FFmpeg editor exists. |
| **D. AI Setup** | Configure and test an AI answering or chat assistant on a platform the CLIENT signs up for and pays directly; scripts, FAQ, hours, escalation to a human; a missed-call text script; 30-day tuning | $750 setup plus $150 a month care | $500 setup plus $100 a month | Agency guides ask $1,500 to $5,000 setup plus $300 to $1,500 a month (VENDOR GUIDE, 4A); we start lower because we are unproven and the platform fee is the client's. |
| **Local Bundle** (A + B + C) | Everything in A, B and C | $850 a month | $600 | About 15% under the sum ($1,000). |

Terms: month to month, 30 days' notice, no guarantees of rankings, reviews or sales, the client approves before anything goes live, we never buy, fake or incentivize reviews. (Michael with a professional drafts the contract; not legal advice; business setup is roadmap item `omni-business-setup-before-first-sale`, which must be done before the first dollar.)

### 2C. The weekly workflow: what Rick does, what Michael approves

| Day | Rick (automatic, cheap model, drafts only) | Michael |
|---|---|---|
| Monday | Pull the week's local context (holidays, events, weather, seasonal demand) from public sources; list new reviews (from the owner's forwarded notifications or Michael's Manager view) | Skim the "what Rick learned" card |
| Tuesday | Draft the week's 3 to 4 social posts (caption plus image brief) and the GBP post; draft replies to every new review | Review the drafts in one approval queue; edit or reject |
| Wednesday | Fix what Michael changed; prepare a one-message summary for the client | Send the summary and ask for the client's approval (client approves in writing) |
| Thursday | Prepare approved posts as ready-to-publish; prepare AI-assistant tuning notes from last week's transcripts | Publish or schedule only what the client approved; post approved review replies |
| Friday | Record results (reach, calls, profile actions, replies sent) in the tracker | Quick check; any client conversation |
| Monthly | Draft the monthly report and the keep/fix/drop view for this client | Review and send |

**Michael's time target: under 30 minutes per client per week `[ESTIMATE]`**, measured from the first client; if it is higher, the package price or the scope changes.

**Hard rules in the workflow:** nothing goes out in a client's name without that client's approval; review replies are approved before posting; Rick never sends a message to a customer of the client; the AI assistant escalates anything unclear to a human.

## 3. Tools and cost per client (cheapest first)

| Step | Tool | Free or paid | Cost per client per month | Notes |
|---|---|---|---|---|
| Drafting posts, replies, audits, reports | Rick on glm-5.3 plus local models | Cheap | **Target under $5 `[ESTIMATE]`**: about 40 captions plus 20 replies a month at roughly 1,500 tokens each is about 90,000 tokens; the cost depends on the model price, which is NOT yet measured | Measure in month 1; track in the cost view under the $5 per week research cap for research only |
| Scheduling posts | Meta Business Suite: Meta's page says you can "create or schedule posts, stories and ads" for Facebook and Instagram [S12] | Meta does not state a price on that page, so the cost is `[UNVERIFIED]`; it is widely described as free | $0 `[UNVERIFIED]` | Alternative: Buffer at about $5 per channel per month (a vendor mention in search results, SINGLE SOURCE) |
| Images | Rick's image briefs plus the client's own photos; Canva or similar | Free tier `[UNVERIFIED]` licence terms for client work | $0 to a few dollars `[UNVERIFIED]` | Only licensed or self-made assets (Goals note). Check Canva's licence terms before using it for client work. |
| Review monitoring | The owner forwards Google's own review emails, or Michael's Manager view | Free | $0 | Software such as ReplyOnTheFly is listed free to $9.99 and NiceJob $75 (vendor listings, SINGLE SOURCE each); not needed to start |
| AI answering or chat | The client signs up and pays the platform. Published examples: Goodcall $79 (100 unique callers), $129 (500), $299 (2,000) [S6]; Rosie $49 (250 min), $149 (1,000 min), $299 (2,000 min), 7-day trial [S7] | Paid, by the CLIENT | $0 to us; the client pays about $49 to $129 | Goodcall's page does not list texting [S6]; Rosie's cheaper plan sends appointment links only and direct texting and booking start at $149 [S7]. Check this against the client's needs before recommending. |
| Reporting | Rick's tracker into a one-page report | Free | $0 | |

**Cost target for the whole area: under $15 per client per month in our own cost, not counting Michael's time `[ESTIMATE]`.** Against the proposed prices that leaves a healthy margin; the real margin is unknown until month 1 is measured.

**When to pay for a better tool (a proposal to Michael, never a purchase):** if reviews exceed about 15 a week per client, or the client has several locations, propose a review tool; if the AI assistant needs a booking system, propose the client's platform tier that includes calendar booking.

### 3A. Built tooling — `income-local-cs-core` (site guide / CS core)

| Script | What it does | Run | Notes |
|---|---|---|---|
| Local CS core (`income-local-cs-core.md`) | Builds a reusable **knowledge pack + static site guide** for FAQ, lead capture, scheduling intake, quote requests, escalation, and **draft** follow-ups. Quality pre-check before output. **Ships switched OFF** — `safety.liveWidget` and outbound notify/SMS/email stay `DISABLED`; Rick does not contact businesses. | `npm run build:local-cs-core`, `npm run smoke:income-local-cs-core` | Fixture output in `rick/income/local-cs-core/dist/<slug>/`. Real client configs in git-ignored `config/clients.private.json` → `dist-private/`. Rules match websites.md **2D** and package **D** pricing (`[ESTIMATE]` only in config). |

## 4. Platform rules and facts (dated)

### 4A. What local businesses actually pay (money facts)

**Confidence rule:** two independent sources, or it is SINGLE SOURCE / VENDOR GUIDE. Every number is what sellers ASK, not what buyers always pay. All checked 2026-10-14.

**Social media management**
- **CONFIRMED range for small local businesses: roughly $500 to $2,000 a month for 1 to 3 platforms and 8 to 16 posts.** Evidence: GoTechArk, a Virginia Beach agency, lists Starter $600 to $1,200 (up to 2 platforms, 8 to 10 posts), Growth $1,300 to $2,200 (up to 3 platforms, 12 to 16 posts), Authority $2,300 to $3,500 [S10]; LYFE Marketing lists $750 (12 posts, Facebook and Instagram), $1,350 and $1,550 (12 to 20 posts, with ads management) and a $300 setup fee [S14]; a survey of 100+ agencies and freelancers (HeyOrca, May 28 2024) found an average retainer of $2,107.14 for three platforms [S15].
- **Low end:** 99DollarSocial $99 for 10 posts on one channel up to $279 for 30 posts, extra channels $10, no comment or message replies, month to month [S16]; Feedbird from $99 for 10 posts with a dashboard where the client approves each item before it is published [S17]. These are mass-market, one channel, no local presence.
- **Pricing differences that matter:** ads are priced separately ($397 a month plus a $199 setup fee for Meta ads at 99DollarSocial [S16]; LYFE suggests a $150 minimum ad budget paid to the platform [S14]); engagement (replying to comments) is excluded at the low end.
- **Conflicting data:** broader surveys give higher averages ($2,107) than local price pages ($500 to $1,500). The survey scenario was three platforms with community management; local price pages are narrower. Use the local price pages for local clients.

**Google Business Profile management**
- **CONFIRMED range: $300 to $600 a month for basic care; $800 to $1,200 for a full local-pack program; setup $250 to $750.** Evidence: Colorado Web Impressions (page updated April 30 2026): basic $300 to $600, full $800 to $1,200, setup $250 to $750, and "avoid GBP management services under $200 a month, usually automated" [S5]; eCreations: $400 a month, no long-term contract, no stated quantities of posts or replies [S18]; Right Design (Canada): CAD $500 a month plus CAD $500 setup, extra locations half price [S19]. A fourth, a third-party guide, estimates $300 to $1,500 a month per location for agencies and $150 to $400 for a freelancer or virtual assistant (VENDOR GUIDE, SINGLE SOURCE).
- Google itself is free; the fee pays for ongoing work [S8].

**Review management**
- **Done-for-you:** SEO Rose lists Essential $299, Professional $499, and $199 per location for 2 or more locations, month to month, replies within 24 hours (12 on Professional), no contract [S20]. Widewail is listed at $500 a month per location, $750 for managed replies (a search-result listing; SINGLE SOURCE, page not read). RepuClinic $197 a month with a 90-day free pilot (a directory listing; SINGLE SOURCE, page blocked).
- **Software the owner could run themselves:** roughly $5 to $150 a month (NiceJob $75 and GatherUp $99 are the published ones; vendor listings, SINGLE SOURCE each). This is the DIY alternative we compete with.
- **Verdict:** a done-for-you replies and requests service at $150 to $500 a month per location is supported by one primary vendor page (SEO Rose) and two directory listings (Widewail, RepuClinic); call it **medium confidence**.

**AI setup (website chat and missed-call answering)**
- **Platform prices, from the vendors' own pages (what the CLIENT pays):** Goodcall $79, $129, $299 a month per plan, billed per unique caller (overage 79 cents, 26 cents, 15 cents per extra caller) [S6]; Rosie $49 (250 minutes), $149 (1,000), $299 (2,000), 7-day trial, overage not published [S7]. A third vendor, Botnation, lists €39 and €59 a month self-service plans and custom enterprise builds on quote [S21].
- **What agencies ask for setup plus a monthly fee (VENDOR GUIDES, both written by sellers, neither with closed-deal data):** Vantaige (updated July 25 2026): setup $1,500 to $5,000 for one location, retainer $500 to $3,000 for a solo operator, with a niche table (dental $2,500 to $5,000 setup and $500 to $1,500 a month; HVAC and plumbing $1,500 to $3,500 and $500 to $1,500) whose rows cite further vendor sources [S11]; Ciela (January 8 2026): starter receptionist setup $1,500 to $2,500 plus $300 to $450 a month, booking agent $2,500 to $4,000 plus $450 to $650, platform cost about $0.07 a minute, and the author calls these "illustrative starting points, not fixed rates" [S22].
- **Verdict: LOW to MEDIUM confidence.** Two independent guides agree on the shape (setup in the low thousands, a few hundred a month) but both are sellers' advice. Treat all D prices as `[ESTIMATE]` until the first quotes from real businesses.

### 4B. Platform and legal rules (what we must follow)

| Platform or law | Rule | Source | Checked | Status |
|---|---|---|---|---|
| **FTC Consumer Reviews and Testimonials Rule** (16 CFR Part 465) | In effect since October 21 2024. Bans fake or false reviews and testimonials (§ 465.2); paying for reviews that must express a particular sentiment (§ 465.4); insider reviews without a clear disclosure (§ 465.5); suppressing reviews with false accusations, intimidation or unfounded legal threats (§ 465.7); buying or spreading fake followers or similar indicators (§ 465.8). The FTC's own answers: the rule does NOT ban incentives for reviews as such; generalized review requests sent to purchasers are fine; asking only customers you think are happy may violate the FTC Act (not this rule); paying people to change or remove truthful negative reviews may violate the FTC Act. | [S1] FTC Q&A | 2026-10-14 | CURRENT |
| **FTC civil penalty** | The FTC page says courts "may impose civil penalties for knowing violations" and gives no figure. The maximum is $53,088 per violation under the January 17 2025 inflation adjustment (16 CFR 1.98); a 2026 adjustment was not found. | [S1], [S2] Federal Register / FTC press release | 2026-10-14 | CURRENT, 2026 figure `[UNVERIFIED]` |
| **Google Maps review policy** | "Fake engagement is not allowed." Bans paid reviews and incentives for reviews, and merchants may not "discourage or prohibit negative reviews, or selectively solicit positive reviews." Merchants may encourage genuine reviews without incentives. A conflict of interest (employees, contractors) is also prohibited. | [S3] | 2026-10-14 | CURRENT |
| **Google Business Profile guidelines** | Represent the business as it is known in the real world; no virtual offices; service-area businesses hide their address; no links, promotions or prices in the description; agencies need the owner's consent for what they submit. | [S8] | 2026-10-14 | CURRENT |
| **CAN-SPAM** (commercial email) | Accurate From, To and routing; honest subject line; say it is an ad; include a valid physical postal address; honor an opt-out within 10 business days; the opt-out must work for at least 30 days; each violating email carries a penalty up to $53,088 (the FTC's figure); hiring another company does not remove your duty. | [S13] FTC guide | 2026-10-14 | CURRENT |
| **TCPA and AI voices** | The FCC ruled on February 8 2024 that AI-generated voices are "artificial" voices under the TCPA, so calls using them generally need the recipient's prior express consent. Texts are treated like calls; a law-firm summary puts damages at $1,500 per text. | [S4] law-firm summaries of the FCC ruling; text damages SINGLE SOURCE (secondary) | 2026-10-14 | CURRENT; the FCC's own order not read |
| **Missed-call text back** | Needs a registered business texting campaign (10DLC) if sent from a normal local number; STOP and HELP must work and the confirmation must name the business; keep the text to one short acknowledgement then hand to a human. Whether a missed inbound call by itself counts as consent for an automated reply is an OPEN LEGAL QUESTION. | [S23] vendor and law-firm blogs | 2026-10-14 | `[UNVERIFIED]` legal point |

**Rick's standing decisions from these rules:** Rick never places an automated call or sends a text or email on his own; inbound AI answering is allowed only on a client-owned platform with a clear AI disclosure and a human escalation; the missed-call text is not turned on for any client until a professional has answered the consent question.

## 5. Quality checklist (before any draft is shown to a client)
- [ ] The draft is about THIS business (name, neighbourhood, real services); nothing generic or copied from another client.
- [ ] Every fact in it (hours, prices, offers, staff names) came from the client or the public profile and is current; nothing invented.
- [ ] Posts: a clear point, an honest offer, a call to action; no misleading claims, no "best in town" unless the client can back it.
- [ ] Review replies: personal, specific to the review, thank the person, never argue, never reveal private details, offer to continue offline; a negative review gets an apology and a way to fix it, never a threat or an accusation (FTC § 465.7 [S1]).
- [ ] No image or font that is not licensed or self-made; the client's own photos are used with their permission.
- [ ] Spelling, local place names and phone number checked.
- [ ] A buyer or the client's customer would find it helpful, not spammy (Supervisor buyer test, Goals note).
- [ ] The client has approved the final version in writing before it goes anywhere.

## 6. Compliance checklist
- [ ] **No fake reviews, ever.** Rick never writes, posts, buys or arranges a review that is not from a real customer with a real experience, and never uses multiple accounts [S1][S3].
- [ ] **Review requests go to ALL customers, not only happy ones** (selectively asking happy customers violates Google's policy [S3] and may violate the FTC Act [S1]). No "pre-filter" that sends unhappy customers to a private form while only happy ones are sent to Google: that is the review-gating pattern Google bars [S3].
- [ ] **No payment or reward for a review**, and no discount "in exchange for a testimonial": the founding rate is not tied to one (§ 465.4 [S1], Google [S3]).
- [ ] **Client approval before anything is posted**, recorded in writing.
- [ ] **Owner consent and correct access** for the Business Profile: Manager role by invitation, own Google account, no shared passwords [S8][S9].
- [ ] **Employees or Michael and Rick are not posting reviews** for the client (a conflict of interest [S3], insider-review disclosure [S1]).
- [ ] **Email:** physical address, opt-out, honest subject, honor opt-outs within 10 business days, do-not-contact list [S13].
- [ ] **No automated calls or texts**; AI voice calls need prior consent [S4]; the missed-call text waits for a professional's answer (section 11).
- [ ] **AI disclosure:** the AI assistant tells callers or chatters it is automated. State call-recording and AI-disclosure laws differ `[UNVERIFIED]`; check the client's state.
- [ ] **No guarantees** of rankings, review counts or sales.
- [ ] **Client data stays confidential**; Rick's notes about a client are kept per client and never used for another.
- [ ] **Business and legal basics done first** (a decision on forming a business entity, bank account, contract, insurance, privacy terms, a business-name and trademark review for Runelock Labs): `omni-business-setup-before-first-sale`. Runelock Labs is **not incorporated** today; no document may call it an LLC or Inc.

## 7. Reusable templates and prompts
Stored with the client-neutral versions in `07 Knowledge/Skills/local-business-templates/` once created; the short forms:
- **Free audit one-pager** (Rick drafts from public information): business and category; profile completeness (hours, categories, photos, description); review count, rating, share of reviews with a reply, average reply time; last post date on GBP and social; website answers the top 5 customer questions yes or no; three fixes in plain words. Source and date for each fact.
- **Review reply, positive:** thank by name, mention one specific detail from the review, invite them back. 2 to 3 sentences.
- **Review reply, negative:** thank them for telling us, apologize for the specific problem, offer a direct contact to fix it, no details of their case, no argument. 3 to 4 sentences.
- **GBP weekly post:** one clear update (offer, event, seasonal tip) with a photo and a call to action. Keep within Google's content rules, and remember the description field itself may not carry links, promotions or prices [S8].
- **Social post structure:** hook in the first line, one useful point or offer, a clear call to action, 3 to 5 relevant hashtags where the platform uses them.
- **Missed-call text (parked until legal review):** "Hi, this is [Business]. Sorry we missed your call. How can we help? A person will follow up shortly. Reply STOP to opt out."
- **Outreach email (Michael writes and sends it himself, only to someone he has met or been introduced to):** honest subject; two sentences on what was noticed; one line offering a free one-page review; his name, the business's physical address, and a plain "reply STOP and I will not write again".
- **Monthly client report:** three numbers (profile actions or calls, reviews answered with the average reply time, posts published with reach), what we did, what we will do next month.

## 8. Teardowns: what real offers look like and why they win
**Procedure used:** [research-method.md](research-method.md) "Competitor teardown": ten real offers, taken from the offers' own pages (read the normal way, checked 2026-10-14). Pages that blocked reading (error 403 or 404: Magic and Muse, Peak Beak, Restaurants Brighton, RepuClinic and ReviewNudger directory listings) were NOT used. Only public pages; nothing copied; we describe patterns, not wording.

| # | Offer (service) | What they sell | Price (asking) | Terms | Notable pattern |
|---|---|---|---|---|---|
| 1 | **99DollarSocial** (social) [S16] | 10 to 30 posts a month, one channel, visuals plus captions plus scheduling | $99 / $149 / $189 / $279; extra channel $10 | month to month, cancel with 7 days' notice, 14-day money-back | Replies to comments and DMs NOT included; add-ons upsell (video $99 to $269, Meta ads from $397 plus $199 setup) |
| 2 | **Feedbird** (social) [S17] | 10 custom-branded posts, a calendar the client approves | from $99 | "no contracts", cancel anytime, 14-day refund | Dashboard with Awaiting, Approved, Revision status; **you approve everything before it goes live**; dedicated account manager and monthly review call |
| 3 | **LYFE Marketing** (social, local) [S14] | 12 to 20 posts, Facebook and Instagram or TikTok, page monitoring and replies, ads management | $750 / $1,350 / $1,550; $300 setup | term not stated | Bundles replies, ads and reporting; suggests a $150 minimum ad budget paid to the platform |
| 4 | **GoTechArk** (social, local agency guide) [S10] | Starter, Growth, Authority tiers by platforms and posts | $600 to $1,200 / $1,300 to $2,200 / $2,300 to $3,500 | not stated | Three tiers keyed to platform and post counts; ad spend excluded |
| 5 | **Colorado Web Impressions** (GBP) [S5] | basic upkeep or a full map-pack program | $300 to $600 / $800 to $1,200; setup $250 to $750 | not stated | States hours of work (4 to 6 a month), 48-hour review replies, 5 to 15 new reviews a month target; warns against under $200 |
| 6 | **eCreations** (GBP) [S18] | monitoring, category and attribute work, post recommendations and publishing, duplicate-listing watch | $400 a month | "cancel anytime, no long-term contract" | Lists services but no quantities (posts, replies, photos): vague deliverables |
| 7 | **Right Design** (GBP, Canada) [S19] | optimization, ongoing posts and photos, review building, revenue reporting in a client portal | CAD $500 a month plus CAD $500 setup; extra locations half price | not stated | Per-location discount; reporting tied to revenue |
| 8 | **SEO Rose** (reviews) [S20] | review request automation, replies drafted and posted by their team in the client's voice, schema, reporting | $299 / $499 / $199 per location | "No contracts" | Reply speed promise (24 or 12 hours); states Google's no-incentive policy and that it does not write reviews. **Watch-out:** its Professional tier lists a "negative-review pre-filter, pre-public feedback flow", a pattern that sits close to the review gating Google bars [S3]; they say it is not gating. We do not copy it. |
| 9 | **Goodcall** (AI answering platform) [S6] | AI phone agent, local number, per unique caller | $79 / $129 / $299 | billed monthly; no minute metering | Priced per unique caller not per minute; texting not listed on the page; higher plans add workers and call history |
| 10 | **Rosie / HeyRosie** (AI answering platform) [S7] | AI answering, minutes-based | $49 / $149 / $299 | 7-day trial, annual "2 months free" | Texting and direct calendar booking are gated to the $149 plan; website text add-on $50 a month; overage not published |

**What repeats (at least 6 of 10):**
1. **Three tiers, tied to something countable** (posts, locations, callers or minutes), with the middle tier as the "popular" one (1, 3, 4, 8, 9, 10).
2. **Month to month, no contract, a way out** (a money-back window or a free pilot) to remove the buyer's risk (1, 2, 6, 8, 10).
3. **A cheap, clear entry price** ($99 to $400) that gets a business started, with real money in the upsells (ads, video, extra locations, texting) (1, 2, 5, 9, 10).
4. **The client sees and approves the work before it goes live** at the best-run offers (2).
5. **What is NOT included is said out loud** (comment replies, ad spend) in the clearer offers (1, 4).
6. **Where the page is vague, trust suffers:** (6) lists services with no quantities.

**Why the top ones win:** clear price, clear amount of work for the price, low risk to try, and visible approval. **What the complaints in the research point to as missing at the cheapest offers:** replies to comments and local knowledge. That is where a local service with a human face can win.

**Our template from this teardown:** three named packages with counts in plain numbers; a first month with a way out; written approval before posting; a short list of what is not included; per-location pricing for review work; reporting in three numbers. (Section 2B.)

## 9. Experiments log (the only place "what worked" is recorded)
No accounts exist and no client has been contacted, so this stays EMPTY. `has_real_results: no`. The first entry will be the free audits drafted and the first conversation; the check dates follow the Goals note (14 days for listings and offers, 7 days for videos).

| Date | What we made | Where | Hypothesis | Check date | Result (views, clicks, sales, payout) | Decision (scale, improve, kill) | Lesson |
|---|---|---|---|---|---|---|---|

## 10. What we have learned (rules)
Labels: `[RESEARCH]` from public sources; `[RESULT]` from our own results (none yet).
1. `[RESEARCH]` Local businesses already buy GBP care, review work, social posts and AI answering; asking prices cluster at $300 to $600 (GBP basic), $150 to $500 per location (review work), $500 to $1,500 (social, 8 to 16 posts) and setup in the low thousands plus a few hundred a month (AI setup, sellers' asking). (4A)
2. `[RESEARCH]` Never ask only happy customers for reviews, never reward a review, never write one for a customer. Review requests go to everyone. (FTC, Google; section 6)
3. `[RESEARCH]` The client approves before anything goes live; the best-run offers make approval a visible step. (Feedbird, teardown #2)
4. `[RESEARCH]` Say what is not included. (99DollarSocial, GoTechArk, teardown)
5. `[RESEARCH]` Under about $200 a month, GBP management is usually automated; do not compete there. (Colorado Web Impressions, one source)
6. `[RESEARCH]` The missed-call text and any AI voice need consent and registration work first; keep them off until a professional signs off. (FCC, carrier registration)
7. `[RESEARCH]` Price AI setup as setup plus a monthly fee, with the platform billed to the client; do not resell a platform until its reseller terms are read. (guides; reseller terms `[UNVERIFIED]`)
8. `[RESEARCH]` Outreach and proposals stay Runelock-branded — never "a local developer named Michael"; website care offers use `websites.md` 2B tiers only (folded 583/591; care alignment PR 614, 2026-10-15).
9. `[RESEARCH]` Workers are read-only by default — no merge, publish, spend, or send without gates; smallest-scope credentials per service (Goals.md paraphrase, 2026-10-15).

## 11. Unverified and open questions (priority order)
1. **What do businesses in Southern Indiana and Louisville KY actually pay?** (This is the "local prices in Michael's area" item; the area is now Southern Indiana plus Louisville.) Everything above is an asking price from elsewhere (the social-media guide is a Virginia Beach agency). Check by reading 5 to 10 Louisville and Southern Indiana agencies' public pages the normal way and, better, by hearing what the first 5 owners say. Prices for flooring, repair, manufacturer and retailer customers are not researched at all yet. (Who: Rick drafts a list of local offers; Michael asks owners.)
2. **Does a missed inbound call count as consent for an automated text reply?** Sources disagree or are silent. A professional must answer before D's missed-call text is used. (Who: Michael, with a professional.)
3. **State rules on recording calls and disclosing that an assistant is AI**, for Michael's state and for each client's state. `[UNVERIFIED]`
4. **Can we resell Goodcall, Rosie or similar?** Plan A is that the client signs up and pays directly; reseller and agency terms were not read. `[UNVERIFIED]`
5. **Meta Business Suite cost and the Canva licence for client work.** `[UNVERIFIED]`
6. **FTC civil penalty for 2026** (the $53,088 figure is the January 2025 adjustment). `[UNVERIFIED]`
7. **Google's third-party and agency policies** (separate pages from the guidelines read here) have not been read. `[UNVERIFIED]`
8. **Widewail, RepuClinic, Magic and Muse, Peak Beak, Restaurants Brighton:** only snippets or blocked pages. Re-check if needed.
9. **Smith.ai pricing conflicts** across sources; not used.
10. **Real cost per client in Rick's tokens** is an estimate until measured in month 1.

## 12. Hand-offs
- **Feeds:** `income-unit-economics` (real profit per client: fees minus Rick's cost minus Michael's minutes), `income-keep-or-drop` (a one-page bet per service before starting), `rick-weekly-learned-card`.
- **Depends on:** `research-method.md`, `platform-policy.md` (the FTC, Google and communications rules above go there too), `omni-business-setup-before-first-sale` (before the first dollar), `sales-distribution.md` (pricing drafts and permission-based outreach discipline), `rick-evals` (a fixed review-reply and post-quality set).
- **Sibling note:** `websites.md` (the websites half of #29: builds, redesigns, maintenance, the AI site assistant, with runelocklabs.com as the reference build). Websites are the lead offer; this note's services are sold alongside.
- **Waiting on this note:** `runelock-lead-finder-and-email` (#17; also needs michael@runelocklabs.com and a postal address for CAN-SPAM), `runelock-website-assistant-rick` (#18) and `runelock-quote-drafter` (#19); none started, every send, quote and website change is a RED gate. Quote ranges and suggested floors are in websites.md 2B-1.
- **Related roadmap items:** `omni-pilot-customer` (the first pilot; waits for the local-business AI service), `income-local-cs-core` (the reusable AI customer-service core).
- **Command Center numbers it reads:** none yet.
- **Launch readiness (last):** a Google account for the business, social accounts, and any texting or phone numbers are created at the END as RED gates with Michael.

## Update log
| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-14 | Claude Code | First version, written as the gold-standard example; research at $0 beyond the subscription (no paid data); self-reviewed against the template's checklist: front block real and under 90 days; facts sourced and dated; no invented numbers (estimates labelled with method); cheapest route first; no unsafe step (no outreach, no accounts, nothing posted); Experiments log empty; rules labelled `[RESEARCH]`; plain English | Roadmap #29, Michael's plan answers 2026-10-14 |
| 2026-10-14 | Claude Code | Sold under Runelock Labs (not incorporated, never an LLC); service area Southern Indiana + Louisville + remote; priority customers contractors, flooring, repair, service, manufacturers, local retailers; barbers and salons removed as examples; open item "local prices" now means Southern Indiana/Louisville; added Runelock outreach rules and hand-offs to websites.md, #17, #18. No prices or research findings changed. | REVIEW.md 19:22 and 19:26 (Michael) |
| 2026-10-15 | Claude Code (folding worker PR 583) | Checked the 583 research note against this one. Its method for finding outdated-site prospects, price ladder, audit outline and competition table were merged into `websites.md` (2A-1, 2B-2, template 12, 8D), because they are about websites; nothing in it was new for this note. | One source of truth for skill notes (`README.md`). |
| 2026-10-15 | Cursor worker (income-skills-pass) | Rules 8–9 (Runelock outreach identity, least-privilege workers). | Income-skills-pass queue |
| 2026-10-16 | Cursor worker (`income-local-cs-core`, rt_0ed23dcd8805) | Section **3A**: built local CS core scripts, fixture dist path, switched-off safety flags, quality gate before build. | Roadmap `income-local-cs-core` |

---

## Sources (all read or searched on 2026-10-14; WebFetch of the page unless noted)
- **[S1]** FTC, Consumer Reviews and Testimonials Rule: Questions and Answers, https://www.ftc.gov/business-guidance/resources/consumer-reviews-testimonials-rule-questions-answers (official; effective Oct 21 2024; section numbers; no penalty figure on page)
- **[S2]** FTC press release and Federal Register, inflation-adjusted civil penalties 2025 ($53,088; effective Jan 17 2025), https://www.govinfo.gov/content/pkg/FR-2025-01-17/html/2025-01361.htm and https://search.ftc.gov/news-events/news/press-releases/2025/02/ftc-publishes-inflation-adjusted-civil-penalty-amounts-2025 (official; via search results, pages not opened)
- **[S3]** Google Maps, Prohibited and restricted content (fake engagement, incentivized reviews), https://support.google.com/contributionpolicy/answer/7400114 (official)
- **[S4]** FCC declaratory ruling, AI-generated voices under the TCPA, Feb 8 2024: Hunton (https://huntonak.com/privacy-and-information-security-law/fcc-issues-declaratory-ruling-that-tcpa-applies-to-ai-generated-voice-calls), TransNexus (https://transnexus.com/blog/2024/ai-voice-calls-and-tcpa/), Akin Gump (https://www.akingump.com/en/insights/ai-law-and-regulation-tracker/fcc-issues-declaratory-ruling-on-ai-generated-voice-robocalls) (secondary summaries of an official ruling; via search results)
- **[S5]** Colorado Web Impressions, GBP management cost (updated April 30 2026), https://coloradowebimpressions.com/answers/how-much-does-google-business-profile-management-cost
- **[S6]** Goodcall pricing, https://www.goodcall.com/pricing (vendor's own page; no "as of" date, footer 2026)
- **[S7]** Rosie / HeyRosie pricing, https://www.heyrosie.com/pricing (vendor's own page)
- **[S8]** Google, Guidelines for representing your business on Google, https://support.google.com/business/answer/3038177 (official)
- **[S9]** Google, Add, edit or remove users on a Business Profile, https://support.google.com/business/answer/3403100 (official)
- **[S10]** GoTechArk, social media pricing guide for Virginia Beach and Chesapeake SMBs, https://gotechark.com/blog/social-media-management-pricing-guide-for-smbs-in-virginia-beach-and-chesapeake/ (agency blog, no date)
- **[S11]** Vantaige, how to sell AI chatbots to local businesses (updated July 25 2026), https://vantaige.io/blog/sell-ai-chatbots-local-businesses-1k-5k-retainer-2026 (VENDOR GUIDE)
- **[S12]** Meta Business Suite, https://www.facebook.com/business/tools/meta-business-suite (official; no price stated)
- **[S13]** FTC, CAN-SPAM Act: a compliance guide for business, https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business (official)
- **[S14]** LYFE Marketing, social media management pricing, https://www.lyfemarketing.com/social-media-management-pricing/ (agency's own page; no date, footer 2026)
- **[S15]** HeyOrca, social media pricing report (100+ agencies and freelancers, May 28 2024), https://heyorca.com/blog/social-media-agency-pricing (vendor survey)
- **[S16]** 99DollarSocial pricing, https://www.99dollarsocial.com/pricing (vendor's own page)
- **[S17]** Feedbird, https://feedbird.com/ (vendor's own page)
- **[S18]** eCreations, Google Business Profile management, https://ecreations.net/shop/google-business-profile-management (vendor's own page)
- **[S19]** Right Design, Google Business Profile, https://rightdesign.ca/what-we-do/google-business-profile/ (vendor's own page, CAD)
- **[S20]** SEO Rose, Google reviews management, https://www.seorose.com/services/google-reviews-management (vendor's own page)
- **[S21]** Botnation AI agency page, https://botnation.ai/en/ai-chatbot-agency/ (vendor's own page, euros)
- **[S22]** Ciela, how much to charge for an AI voice agent (January 8 2026), https://ciela.ai/blogs/how-much-to-charge-for-ai-voice-agent (VENDOR GUIDE, "illustrative starting points")
- **[S23]** Missed-call text back, consent and registration: CallMissed (https://www.callmissed.com/blog/missed-call-text-back-automation-small-businesses), Twilio 10DLC (https://www.twilio.com/en-us/blog/insights/best-practices/improving-your-chances-of-a2p10dlc-registration-approval) (vendor blogs; via search results)
- Search-result-only mentions, SINGLE SOURCE, pages not read: Widewail, RepuClinic, ReviewNudger, NiceJob, GatherUp, ReplyOnTheFly, Buffer, Smith.ai; and a third-party guide quoted for GBP agency and freelancer ranges (https://recurpost.com/blog/google-my-business-management-pricing).
