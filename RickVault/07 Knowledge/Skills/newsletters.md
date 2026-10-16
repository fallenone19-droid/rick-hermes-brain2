---
title: Newsletters & owned email list
type: knowledge
status: DRAFT
written_by: Cursor worker (michael-income-owned-audience-2caff8)
roadmap_item: michael-income-owned-audience-2caff8
task_id: rt_d829090e0e92
---

# Newsletters & owned email list

```yaml
area: newsletters
manager: agent_marketer
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-16
next_review_due: 2027-01-14
confidence: medium
has_real_results: no
```

## 1. What this is and how it makes money

**What we make:** an owned email list and optional newsletter issues that point buyers to Rick-built products (Etsy, KDP, digital, video). **Who pays:** same buyers as each channel; the list improves repeat sales and launch reach without relying on platform algorithms.

**Money model:** `[ESTIMATE]` list conversion is unknown until real posts and sends exist (`has_real_results: no`). No invented open rates.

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
| CAN-SPAM (US) | Real sender, physical address, honest subject, opt-out | FTC CAN-SPAM guide | 2026-10-16 | `[RESEARCH]` |
| Etsy | Do not add buyers to a list without consent | Etsy Seller Policy | 2026-10-16 | `[RESEARCH]` — see `etsy-digital.md` |
| GDPR (if EU subs) | Lawful basis + unsubscribe | not researched | 2026-10-16 | `[UNVERIFIED]` |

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

## 8. Teardowns

no data yet — study creator newsletters in your niche via `research-method.md` when a wedge is chosen.

## 9. Experiments log

no data yet.

## 10. What we have learned (rules)

1. `[RESEARCH]` **One list, every product points to it** — reduces scattered “link in bio” drift (Michael Roadmap 1 addition, 2026-10-16).
2. `[RESEARCH]` **Draft before ESP** — markdown issues until send gate prevents accidental broadcast.

## 11. Unverified and open questions

- Which ESP (and MCP server) Michael approves first?
- Command Center widget for list health?

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-16 | Cursor worker rt_d829090e0e92 | Created playbook; linked income-owned-audience tooling | `newsletters.md` was referenced from `etsy-digital.md` but missing |
