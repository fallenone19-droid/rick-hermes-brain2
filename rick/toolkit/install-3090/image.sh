#!/usr/bin/env bash
# rick-image on the 3090 PC: FLUX.1 schnell through diffusers (Apache-2.0; the Hugging Face repo is gated: Michael accepts
# the terms once with his own account). About 24 GB of weights: needs Michael's OK.
source "$(dirname "$0")/lib.sh"
require_approval; require_gpu; require_uv
new_venv image 3.12
: "${TORCH_INDEX:?set TORCH_INDEX to the PyTorch CUDA index for this box, e.g. https://download.pytorch.org/whl/cu128}"
pip_install image --index-url "$TORCH_INDEX" "torch==2.14.0"
pip_install image "diffusers==0.40.0" "transformers==5.18.0" "accelerate==1.15.0" "sentencepiece==0.2.2"
weights_guard "black-forest-labs/FLUX.1-schnell" 24
license_scan image
