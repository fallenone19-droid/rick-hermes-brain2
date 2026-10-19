---
title: Affiliate links (FTC disclosure first)
type: knowledge
status: DRAFT
written_by: Cursor worker (skills-remaining-areas)
roadmap_item: michael-skills-remaining-areas-429dea
task_id: rt_86e806e78208
---

# Affiliate

**Decision:** do **not** join Amazon Associates, ShareASale, or any network this week. First work is **FTC-honest disclosure copy** on drafts that already exist (video, digital, newsletters). Network signup, tracking pixels, and paid tools are RED gates. Cheapest remaining money-adjacent skill after newsletters/PA. Confidence: **low** for any commission dollar amount (official program pages unread). Method: [`research-method.md`](research-method.md). Results log: [`affiliate-experiments.md`](affiliate-experiments.md) (empty).

```yaml
area: affiliate
manager: agent_marketer
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-19
next_review_due: 2027-01-17
confidence: low
has_real_results: no
```

## 1. What this is and how it makes money

**What we make:** a disclosed recommendation plus a tracked link to someone else's product (or, later, a tool we did not build). **Who pays:** the merchant, as a commission after a qualifying sale, if a program exists and pays.

**Profit per sale (unknown commission):**

| Piece | Amount | Label |
|---|---|---|
| Customer price | unknown | Official merchant page unread |
| Commission | unknown | Amazon Associates / other program terms **not readable** this run (allowlist). Do not use a guessed 1–10% |
| Our product cost | $0 | We do not ship goods |
| Platform / cookie cost | unknown | |
| **Profit per sale** | **unknown** | Cannot rank programs on money until Michael opens the live operating agreement |

**Do not treat our own Etsy/KDP SKUs as “affiliate.”** Those are first-party sales (`etsy-digital.md`, `amazon-kdp.md`).

**Kill rules (proposed):**
- Kill a draft if the disclosure is missing, below the fold, or only in a bio (`[SINGLE SOURCE]` FTC Disclosures 101 URL cited by partner pages; official ftc.gov unread this run).
- Kill a network if joining requires a website we do not have, or a fee, before Michael approves.
- Kill any “typical results” or income screenshot.

## 2. The playbook (step by step)

1. **Pick products we already understand** (tools we use, books we read). Done = a 5-row list: name, public URL, whether a public affiliate program page exists. No login.
2. **Write disclosure once:** “I may earn a commission if you buy through this link, at no extra cost to you.” Place it **next to** the link, not only in a footer. Done = snippet in section 7.
3. **Draft three placements** (one video description, one digital README, one newsletter issue) using the fixture list URL rules from `newsletters.md`. Cost $0. Done = files; nothing published.
4. **Program choice later:** Michael applies. Prefer an MCP or official API over scraping reports (`rick-mcp-first-rule`). Cookie windows and rates re-read on the official page the day of signup.
5. **14-day check** after a real live link exists → `affiliate-experiments.md`. Until then section 9 stays empty.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Disclosure copy | glm-5.3 | Cheap | $0 | Template in §7 |
| Network dashboard | none | n/a | $0 | No account |
| Link shorteners | none | — | — | Do not hide the destination |
| Paid research tools | any | Paid | Gate | |

Cost target: **$0** until a program is approved.

## 4. Platform rules (dated)

| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| FTC endorsements | Material connection (commission, free product) must be disclosed clearly and close to the claim | FTC Disclosures 101 URL https://www.ftc.gov/business-guidance/resources/disclosures-101-social-media-influencers cited on partner pages (Klarna US guidelines; Cricut affiliate PDF retrieved 2026-10-19). **ftc.gov itself unread this run** | 2026-10-19 | `[SINGLE SOURCE]` of the official text; confidence **low** until Michael opens the FTC page |
| FTC consumer reviews | No fake reviews; no paid-for specified sentiment | `local-business.md` [S1] https://www.ftc.gov/business-guidance/resources/consumer-reviews-testimonials-rule-questions-answers (checked there 2026-10-14) | 2026-10-19 | CURRENT in sibling |
| YouTube / TikTok / Reels | Honest marketing; no bots or bought views | `platform-policy.md` + `income-sales-distribution-expert.md` | 2026-10-16 | CURRENT in siblings |
| Amazon Associates | Operating agreement, trademark, and price copy rules | Official associates pages **unread** | 2026-10-19 | unknown |

## 5. Quality checklist (before any gate)

- [ ] Disclosure is unambiguous and next to the link
- [ ] Claims match the real product (Rick opened a public page or Michael screenshot)
- [ ] No “I earned $X” without a ledger row
- [ ] Destination URL is the real merchant, not a redirect maze
- [ ] Trademark: we do not put the merchant's logo in our product name

## 6. Compliance checklist

- [ ] FTC material-connection disclosure
- [ ] No fake reviews, bought traffic, or sockpuppet accounts (`local-business.md` §4)
- [ ] Program terms re-read the day of any signup (Michael)
- [ ] Earnings reported in Command Center as **manual** until a read-only official export exists (`market-analysis.md`: affiliate adapter is manual)

## 7. Reusable templates and prompts

- **In-copy disclosure:** “Paid link: I may earn a commission if you buy through this link.”
- **Video spoken line:** say the relationship in the spoken video, not only the description (FTC 101 cited by partner guides; confirm on official page before relying).
- **Refuse:** health, wealth, or “guaranteed income” claims.

## 8. Teardowns: why the top performers win

No top-10 affiliate landing-page teardown. Amazon and many networks block bots; this worker's fetch allowlist also blocked ftc.gov and associates pages. Next allowed route: Michael screenshots of 10 public “#ad” posts in one niche (hook, disclosure placement, product, date). Copy the **pattern** (early disclosure + specific use), never the post.

## 9. Experiments log

Real results only. Empty until a live disclosed link exists. Append decisions in `affiliate-experiments.md`.

| Date | What we made | Where | Hypothesis | Check date | Result (views, clicks, sales, payout) | Decision (scale, improve, kill) | Lesson |
|---|---|---|---|---|---|---|---|

## 10. What we have learned (rules)

1. `[RESEARCH]` If there is a commission or free product, disclose it next to the endorsement (FTC 101 URL via partner pages, 2026-10-19; official page unread).
2. `[RESEARCH]` Affiliate income in Command Center is manual today (`market-analysis.md`, 2026-10-10). Do not treat a dashboard screenshot as live sync.
3. `[RESEARCH]` Own SKUs are not affiliate.

## 11. Unverified and open questions

1. Current Amazon Associates cookie window and rate table — Michael must open the official help page.
2. Which MCP, if any, reads associate reports without scraping.
3. Whether any product we would promote is allowed under the license rule (we recommend tools; we do not ship GPL/capped models).

## 12. Hand-offs

Depends on `research-method.md`, `platform-policy.md`, `income-sales-distribution-expert.md`, `local-business.md`, `newsletters.md`, `video-editing.md`. Experiment file: `affiliate-experiments.md`. Command Center provider `affiliate` is MANUAL_ONLY.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Created area note; disclosure-first; no network signup | Remaining stub list |
