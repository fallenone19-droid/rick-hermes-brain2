# Phase 1 — Obsidian brain audit

**Date:** 2026-09-06  
**Canon:** `rick/LOCKED-PLAN.md` § PHASE 1  
**Probe:** `npx tsx scripts/phase1-capability-audit.ts` · `npm run audit:phase1`  
**Smokes:** `npm run smoke:phase1`  
**Decision:** Phase 10 **not started** — foundation audits only.

## Verdict

**Phase 1 Obsidian structure is present and smoke-green in the repo.**  
Hard automated GAPs: **none**. Live Cloud↔Local sync remains Michael-driven (PARTIAL by design).

| Status | Count |
|--------|------:|
| PASS | 16 |
| PARTIAL | 2 |
| GAP | 0 |

## Checklist (LOCKED-PLAN Phase 1)

| # | Ask | Result | Evidence |
|---|-----|--------|----------|
| 1 | Vault root resolution | **PASS** | `./vault` default; `RICK_VAULT_PATH` override |
| 2 | Top-level roots (RICK/BOOKS/VIDEOS/CODING/ETSY/BUSINESS/AI_LAB) | **PASS** | All present |
| 3 | Full LOCKED-PLAN directory tree | **PASS** | 47 required dirs on disk + in `VAULT_DIRECTORIES` |
| 4 | Canonical Core/User notes | **PASS** | ACTIVE-PHASE, Current-Objective, Authority, VAULT-SYNC, Preferences |
| 5 | Retrieval (active phase / prefs / authority) | **PASS** | `smoke:phase1` + audit reads |
| 6 | `vault_list` / `vault_read` API | **PASS** | Core list + note read |
| 7 | Write deny without approval | **PASS** | `ok:false` when `approved=false` |
| 8 | Write apply with approval | **PASS** | overwrite to `RICK/Logs/p1-capability-audit.md` |
| 9 | Path safety | **PASS** | `..` traversal rejected |
| 10 | Sync contract docs | **PASS** | `rick/VAULT-SYNC.md` + vault Core copy |
| 11 | Local init script | **PASS** | `scripts/init-obsidian-vault.ps1` |
| 12 | Obsidian skill | **PASS** | `.hermes/skills/obsidian-vault` |
| 13 | Template folders (Decisions/Projects/Memory) | **PASS** | seeded |
| 14 | Shared state surfaces (not just notes) | **PASS** | ACTIVE-PHASE + Tasks/ + Decisions/ |
| 15 | WEBSITES root | **PARTIAL** | Extra vs original Phase 1 tree (Phase 7 scaffold) — OK |
| 16 | Cloud Rick ↔ Local Rick live sync | **PARTIAL** | Schema + path + pull-sync + init; **not** a bi-di daemon |

## Automated evidence

```text
npm run smoke:phase1              → PASS
npx tsx scripts/phase1-capability-audit.ts → PASS 16 / PARTIAL 2 / GAP 0
```

## PARTIAL meaning (not failures)

1. **WEBSITES/** — added for Phase 7; not in the original LOCKED-PLAN Phase 1 ascii tree.  
2. **Live sync** — same contract as Phase 0: Michael `pull-sync` + shared schema / `RICK_VAULT_PATH`, not an always-on daemon.

## Live gates still on Michael

1. Open/init local RickVault with this schema (`init-obsidian-vault.ps1`)  
2. Pull-sync git brain on Windows  
3. Ask Rick retrieval questions against the local vault  

## Next

When Michael accepts Phase 0 + Phase 1 foundation audits → audit **Phase 2 Research** the same way.  
**Do not** start Phase 10 until ordered foundation audits are accepted.
