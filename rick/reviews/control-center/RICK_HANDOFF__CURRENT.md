# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
UPDATED_AT=2026-10-08T22:10:00Z
CURRENT_STAGE=COMBINED_DESKTOP_GUARD_SYNCED_RUNTIME_FREEZE
BRANCH=cursor/desktop-git-guard-synced-runtime-4b54
BASE=main
SUPERSEDED_PRS=437,438 REUSE_FORBIDDEN
COMBINES=PR437_desktop-not-git + PR438_synced-runtime-build-id
POST_LAND_VIA=CLOUD_LAND_AUTO_SYNC_WAIT
MICHAEL_SYNC_HERMES_DESKTOP=FORBIDDEN
```

# Scope (one PR)

1. Fail-closed: Desktop path never used as git repo (`/mnt/c/.../Desktop/rick-hermes-brain` DESTINATION_ONLY).
2. Electron Control Center prefers Desktop synced runtime; refuse packaged regression over sync; refresh installed Electron payload on sync; visible `vX.Y.Z @ <commit>`.

# Superseded

- PR437 `cursor/desktop-not-git-repo-guard-4b54` — SUPERSEDED / REUSE_FORBIDDEN
- PR438 `cursor/cc-desktop-synced-runtime-4b54` — SUPERSEDED / REUSE_FORBIDDEN

# Post-land

No manual post-land paste. No Desktop `sync-hermes.ps1` instruction.
Land via Discord APPROVE → authorized merge → PR435 cloud-land wait auto-sync
(bootstrapper / post-approve auto-sync). If auto-sync does not fire, diagnose
from wake receipt (not by telling Michael to sync from Desktop).

# Next Exact Action

Freeze COMPLETE → Supervisor → mint gate → Discord live-dispatch → APPROVE → land.
