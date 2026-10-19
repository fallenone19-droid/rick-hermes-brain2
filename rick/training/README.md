# Rick training kit (prepared; not run on a real model yet)

Everything needed to fine-tune a base model on Rick's own scrubbed data, proven end to end on this PC with a tiny throw-away model (no GPU, no rental, no cost). When the dual 3090s arrive the same commands run on a real base model.

## The one command that proves the pipeline (CPU, about 20 seconds)

```bash
~/rick-train-venv/bin/python rick/training/build_data.py --hermes "$HERMES_HOME" --out /tmp/rick-train-data
~/rick-train-venv/bin/python rick/training/train_lora.py --dry-run --data /tmp/rick-train-data --out /tmp/rick-train-out --steps 60 --epochs 6 --batch 4 --max-len 256 --lr 3e-3
```

It prints `TRAIN_STEPS=... LOSS_DROPPED=YES` and `ADAPTER_RELOAD_OK=YES`: the data was built, a LoRA adapter learned something, was saved, loaded again into a fresh copy of the base model and changed its answers. The tiny model is random on purpose; its adapter is never used for anything.

## What each file does

| File | What it is |
|---|---|
| `build_data.py` | reads the scrubbed examples and the Inspector's history; writes `sft.jsonl` (good work, judged by the real work and long enough), `prefs.jsonl` (a good plan against a not-good plan of the same kind of job), `critique_fix.jsonl` (the Inspector's critique of a failed try and the final plan that passed) and `data-report.json`. Any line that still looks like a secret or a private path is NOT written. |
| `train_lora.py` | LoRA fine-tune (4-bit QLoRA with `--qlora` on a GPU); optional preference loss (`--dpo-weight`); saves the adapter and `run.json`. A real run refuses a base model that is not in `BASE-MODELS.json` with an MIT / Apache-2.0 / BSD / ISC license. |
| `BASE-MODELS.json` | the allowed base models and the license each was read as (from the Hugging Face model pages, 2026-10-19), including the DeepSeek-R1-Distill family (MIT) and Qwen2.5-Coder / Qwen3 (Apache-2.0). Re-check before downloading. |
| `requirements.txt` | what was installed to prove it. |

## Keep only versions that beat the test set

A trained adapter is only a candidate. It is kept only if it scores higher than the starting model on the fixed test set (`scripts/rick-eval-set.mts compare`). Nothing in this folder decides that on its own.

## Not done yet (waiting for the 3090s)

- No real base model has been downloaded or trained (no GPU on this PC).
- The QLoRA path (4-bit) is written but could not run here: it needs a CUDA GPU. Run a short real run first on the 3090s.
- The training data is thin today: see `TRAINING DATA HEALTH.md` (run `npx tsx scripts/rick-training-data-health.mts`).
