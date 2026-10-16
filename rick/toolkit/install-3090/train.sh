#!/usr/bin/env bash
# rick-train on the 3090 PC: TRL + PEFT (Apache-2.0). Unsloth and Axolotl are NOT installed: their pip packages need
# LGPL libraries (unsloth_zoo, axolotl-contribs-lgpl).
source "$(dirname "$0")/lib.sh"
require_approval; require_gpu; require_uv
new_venv train 3.12
: "${TORCH_INDEX:?set TORCH_INDEX to the PyTorch CUDA index for this box, e.g. https://download.pytorch.org/whl/cu128}"
pip_install train --index-url "$TORCH_INDEX" "torch==2.14.0"
pip_install train "trl==1.14.1" "peft==0.21.2" "accelerate==1.15.0" "bitsandbytes==0.50.2" "datasets==5.0.1" "transformers==5.18.0"
license_scan train
