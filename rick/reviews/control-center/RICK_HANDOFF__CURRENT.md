# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-10T22:40:00Z
CURRENT_STAGE=WAITING_SUPERVISOR_THEN_GATE
BRANCH=cursor/rick-backups-4b54
BASE=main
ROADMAP_ITEM=rick-backups
TASK_ID=rt_4de12ba9a145
WORKER_JOB_ID=wj_c6e48221f42a
MERGE_AUTHORIZED=NO
SOURCE=01 Human/Goals.md
ONE_GATE_AT_A_TIME=YES
```

# Current Status

Nightly automatic backup of non-git state implemented on current `main`: Hermes (secrets excluded / key names only), Control Center `app.db`, training dataset. Second copy + 14-day retention + restore verify once. Health shows Last backup.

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

Freeze → Supervisor → publish gate `refs/rick-gates/<id>` with `discord_message_id` null → wait APPROVE. Do not merge from chat.
