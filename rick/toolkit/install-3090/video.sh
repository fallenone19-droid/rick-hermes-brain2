#!/usr/bin/env bash
# rick-video on the 3090 PC: the rick-studio services/wan-clip service (Wan 2.2 main, Mochi 1 fallback, both Apache-2.0).
# This script only checks the service's own requirements; the weights (tens of GB) need Michael's OK.
source "$(dirname "$0")/lib.sh"
require_approval; require_gpu; require_uv
: "${WAN_CLIP_DIR:?set WAN_CLIP_DIR to the rick-studio services/wan-clip folder}"
new_venv video 3.12
pip_install video --index-url "${TORCH_INDEX:?set TORCH_INDEX to the PyTorch CUDA index for this box}" "torch==2.14.0"
say "next: pin the packages in $WAN_CLIP_DIR/requirements.txt to exact versions, install them into the 'video' venv, then run the scan"
weights_guard "Wan-AI/Wan2.2-T2V-A14B" 60
license_scan video
