# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-10T22:35:00Z
CURRENT_STAGE=IMPLEMENTING
BRANCH=cursor/rick-backups-4b54
BASE=main
ROADMAP_ITEM=rick-backups
TASK_ID=rt_4de12ba9a145
MERGE_AUTHORIZED=NO
SOURCE=01 Human/Goals.md
```

# Current Status

Nightly automatic backup of non-git state implemented: Hermes (secrets excluded / key names only), Control Center `app.db`, training dataset. Second copy + 14-day retention + restore verify once. Health shows Last backup.

# Scope

1. `src/lib/rick-nightly-backup/` — runner, paths, types
2. `scripts/rick-nightly-backup.ts` + `.ps1` (+ CC twin) — CLI + DAILY@02:30 schtasks
3. `control-center/lib/nightly-backup-status.js` + Health kv row
4. `scripts/sync-hermes.ps1` packaging
5. Smoke + Health tests

# Commands Michael Must Run (after land + sync)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\hermes\scripts\rick-nightly-backup.ps1" -InstallSchedule
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\hermes\scripts\rick-nightly-backup.ps1" -Once
```

# Next Exact Action

Freeze → Supervisor → publish gate `refs/rick-gates/<id>` with `discord_message_id` null → wait APPROVE.
