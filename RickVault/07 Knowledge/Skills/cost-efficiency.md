---
title: Cost efficiency — cheap adequate runs
type: knowledge
status: IN USE
---

# Cost efficiency

```yaml
area: cost-efficiency
manager: rick_core
owner_model: glm-5.3
status: IN USE
last_verified: 2026-10-16
next_review_due: 2027-01-14
confidence: medium
has_real_results: no
```

## 1. What this is and how it makes money

Keeps Rick’s compute and API spend low while quality stays adequate. Every finished income product gets a ledger line (known USD only; null when unknown). A monthly script proposes concrete savings — no invented totals.

## 2. The playbook (step by step)

1. Route each step with local/Ollama first; cloud premium only when Michael asked or quality requires it (`recommendStepModel` in repo).
2. Split prompts: cache stable prefix, send only the variable tail (`promptCacheAdvice`).
3. Queue heavy/bulk work on Night Shift (`classifyNightBatch`).
4. Prefer registered `pipelineId` templates over one-off scripts (`classifyPipelineReuse`).
5. Prefer free tools (ffmpeg, local TTS, procedural code, SVG) before paid APIs (`suggestFreeTools`).
6. After a gate-ready product: `scripts/rick-cost-efficiency-record.mts`.
7. Monthly: `scripts/rick-cost-efficiency-monthly.mts` → proposals under `%LOCALAPPDATA%\hermes\rick-cost-efficiency\reports\`.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Model pick | `src/lib/rick-cost-efficiency/model-step.ts` | Free | $0 | Uses Phase 11 catalog |
| Ledger | `rick-cost-efficiency-record.mts` | Free | $0 | JSONL under HERMES_HOME |
| Monthly report | `rick-cost-efficiency-monthly.mts` | Free | $0 | Proposals only |
| Health | Control Center Health block | Free | $0 | Read-only summary |

Cost target for the area: minimize cloud API dollars per finished product; track known fees honestly.

## 4. Platform rules (dated)

Internal ops — follow `rick-cost-control` spend gates and Michael Approve for any spend.

## 5. Quality checklist (before any gate)

- [ ] Premium cloud only when requested or quality override documented
- [ ] Ledger line for each finished product (USD null if unknown)
- [ ] Monthly report run at least once per calendar month

## 6. Launch checklist

- [ ] `npm run smoke:rick-cost-efficiency` green
- [ ] Health shows `data-health-rick-cost-efficiency` after first monthly run

## 7. Experiments log

no data yet.

## 8. Teardowns

no data yet.

## 9. Real results

no data yet.

## 10. Rules Rick must follow

- EXTENDS rick-cost-control — do not duplicate spend-gate rules.
- Never invent dollar totals in the ledger or monthly report.

## 11. Open questions

- Should loop doctor nag when monthly report is STALE? (needs loop change)

## Update log

| Date | Who | Change | Why |
|---|---|---|---|
| 2026-10-16 | Cursor worker rt_32818f510584 | Playbook + ledger/monthly tooling + Health | roadmap michael-rick-cost-efficiency-1bed47 |
