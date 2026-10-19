---
title: Mobile apps (after the game slice; accounts gated)
type: knowledge
status: DRAFT
written_by: Cursor worker (skills-remaining-areas)
roadmap_item: michael-skills-remaining-areas-429dea
task_id: rt_86e806e78208
---

# Mobile apps (utility / small iOS-Android)

**Decision:** **wait for the game slice** in `mobile-games.md`. Do not open a second store listing, do not pay a second developer fee, do not publish. If an app ships later, pick a **narrow tool** that reuses Rick work (the SaaS approval-ledger idea is web-first in `saas.md`; mobile is a client, not a new product). Confidence: **low**. Method: [`research-method.md`](research-method.md).

```yaml
area: mobile-apps
manager: agent_forge
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-19
next_review_due: 2027-01-17
confidence: low
has_real_results: no
```

## 1. What this is and how it makes money

**What we make:** a small utility (one job). **Who pays:** a user via paid download or subscription IAP.

**Profit per sale:** same **[STALE]** store math as `mobile-games.md` §1 ($0.99 → $0.70 on the 2012 Apple matrix; Playtika 2024 10-Q still cites 30% third-party fees). Subscription prices are **UNSOURCED** (no competitor page opened). Hosting for a backend would stack on the SaaS estimates in `saas.md` (already labelled estimates; Stripe unread).

**Opportunity-pool context:** `rick_built_tool_licensing` ranked composite **6.0** (rank 7) and `browser_extensions` **5.6** (rank 8) — **heuristics**, not demand (`income-opportunity-pool.md`, 2026-10-15). Do not treat those scores as “apps will sell.”

**Kill rules (proposed):**
- Kill a utility that needs a backend before one local-only version exists (reason: hosting is a spend gate; local proves the job).
- Kill if the same job is already a website we can bill in `websites.md` / `saas.md` without store fees.
- Same kids/privacy kill as games.

## 2. The playbook (step by step)

1. Finish `mobile-games.md` slice so store listing muscle exists once.
2. Write a one-page spec: job to be done, local-only v1, what data never leaves the phone.
3. Prefer existing MCP or OS APIs over a custom connector.
4. Prototype on desktop/simulator. Done = tests that fail on a stub.
5. Store submit only after Michael Approve + verified privacy labels (`platform-policy.md`).

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Build | Cursor | Existing | $0 | Log provider |
| Backend | none in v1 | — | $0 | |
| Store | Apple/Google | Paid | Gate | Amounts unverified this run |

Cost target until submit: **$0**. Shared developer accounts with games if Michael ever buys them (do not duplicate fees).

## 4. Platform rules (dated)

Use the same Apple / Google rows as `mobile-games.md` §4 and `platform-policy.md` (privacy nutrition label; Data safety form). This worker could not open developer.apple.com or support.google.com (2026-10-19).

## 5. Quality checklist (before any gate)

- [ ] Does one job a stranger would pay for
- [ ] Works offline for the core path
- [ ] Privacy labels match code
- [ ] No GPL in the sold binary
- [ ] Screenshots are the real app

## 6. Compliance checklist

- [ ] Data map; no hidden SDK
- [ ] Secret-scan
- [ ] License record for libraries
- [ ] IAP restore if paid features exist
- [ ] Accessibility basics (Dynamic Type / content descriptions) — **UNVERIFIED** bar; list as open until we read current store examples

## 7. Reusable templates and prompts

- **Job story:** “When I [situation], I want [action], so I can [outcome].”
- **Privacy draft:** data collected, not collected, reason, deletion.

## 8. Teardowns: why the top performers win

None. App Store search unread. Next: Michael screenshots of 10 utilities in the chosen job (price, IAP, first screenshot, 1-star complaint themes).

## 9. Experiments log

| Date | What we made | Where | Hypothesis | Check date | Result (views, clicks, sales, payout) | Decision (scale, improve, kill) | Lesson |
|---|---|---|---|---|---|---|---|

## 10. What we have learned (rules)

1. `[RESEARCH]` Store accounts are spending gates; share them with games (`mobile-games.md`, 2026-10-19).
2. `[RESEARCH]` Pool scores for apps are heuristics (`income-opportunity-pool.md`, 2026-10-15).
3. `[RESEARCH]` Prefer web SaaS validation (`saas.md`) before a native client.

## 11. Unverified and open questions

1. Current developer fees (same gap as games).
2. Whether Flutter/React Native licenses in the tree are allowed (check per package before use).
3. Exact first utility — not chosen; do not invent a niche ranking without teardowns.

## 12. Hand-offs

Depends on `mobile-games.md`, `saas.md`, `platform-policy.md`, `research-method.md`, `asset-library.md`. Later `income-mobile-apps` / `income-apps-games-store-expert`. Command Center: no app-store adapter (`market-analysis.md`).

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Created playbook; defer to game slice; no publish | Remaining stub list |
