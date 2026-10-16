---
title: Off-site encrypted backup and PC rebuild
type: knowledge
status: IN USE
last_verified: 2026-10-16
---

# Off-site encrypted backup

```yaml
area: offsite-backup
manager: Rick worker / Michael
owner_model: glm-5.3
status: IN USE
last_verified: 2026-10-16
next_review_due: 2027-01-14
confidence: medium
has_real_results: no
```

## 1. What this is and how it makes money

Protects Rick's non-git state (Hermes, Control Center DB, training JSON) so a lost PC does not stop income work. Not a revenue stream — risk reduction for Phase 0–9 execution.

## 2. The playbook (step by step)

1. Run nightly backup daily (`rick-nightly-backup.ps1`).
2. Enable off-site (`RICK_OFFSITE_BACKUP_ENABLED=1`, passphrase, non-OneDrive root).
3. Run `rick-offsite-backup.ps1 -Once`; copy `.rickoffsite` to USB/cloud manually.
4. Quarterly: decrypt inspect + document date in session notes.
5. New PC: follow `rick/REBUILD-RICK-NEW-PC-RUNBOOK.md`.

(source: repo `rick/offsite-backup/README.md`, checked 2026-10-16) CONFIRMED

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost | Notes |
|---|---|---|---|---|
| Local nightly | `rick-nightly-backup` | Free | $0 | 14-day retention |
| Encrypt | Node AES-256-GCM + scrypt | Free | $0 | Passphrase in password manager |
| Off-site store | USB / your cloud upload | Free–paid | $0–low | No auto-upload in v1 |

## 4. Platform rules (dated)

| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| OneDrive | Sync mirror ≠ backup | Goals.md / Roadmap 1 additions | 2026-10-16 | CURRENT |
| Microsoft | DPAPI for Android release material stays in nightly path | nightly backup code | 2026-10-16 | CURRENT |

## 5. Quality checklist (before any gate)

- [ ] Nightly backup PASS with restore drill PASS
- [ ] Off-site archive decrypts on drill machine
- [ ] No `.env` secret values inside archive (only `ENV_KEY_NAMES.txt`)
- [ ] Archive stored outside OneDrive sync folder

## 6. Launch checklist

N/A — infrastructure, not a product listing.

## 7. Experiments log

no data yet — waiting for first quarterly drill on Michael's PC.

## 8. Teardowns

no data yet.

## 9. Real results

no data yet.

## 10. Hard rules

- Never treat OneDrive Desktop `RickBackups` as off-site recovery.
- Never log passphrase or `.env` values.
- Never auto-upload backups to third parties without a spending/human gate.

## 11. Open questions

- Should v2 add rclone to a Michael-owned bucket (gate required)?

## 12. Update log

| Date | Who | Change | Why |
|---|---|---|---|
| 2026-10-16 | Cursor worker rt_ab8c8d129b7f | Initial note + tooling | Roadmap michael-rick-offsite-backup-4fb022 |
