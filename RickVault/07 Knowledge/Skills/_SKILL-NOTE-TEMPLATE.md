---
title: Skill note template (copy this for every area)
type: template
status: APPROVED
approved_by: Michael (2026-10-14, Skills & Training Plan)
written_by: Claude Code
updated: 2026-10-14
---

# How to use this template

Every income area keeps ONE skill note in `07 Knowledge/Skills/<area>.md`. Copy everything below the line into that file and fill it in. The manager for the area writes it (on the cheap model, `glm-5.3`, with free sources); Claude Code reviews it against the checklist at the end. Never delete an old note: update it and add a line to its Update log.

**Why it exists:** Rick must be able to do this area well, cheaply and safely, and must get better from real results. Each section below has a job. A section that cannot be filled yet says so plainly ("no data yet, because no account exists") and names what will fill it; it is never left blank and never filled with a guess.

**Rules that apply to every note**
1. **Every fact has a source and a date**, written like this: `(source: <name or URL>, checked 2026-10-14)`. No source, no fact: put it under "Unverified" instead.
2. **Anything about platform rules, algorithms, prices or trends older than 90 days is STALE.** Mark it `[STALE]` and re-check it before relying on it. See `research-method.md`.
3. **No invented numbers.** If you do not have a real number, write "unknown". An estimate is allowed only when labelled `[ESTIMATE]` with how it was made.
4. **Cheap first.** Free tools and local models before paid ones. Paid tools or APIs are a spending gate: write the proposal, do not spend.
5. **Safe first.** Follow `platform-policy.md` and the Goals note: trademark check, only licensed or self-made assets, AI-disclosure rules, no fake reviews or misleading claims, no bots or bought views, official APIs and normal page reading only (no mass scraping), and respect each site's terms. Creating an account, posting, listing, spending and anything sent as Michael are RED gates for Michael.
6. **Write for a person who has never seen this area.** Plain words. Steps in order. Examples.

---

# <Area name> (copy from here down)

```yaml
area: <e.g. etsy-digital>
manager: <e.g. agent_marketer>
owner_model: glm-5.3
status: DRAFT | IN USE | NEEDS REFRESH
last_verified: YYYY-MM-DD        # the date the platform rules and prices were last checked
next_review_due: YYYY-MM-DD      # at most 90 days after last_verified
confidence: low | medium | high  # how much of this rests on real results vs public research
has_real_results: no             # becomes yes once the Experiments log has real numbers
```

## 1. What this is and how it makes money
- In two sentences: what we make or do, and who pays.
- The money model: price points, fees, expected cost per unit (AI cost + platform fees + time), and what profit per unit looks like. Mark each number as REAL, SOURCED or `[ESTIMATE]`.
- The milestone it serves (Michael's: first $100, then $500 a month, then predictable recurring income).

## 2. The playbook (step by step)
Numbered steps from "idea" to "finished product ready for a gate". Each step names: what to do, which tool, the cost, how long it takes, and what "done" looks like. Include the cheapest way first and a "when to pay for a better tool" note (as a proposal only).

## 3. Tools and cost per unit
| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
Cost target for the whole area: <number>. Say how close the playbook gets.

## 4. Platform rules (dated)
One row per platform that matters. Rules go stale; every row has a date.
| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
Status is CURRENT, STALE (older than 90 days) or CHANGED (re-check the playbook). Cover AI disclosure, content limits, prohibited content, fees, payout rules and account limits.

## 5. Quality checklist (before any gate)
Tick-box list a draft must pass: would a buyer rate this well, is it original, does it match the listing, are fonts, images and music licensed or self-made, are the title, keywords and niche trademark-clear, is the AI disclosure filled in. Add area-specific checks. A draft that fails is fixed or dropped, never submitted.

## 6. Compliance checklist
Trademark and copyright check (USPTO plus the platform's own list), asset-license record, AI-disclosure wording per platform, FTC disclosure for affiliate links, CAN-SPAM for any email, privacy or terms needed. Link the proof saved for each product.

## 7. Reusable templates and prompts
The prompts, file templates, checklists and scripts Rick reuses. Each one: what it is for, where it lives, and a one-line example. Prefer code-generated or local-model output over premium models for production.

## 8. Teardowns: why the top performers win
Follow `research-method.md` ("Competitor teardown"). One entry per niche, top 10 performers, with the pattern that repeats and the template that comes from it. Use official APIs and normal page reading only.

## 9. Experiments log (the only place "what worked" is recorded)
Every product, video or listing is an experiment with a check date (14 days for listings, 7 days for videos).
| Date | What we made | Where | Hypothesis | Check date | Result (views, clicks, sales, payout) | Decision (scale, improve, kill) | Lesson |
|---|---|---|---|---|---|---|---|
Until an account exists this log stays empty and `has_real_results` stays `no`. Do not fill it with research findings; those go in sections 8 and 10.

## 10. What we have learned (rules)
Short rules in the lessons style: "If X, do Y; never Z", each with the evidence that earned it and a date. A rule from public research is labelled `[RESEARCH]`; a rule from our own results is labelled `[RESULT]` and links the experiment row. Results outrank research.

## 11. Unverified and open questions
Claims that have no good source yet, and questions to answer next, in priority order. Each says who will check it and how.

## 12. Hand-offs
Which other skill notes this one depends on or feeds (for example `sales-and-distribution`, `video-editing`, `platform-policy`, `unit-economics`), and which Command Center numbers it reads.

## Update log
| Date | Who | What changed | Why |
|---|---|---|---|

---

# Review checklist (Claude Code uses this; managers can self-check first)
- [ ] Front block filled in; `last_verified` and `next_review_due` are real dates, at most 90 days apart.
- [ ] Every fact in sections 1, 4 and 8 has a source and a date. Nothing stated as fact without one.
- [ ] No number is invented. Estimates are labelled with how they were made.
- [ ] The playbook can be followed by someone new: steps in order, each with tool, cost and "done".
- [ ] Cost per unit is stated and the cheapest route comes first. Paid options are proposals only.
- [ ] Quality and compliance checklists are specific to the area, not generic.
- [ ] No unsafe step: no scraping against terms, no fake reviews, no bots or bought views, no multiple accounts to evade limits, nothing that posts, lists, spends or creates an account without a gate.
- [ ] Section 9 is empty or has real numbers only. Research findings are not disguised as results.
- [ ] Rules in section 10 are labelled `[RESEARCH]` or `[RESULT]`.
- [ ] Plain English throughout. No unexplained jargon.
- [ ] Update log has an entry for this change.
Result: APPROVED, CHANGES NEEDED (list them), or REJECTED (why). Record it in the Update log.
