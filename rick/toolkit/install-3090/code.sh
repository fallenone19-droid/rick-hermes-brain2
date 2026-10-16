#!/usr/bin/env bash
# rick-code on the 3090 PC: OpenHands SDK (MIT, software-agent-sdk). NOT the openhands-ai app (it needs GPL/LGPL
# libraries). Not wired into worker launching (core loop, RED gate). Read agent-client-protocol's LICENSE first: its PyPI
# metadata has no license.
source "$(dirname "$0")/lib.sh"
require_approval; require_uv
new_venv openhands-sdk 3.12
pip_install openhands-sdk "openhands-sdk==1.50.1" "openhands-tools==1.50.1"
license_scan openhands-sdk
