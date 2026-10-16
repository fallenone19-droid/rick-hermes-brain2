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
has_real_results: no   # no real model has been scored yet; run it
```

## 1. What this is and how it makes money

Fixed tasks (code, books, listings, video scripts, research) given to a MODEL and graded on what it actually wrote, the same way every run. Code is graded by running it against hidden tests; listings go through the real buyer review; research must stay inside the notes it was given. Protects quality when swapping models; the model's score surfaces on Control Center **Health**. (Rebuilt 2026-10-16: the first version graded its own sample answers and scored 100 for any model, audit grade D.)

## 2. The playbook (step by step)

1. Score a model: `npx tsx scripts/rick-evals-run.mts --model <id>` (Ollama; `--host https://ollama.com` with OLLAMA_API_KEY in the environment for cloud). `--self-test` only proves the graders can tell good from bad.
2. Before changing the active model, the TARGET model needs its own fresh passing run, no area under 60, and not more than 5 points under the active model: `scripts/rick-evals-before-model-switch.mts --model <id> [--apply]`. (Nothing else blocks a config change yet; that wiring is a separate loop task.)
3. Read overall and per-area scores on Health; re-run if STALE (>7 days) or FAIL.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Run suite | `rick-evals-run.mts --model <id>` | Free (local) or the Ollama plan | about 6 short model calls | Graders are deterministic; the model call is the only cost |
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
