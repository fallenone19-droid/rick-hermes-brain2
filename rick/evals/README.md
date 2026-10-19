# Rick evals (fixed test sets)

Deterministic regression suites for Rick quality by area:

| Area | What the rubric checks |
|------|-------------------------|
| `code` | Three-line spec (Goal / Constraints / Done when), no secret patterns |
| `books` | Chapter brief structure and word target |
| `listings` | Buyer deterministic rubric (same as supervisor buyer review) |
| `video_scripts` | Hook, sections/timestamps, CTA |
| `research` | Source line, confidence label, no invented stats |

Golden candidates live in `src/lib/rick-evals/fixtures.ts`. Bump `manifest.json` and `RICK_EVALS_FIXTURE_SET_VERSION` when cases change.

## Run

```powershell
cd Desktop\rick-hermes-brain
npx tsx scripts/rick-evals-run.mts
```

Writes `%LOCALAPPDATA%\hermes\rick-evals\latest.json`. Control Center **Health** reads that file.

## Before switching models

```powershell
npx tsx scripts/rick-evals-before-model-switch.mts --model kimi-k2.7-code --run --apply
```

`--run` re-runs evals when missing or failed. `--apply` records `active-model.json` after the gate passes.

Ships **ON** for local runs; nothing in the loop schedules this automatically yet (see PR **Needs a loop change** if you want doctor to nag).

## Real-jobs test set (for scoring trained models)

`scripts/rick-eval-set.mts` keeps a second, fixed set built from real graded jobs (`real-jobs-v1`; its hash is pinned in `real-jobs-manifest.json`, the cases live outside the repo because they come from private, scrubbed work). It is what every trained version is scored against; see `rick/training/README.md`.

