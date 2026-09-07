#!/usr/bin/env bash
# PROPOSE ONLY — Linux firewall suggestions for Rick (Cyber Stage 1).
# Does not apply rules. Review with Michael before any system change.
set -euo pipefail

RICK_PORT="${RICK_PORT:-3847}"
OLLAMA_PORT="${OLLAMA_PORT:-11434}"

cat <<EOF
=== Rick Cyber Stage 1 — Linux Firewall PROPOSAL ===
RickPort=$RICK_PORT OllamaPort=$OLLAMA_PORT

Detected tooling:
EOF

if command -v ufw >/dev/null 2>&1; then
  echo " - ufw present"
  cat <<EOF

# UFW proposal (DO NOT paste blindly on shared/cloud hosts):
# sudo ufw default deny incoming
# sudo ufw allow out
# # Prefer binding Rick to 127.0.0.1 so no inbound rule is needed.
# # If you must open: only from localhost (ufw cannot easily do loopback-only — prefer bind address).
EOF
elif command -v nft >/dev/null 2>&1; then
  echo " - nftables present"
  cat <<EOF

# nftables proposal sketch:
# table inet rick_filter {
#   chain input {
#     type filter hook input priority 0; policy drop;
#     iif lo accept
#     ct state established,related accept
#     # no public accept for $RICK_PORT / $OLLAMA_PORT
#   }
# }
EOF
else
  echo " - neither ufw nor nft found in PATH — document host firewall separately"
fi

cat <<EOF

Application bind (already in package.json):
  next dev/start --hostname 127.0.0.1 --port $RICK_PORT

Remote access: use Tailscale / WireGuard / SSH tunnel — not raw Internet exposure.

This script made NO system changes.
EOF
