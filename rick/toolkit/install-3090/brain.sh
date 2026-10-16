#!/usr/bin/env bash
# rick-brain on the 3090 PC: vLLM (main). Weights are NOT downloaded here: Qwen3 32B (about 65 GB in bf16, or a quantized
# build) and Qwen3 30B-A3B (about 61 GB) need Michael's OK, then `vllm serve` pulls them.
source "$(dirname "$0")/lib.sh"
require_approval; require_gpu; require_uv
new_venv brain 3.12
: "${TORCH_INDEX:?set TORCH_INDEX to the PyTorch CUDA index for this box, e.g. https://download.pytorch.org/whl/cu128}"
pip_install brain --index-url "$TORCH_INDEX" "torch==2.14.0"
pip_install brain "vllm==0.30.0"
say "vLLM's dependency tree includes NVIDIA's proprietary CUDA runtime libraries (cuda-toolkit, cudnn, nccl, nvshmem). They are needed on any NVIDIA box; Michael has been told."
weights_guard "Qwen/Qwen3-32B" 65
license_scan brain
