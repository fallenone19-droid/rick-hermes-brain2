# Phase 0 — Rick Core audit

**Date:** 2026-09-06  
**Canon:** `rick/LOCKED-PLAN.md`  
**Probe:** `npx tsx scripts/phase0-capability-audit.ts` · `npm run audit:phase0`  
**Smokes:** `npm run smoke:phase0` · `npm run smoke:phase0:demo`  
**Decision:** Phase 10 **blocked** until Michael accepts foundation.

## Verdict

**Phase 0 Core is foundation-ready (automated).**  
Hard GAPs: **none**. Remaining PARTIALs are intentional depth limits.

| Status | Count |
|--------|------:|
| PASS | 27 |
| PARTIAL | 2 |
| GAP | 0 |

## Checklist (Michael)

| # | Ask | Result | Evidence |
|---|-----|--------|----------|
| 1 | Natural-language understanding | **PASS** (depth PARTIAL via full-chat row) | intent classifiers + model chat |
| 2 | Intent detection | **PASS** | brainstorm / command + STRAY |
| 3 | Conversation | **PASS** | brainstorm path; no factory start |
| 4 | Context | **PASS** | memory + tasks blocks |
| 5 | Memory | **PASS** | remember/recall |
| 6 | Obsidian synchronization | **PARTIAL** | schema + path + pull-sync; not live bi-di daemon |
| 7 | Project state | **PASS** | first-class `projects.ts` entity store |
| 8 | Task management | **PASS** | add/list/update |
| 9 | Planning | **PASS** | default plans by intent |
| 10 | Tool system | **PASS** | registry + execute |
| 11 | Skill system | **PASS** | rick-core skill |
| 12 | Model routing | **PASS** | cloud/local lanes |
| 13 | Permissions | **PASS** | L1–L3 approvals; vault write gated |
| 14 | Error handling | **PASS** | `RickError` taxonomy + path/phase gates |
| 15 | Logging | **PASS** | progress.jsonl |
| 16 | Verification | **PASS** | verify_core |
| 17 | Cloud ↔ Local sync | **PARTIAL** | shared schema + `RICK_VAULT_PATH` + pull-sync |

## Foundation gate

`.hermes/foundation-gate.json` → `accepted: false`  
Phase 10–15 blocked until Michael replies **`accept foundation`**.  
See `rick/FOUNDATION-ACCEPTANCE.md`.

## Automated evidence

```text
npm run audit:phase0 → PASS 27 / PARTIAL 2 / GAP 0
```

## PARTIAL meaning

1. **NLU depth** — regex + model chat; not a standalone NLU service.  
2. **Cloud↔Local sync** — contract correct; live sync is Michael-driven.

## Next

Re-audit series: **Phase 0 graded — waiting for Michael `next phase` before Phase 1.**  
Phase 10 remains blocked until foundation acceptance.
