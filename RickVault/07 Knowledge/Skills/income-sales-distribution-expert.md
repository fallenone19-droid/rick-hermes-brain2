---
title: Income — sales & distribution (expert level)
type: knowledge
status: IN USE
written_by: Cursor worker (michael-rick-research-marketing-excellence-b9cbcf)
roadmap_item: michael-rick-research-marketing-excellence-b9cbcf
task_id: rt_1741a77763a0
---

# Income — sales & distribution (expert)

```yaml
area: income-sales-distribution-expert
manager: agent_scout
owner_model: glm-5.3
status: IN USE
last_verified: 2026-10-16
next_review_due: 2027-01-14
confidence: medium
has_real_results: no
```

## 1. What this is and how it makes money

**What this is:** how Rick researches markets, positions offers, and distributes them honestly across every income stream (Etsy, KDP, video, digital products, local web). **Who pays:** buyers on each platform; local clients for services.

**Money model:** distribution quality (hooks, titles, thumbnails, cadence, pricing visibility) drives views → clicks → sales. No invented conversion rates until the results loop has real posts/listings (`has_real_results: no`).

## 2. The playbook (step by step)

1. **Research method** — follow `research-method.md` (sources, dates, two sources for money claims, `[STALE]` after 90 days on platform topics).
2. **Competitor teardown** — `scripts/rick-research-marketing-teardown-init.mts --niche-id <slug> ...`; fill 10 public performers per `research-method.md` §4; derive templates in section 7 of the area note (etsy-digital, video-editing, etc.).
3. **Platform marketing playbook** — one living file per platform under `%LOCALAPPDATA%\hermes\rick-research-marketing-excellence\playbooks\` (seeded from repo on first radar run). Refresh when `platform-policy.md` rows go STALE.
4. **Weekly trend radar** — half-page for Michael: `scripts/rick-research-marketing-trend-radar.mts` (ships **OFF** until `RICK_RESEARCH_MARKETING_TREND_RADAR_ENABLED=1`). Format: *What changed*, *Why it matters*, *One cheap try*; every item sourced.
5. **Publish** — always behind Michael's gate; honest claims only (no fake reviews, bots, bought views, misleading stats).
6. **Results loop** (after first real posts/listings) — `scripts/rick-research-marketing-record-post.mts` per post; weekly `scripts/rick-research-marketing-scorecard.mts`. Bar: beat own **previous month's median views** (conversion when available). Lessons as `[RESULT]` rules in section 10.
7. **Quality regression** — `rick-evals` listings/video_scripts/research areas before model or copy pipeline changes.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Teardown scaffold | `rick-research-marketing-teardown-init.mts` | Free | $0 | JSON under HERMES_HOME |
| Trend radar | `rick-research-marketing-trend-radar.mts` | Free | $0 | Fixture until enabled + research-filled |
| Post metrics | `rick-research-marketing-record-post.mts` | Free | $0 | JSONL ledger |
| Scorecard | `rick-research-marketing-scorecard.mts` | Free | $0 | Health + monthly median bar |
| Playbooks | bundled `.md` in `src/lib/rick-research-marketing-excellence/playbooks.ts` | Free | $0 | Copied once to Hermes |
| Paid SEO/ads APIs | any | Paid | Gate | Spending gate only |

Cost target: $0/week for method + templates phase (Michael research budget in `research-method.md` §7).

## 4. Platform rules (dated)

Use `platform-policy.md` and `rick-platform-policy-watch` — do not duplicate rows here. Re-check Etsy, YouTube, TikTok, KDP, FTC disclosure rows before changing distribution tactics.

## 5. Quality checklist (before any gate)

- [ ] Teardown or trend item has two independent sources for money-dependent claims
- [ ] Facts vs opinions labelled; nothing `[STALE]` relied on
- [ ] Title/thumbnail/hook match the listing/video truthfully
- [ ] `rick-evals` relevant area PASS
- [ ] Trademark/originality per area note (etsy-digital, amazon-kdp, etc.)

## 6. Compliance checklist

Honest marketing only; platform ToS; FTC affiliate/sponsored disclosure; CAN-SPAM for email; no impersonation or copied competitor assets (patterns only).

## 7. Reusable templates and prompts

| Template | Where | Use |
|---|---|---|
| 10-slot teardown JSON | `hermes/.../teardowns/<niche>.json` | Top-10 competitor fields from research-method §4 |
| Platform playbooks | `hermes/.../playbooks/<platform>.md` | Living distribution SOP per channel |
| Trend radar week file | `hermes/.../trend-radar/<week>.md` | Michael weekly radar |
| Post metric line | `post-metrics.jsonl` | Views/sales + lesson for scorecard |

## 8. Teardowns: why the top performers win

No new niche teardown in this task — use existing `etsy-digital.md` §8 and init new niches via teardown script. Pattern: title formula + visual proof + bundle ladder from visible high performers (not copied work).

## 9. Real results

no data yet — results loop starts with first gated posts/listings.

## 10. What we have learned (rules)

- **Two sources before spend or publish on market claims.** `[RESEARCH]` from `research-method.md` (checked 2026-10-16, confidence: high).
- **Templates come from teardowns, not guesses.** `[RESEARCH]` (research-method.md §4, 2026-10-16).
- **Beat last month's median views before claiming distribution improvement.** `[RESEARCH]` (Michael roadmap rick-research-marketing-excellence, 2026-10-16).

## 11. Unverified and open questions

- Loop doctor nag when trend radar STALE? (needs loop change)
- Wire scorecard median to Command Center income dashboard? (future CC task)

## Update log

| Date | Who | Change | Why |
|---|---|---|---|
| 2026-10-16 | Cursor worker rt_1741a77763a0 | Initial expert playbook + tooling hooks | roadmap michael-rick-research-marketing-excellence-b9cbcf |
