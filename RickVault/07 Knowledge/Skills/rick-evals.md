---
title: Rick evals — fixed test sets
type: knowledge
status: IN USE
---

# Rick evals

```yaml
area: rick-evals
manager: rick_core
owner_model: glm-5.3
status: IN USE
last_verified: 2026-10-16
next_review_due: 2027-01-14
confidence: medium
has_real_results: no
```

## 1. What this is and how it makes money

Fixed regression suites (code, books, listings, video scripts, research) graded the same way every run. Protects quality when swapping models or lanes; scores surface on Control Center **Health**.

## 2. The playbook (step by step)

1. Run `scripts/rick-evals-run.mts` (or `npm run rick-evals:run`).
2. Before changing the active model, run `scripts/rick-evals-before-model-switch.mts --model <id> --run --apply`.
3. Read overall and per-area scores on Health; re-run if STALE (>7 days) or FAIL.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Run suite | `rick-evals-run.mts` | Free | $0 | Deterministic rubric, no API |
| Model gate | `rick-evals-before-model-switch.mts` | Free | $0 | Uses latest.json + active-model.json |

## 4. Platform rules (dated)

Not a marketplace area — N/A.

## 5. Quality checklist (before any gate)

- [ ] All five areas PASS on golden fixtures
- [ ] `latest.json` younger than 7 days before model switch
- [ ] Fixture set version bumped when cases change

## 6. Launch checklist

- [ ] Health shows eval block with data-health-rick-evals
- [ ] Smoke `npm run smoke:rick-evals` green in CI

## 7. Experiments log

no data yet — evals are regression-only until live model runs are wired.

## 8. Teardowns

no data yet.

## 9. Real results

no data yet.

## 10. Rules Rick must follow

- Never skip evals before switching models (Michael roadmap 2026-10-13).
- Do not edit golden fixtures without bumping `fixtureSetVersion`.

## 11. Open questions

- Should loop doctor nag when evals are STALE? (needs loop change)

## Update log

| Date | Who | Change | Why |
|---|---|---|---|
| 2026-10-16 | Cursor worker michael-rick-evals-25d6ef | Initial playbook + tooling | Roadmap 1 evals item |
