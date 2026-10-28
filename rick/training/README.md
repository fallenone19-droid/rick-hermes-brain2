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
| `build_data.py` | DRY-RUN ONLY (it reads Claude Code / Cursor work and the Inspector's critiques, which may not be trained on; it never stamps, so a real run refuses its output). Reads the scrubbed examples and the Inspector's history; writes `sft.jsonl` (good work, judged by the real work and long enough), `prefs.jsonl` (CONTRAST pairs: a good plan against a poor plan of the same kind of job but a different task; they teach what good looks like, not a fix of the same attempt, so the preference loss is off unless you ask for it), `critique_fix.jsonl` (the real fail-then-pass data as chat messages: the Inspector's critique of a failed try -> the plan that passed; used with `--critique-fix`) and `data-report.json`. It stops with an error when the dataset folder is missing or nothing is usable, and it leaves out the cases of the frozen test set. Any line that still looks like a secret or a private path is NOT written. |
| `train_lora.py` | LoRA fine-tune (4-bit QLoRA with `--qlora` on a GPU); only the answer is learned (the prompt is masked); optional `--critique-fix` examples and preference loss (`--dpo-weight`); an example with no answer left after cutting to `--max-len` is skipped and counted, and a non-finite loss stops the run; saves the adapter and `run.json`. A real run refuses a base model that is not in `BASE-MODELS.json` with an MIT / Apache-2.0 / BSD / ISC license. |
| `BASE-MODELS.json` | the allowed base models and the license each was read as (from the Hugging Face model pages, 2026-10-19), including the DeepSeek-R1-Distill family (MIT) and Qwen2.5-Coder / Qwen3 (Apache-2.0). Added 2026-10-26 after the 3090 bake-off (all Apache-2.0): GPT-OSS-20B (rick-brain-v1's base for now), Qwen3.6-35B-A3B (planned upgrade with a second 3090), Gemma 4 26B-A4B (allowed) and Qwen3.8-27B (allowed, not recommended: slow). Re-check before downloading. |
| `provenance.py` | the provenance gate (data rules of 2026-10-26). An example passes only when every part has a source tag from the allowlist (local-open-model, michael-own, objective-test-result, permissive-dataset), none of its text, tool results included, repeats an 8-word run from the repo's own prose (comments, docstrings, markdown, commit messages; hashes only), every tool result is JSON data, and nothing looks like a secret. `python provenance.py blocklist --repo <dir> --out <file>` builds the blocklist. A real `train_lora.py` run reads only a folder the gate stamped (`provenance.json` with the sha256 of `sft.jsonl` and of the blocklist used); the stamp is an integrity check, not a signature (anyone with file access could write one by hand), and a real run also refuses `--critique-fix` and `--dpo-weight` because those two files are never gated; an edited file or a folder from `build_data.py` is refused (exit 3, `TRAIN_REFUSED`). |
| `tooluse_data.py` | turns passing tool-use trajectories (coding sandbox and App Test Lab practice loops on the 3090) into a stamped training folder through that gate: `python tooluse_data.py --trajectories a.jsonl --blocklist bl.txt --out dir`. The input is the 3090 loops' own line format (`messages`, `sources`, `status`); the local workers' mini-swe-agent `trajectory.json` is not converted (no tool role, no source tags). `train_lora.py` learns one row per assistant turn (tool calls shown as JSON, tool results as context), everything before the turn masked. |
| `requirements.txt` | what was installed to prove it. |

## The fixed test set, and keeping only versions that beat it

`scripts/rick-eval-set.mts` freezes 19 real Rick jobs (plan, research, code, product; gold = work an inspector gave an A, with a bad example of the same kind of job and the Inspector's critique where there is one) with a hash. Its cases are HELD OUT of the training data (`build_data.py` skips them), so a trained model is never scored on what it learned from.

```bash
npx tsx scripts/rick-eval-set.mts check                                  # the stored set still matches its hash and the repo manifest
npx tsx scripts/rick-eval-set.mts run --model <start model>              # score the starting model once (Ollama or --via-hermes)
npx tsx scripts/rick-eval-set.mts run --model <trained model>            # score the trained one the same way
npx tsx scripts/rick-eval-set.mts compare <start.json> <trained.json>    # KEEP or DISCARD (exit 0 = keep)
```

A trained adapter is only a candidate: it is kept only if it beats the start on the SAME frozen set by 2 points without losing more than 5 points in any kind of job. The score is a deterministic proxy (the answer exists, has the gold's kind of structure, covers its key words, holds nothing private, is closer to the gold than to the bad example); the Inspector's rubric can be added as a second grader later.

## Not done yet (waiting for the 3090s)

- No real base model has been downloaded or trained (no GPU on this PC).
- The QLoRA path (4-bit) is written but could not run here: it needs a CUDA GPU. Run a short real run first on the 3090s.
- The training data is thin today: see `TRAINING DATA HEALTH.md` (run `npx tsx scripts/rick-training-data-health.mts`).
