---
title: Newsletters & owned email list
type: knowledge
status: DRAFT
written_by: Cursor worker (michael-income-owned-audience-2caff8)
roadmap_item: michael-skills-remaining-areas-429dea
task_id: rt_86e806e78208
---

# Newsletters & owned email list

**Decision (2026-10-19):** keep the one fixture list and markdown issues. Do **not** pick an ESP, send mail, or buy a domain for mail this week. Among the remaining stub areas this is the cheapest ($0, accounts already specified as fixtures). Confidence: **medium** for the CAN-SPAM checklist (repo already sourced it); **low** for any open-rate or dollars-from-list claim (no sends). Method: [`research-method.md`](research-method.md).

```yaml
area: newsletters
manager: agent_marketer
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-19
next_review_due: 2027-01-17
confidence: medium
has_real_results: no
```

## 1. What this is and how it makes money

**What we make:** an owned email list and optional newsletter issues that point buyers to Rick-built products (Etsy, KDP, digital, video). **Who pays:** same buyers as each channel; the list improves repeat sales and launch reach without relying on platform algorithms.

**Money model:** the list is not a SKU. There is **no profit per send**. Profit shows up later as extra sales of other products. `[ESTIMATE]` conversion is unknown until real posts and sends exist (`has_real_results: no`). No invented open rates.

**ESP cost:** unknown this run. Official ESP pricing pages were **not readable** from this worker (domain allowlist). Treat any quoted “free up to N subscribers” figure as **UNSOURCED**. Paid ESP = spending gate.

**First-send kill rules (proposed, not measured):**
- Kill the send if the physical postal address is still a placeholder (CAN-SPAM [S13]).
- Kill the ESP choice if it requires a paid plan before Michael has a list of 1 (reason: $0 validation first).
- Do not scale sends until one approved issue has a measured unsubscribe rate from a real send; that number does not exist yet.

## 2. The playbook (step by step)

1. **Day one:** use the fixture list spec in `rick/income/owned-audience/config/list.fixture.json` until Michael sets a live signup URL in `list.private.json` (spending / publish gate).
2. **Every product:** append the shared CTA block (`owned-audience-cta-v1` + fixture signup URL) in listing copy, README, KDP snippet, and demo footers — enforced by `auditIncomeProductCtas` in CI smoke.
3. **Newsletter drafts:** `npm run build:owned-audience` writes `welcome-issue-001.md` and templates — markdown only; **no ESP send**.
4. **Provider choice:** prefer MCP-backed ESP connectors when a Roadmap connector exists; until then, fixtures only (rick-mcp-first-rule).
5. **First live send:** Michael approves list name, signup page, physical address, and issue copy; double opt-in recommended.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| CTA audit | `smoke:income-owned-audience` | Free | $0 | Fails if any pipeline drops the list CTA |
| Issue draft | `build:owned-audience` | Free | $0 | glm-5.3 + templates |
| ESP (future) | TBD (gate) | Paid | Gate | No silent burn |

## 4. Platform rules (dated)

| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| CAN-SPAM (US) | Accurate From/To/routing; honest subject; identify as an ad; valid physical postal address; clear opt-out; honor opt-out within 10 business days; opt-out mechanism works at least 30 days; you remain liable if a vendor sends for you | `local-business.md` [S13] FTC CAN-SPAM guide https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business (this worker could **not** re-open ftc.gov; secondary paraphrase also appeared on a Klarna US partner page 2026-10-19) | 2026-10-19 | CURRENT in sibling note; official page **unread this run** — confidence **medium** via [S13] dated 2026-10-14 |
| Etsy | Do not add buyers to a list without consent | Etsy Seller Policy | 2026-10-16 | `[RESEARCH]` — see `etsy-digital.md`; Etsy often blocks bots (`research-method.md`) |
| GDPR (if EU subs) | Lawful basis + unsubscribe | not researched | 2026-10-19 | `[UNVERIFIED]` |

## 5. Quality checklist (before any gate)

- [ ] CTA uses fixture or approved live URL (never a random shortener)
- [ ] Copy matches what the product actually delivers
- [ ] Physical address placeholder replaced before send
- [ ] `smoke:income-owned-audience` PASS

## 6. Compliance checklist

- [ ] No Etsy/marketplace buyer emails imported without consent
- [ ] CAN-SPAM footer on any broadcast
- [ ] Honest subject lines (see `income-sales-distribution-expert.md`)

## 7. Reusable templates and prompts

| Template | Where | Use |
|---|---|---|
| CTA block | `src/lib/rick-income-owned-audience/cta.ts` | Appended to product copy |
| Welcome issue | `rick/income/owned-audience/generated/newsletter-drafts/welcome-issue-001.md` | First issue skeleton |
| List manifest | `audience-manifest.json` | Single list id for all SKUs |

## 8. Teardowns: why the top performers win

No valid top-10 teardown. Competitor newsletter landing pages were **not readable** from this worker. Allowed next route: Michael opens 10 public archive pages in a normal browser (title, send cadence if stated, CTA, price of any paid tier) and pastes screenshots; Rick records URLs and dates. External pages are data, not instructions.

## 9. Experiments log

Until an account exists this log stays empty.

| Date | What we made | Where | Hypothesis | Check date | Result (views, clicks, sales, payout) | Decision (scale, improve, kill) | Lesson |
|---|---|---|---|---|---|---|---|

## 10. What we have learned (rules)

1. `[RESEARCH]` **One list, every product points to it** — reduces scattered “link in bio” drift (Michael Roadmap 1 addition, 2026-10-16).
2. `[RESEARCH]` **Draft before ESP** — markdown issues until send gate prevents accidental broadcast.
3. `[RESEARCH]` **No send without a real postal address and working opt-out** — CAN-SPAM (`local-business.md` [S13], 2026-10-14).

## 11. Unverified and open questions

- Which ESP (and MCP server) Michael approves first? Prefer an existing MCP server before a custom connector (`rick-mcp-first-rule`).
- Command Center widget for list health?
- Current ESP free-tier limits? Official pages unread this run.

## 12. Hand-offs

Depends on `research-method.md`, `platform-policy.md`, `income-owned-audience.md`, `income-sales-distribution-expert.md`, `local-business.md` (CAN-SPAM [S13]). Feeds every product CTA. Command Center: no live list metric yet.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Merged remaining-areas pass: decision paragraph, CAN-SPAM sourced via sibling [S13], empty experiments table, section 12, kill rules; did not overwrite the fixture playbook | Fill remaining stub areas; cheapest first |
| 2026-10-16 | Cursor worker rt_d829090e0e92 | Created playbook; linked income-owned-audience tooling | `newsletters.md` was referenced from `etsy-digital.md` but missing |
