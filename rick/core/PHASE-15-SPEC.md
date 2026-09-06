# Phase 15 — Rick Command Center (SPEC)

**Status:** IMPLEMENTED (fixture dashboard) — graded in `PHASE-15-AUDIT.md` (24P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md` § PHASE 15  
**Depends on:** Phase 14 Learn from results  
**Code:** `src/lib/rick-command/` · tools on Rick core · `/command` dashboard · `npm run smoke:phase15` · `npm run audit:phase15`

## Goal

**Dashboard:** active projects, market intelligence, **Rick recommends**.  
One command surface aggregating work across domains. Shared vault landing. Never invent revenue / RPM / accuracy.

## Surfaces

| Surface | Purpose |
|---------|---------|
| Active projects | What Rick is working on (domain, status, next step) |
| Market intelligence | Fixture / stated signals — source cited, no invented metrics |
| Rick recommends | Priority next moves from projects + intel |
| Brief | Single readable command brief for Michael |

## Tools

| Tool | Purpose |
|------|---------|
| `command_projects` | List / register active projects |
| `command_intel` | List / add market intelligence items |
| `command_recommend` | Generate Rick recommendations |
| `command_brief` | Compose dashboard brief |
| `command_policy` | Show Command Center policies |
| `command_sync_vault` | Propose notes under `RICK/Command/` |
| `command_status` | Status snapshot |

## Delivered

| Item | Location |
|------|----------|
| Pipeline | `src/lib/rick-command/` |
| Tools | `command_*` on Rick core |
| Skill | `.hermes/skills/rick-command/SKILL.md` |
| Vault | `vault/RICK/Command/{Projects,Intelligence,Recommendations,Policies}` |
| UI | `/command` + `GET /api/command` |
| Smoke / audit | `npm run smoke:phase15` / `audit:phase15` |

## Explicit non-goals (PARTIAL / later)

- Live multi-agent ops console
- Real-time external market feeds
- Auto-start factories from a recommendation

## STRAY (still blocked)

Factory dumps · forever-lock to one model · one-shot long video · spam-factory · random MMO lists · invented metrics

## Done when

1. `npm run smoke:phase15` PASS  
2. `npm run audit:phase15` 0 GAP  
3. Dashboard shows projects + intel + recommendations  

## Stop

After grade: **stop**. Locked plan Phases 0–15 complete.
