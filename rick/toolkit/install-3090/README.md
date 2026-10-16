# Install scripts for the 3090 PC (reviewed by the checker before use)

One script per group. Nothing here has been run on a GPU yet.

| Script | What it sets up | Weights | Notes |
|---|---|---|---|
| `brain.sh` | vLLM 0.30.0 (Apache-2.0) in `venvs/brain` | Qwen3 32B / 30B-A3B, about 60 GB: Michael's OK | NVIDIA CUDA runtime libraries come with it (proprietary, unavoidable on NVIDIA) |
| `train.sh` | TRL + PEFT + bitsandbytes (Apache-2.0 / MIT) in `venvs/train` | none | replaces Unsloth and Axolotl, which need LGPL libraries |
| `code.sh` | OpenHands SDK 1.50.1 (MIT) in `venvs/openhands-sdk` | Qwen3-Coder 30B-A3B, about 60 GB: Michael's OK | not the openhands-ai app (GPL/LGPL deps); not wired into worker launching |
| `image.sh` | diffusers for FLUX.1 schnell in `venvs/image` | about 24 GB: Michael's OK; gated repo | |
| `video.sh` | venv for the rick-studio wan-clip service | tens of GB: Michael's OK | package pins for wan-clip are chosen at install time |
| (none) | rick-voice | | Kokoro and Chatterbox are both license-blocked; no script until Michael decides |
| (none) | rick-music (ACE-Step) | | its runner and pins are written on the 3090 PC after the scan |

Rules every script follows (`lib.sh`):
- `--dry-run` prints the plan and installs nothing. Without `--approved-by-checker` a real run is refused.
- Pinned versions only (a bare package name is refused). Versions are at least 14 days old (resolved on 2026-10-16).
- Weights over 5 GB are refused without `--michael-ok-weights`.
- The last step is `license_scan.py` over the new venv: any copyleft / non-commercial package stops the install with a non-zero exit, and the engine must stay off.
- `TORCH_INDEX` (the PyTorch CUDA index for that box) must be set explicitly: it is not guessed.

Try the plan anywhere: `bash rick/toolkit/install-3090/brain.sh --dry-run`.
