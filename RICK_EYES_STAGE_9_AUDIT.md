# Rick Eyes Stage 9 Audit — Persistent Research Runs & Research History

**Status:** PASS  
**Date:** 2026-09-07

---

## Verdict

Stage 9 **PASS**. Research runs survive process restart via a single canonical file store under `.hermes/memory/research/` (or `$RICK_RESEARCH_STORE_ROOT`). Plan → execution → evidence → assessment → claims → synthesis remain intact. Stage 10 Obsidian research storage is **not** started.

---

## Critical checks

| Test | Result |
|------|--------|
| Process restart load (plan/evidence/claims/synthesis) | PASS |
| Fixture mode + FIXTURE dataKind round trip (never → LIVE) | PASS |
| Secret `TOP_SECRET_TEST_VALUE` absent from store | PASS |
| Search→page→claim→synthesis provenance round trip | PASS |
| Corruption isolation (bad run does not poison store) | PASS |
| No automatic historical reuse into new runs | PASS |
| `running` status survives restart (not completed; not auto-resumed) | PASS |
| LIVE history not converted to CACHED | PASS |
| Path traversal IDs rejected | PASS |
| Invalid mode rejected (no default to live) | PASS |
| Unknown schema version → `UNSUPPORTED_RESEARCH_RUN_VERSION` | PASS |
| Index rebuild; canonical beats stale index | PASS |
| Stage 10 Obsidian modules absent | PASS |

---

## Commands

```bash
npm run smoke:eyes-stage9
npm run audit:eyes-stage9
```

Eyes Stages 1–9 smoke+audit and Phase 2 smoke+audit: **PASS**.  
`audit:eyes-stage9`: `PASS=33 GAP=0 FAIL=0`.

---

## Architecture snapshot

- Repository: `ResearchRunRepository` + `createFileResearchRunRepository`
- Schema: `RESEARCH_RUN_SCHEMA_VERSION = 1`
- Atomic writes + process write lock
- Derived rebuildable `index.json`
- Secret scrub on persist; referential integrity warnings on load

---

## Boundaries

Stores/retrieves runs only. Does **not**:

- Obsidian sync (Stage 10)
- freshness / cache semantics (Stage 11)
- conflict resolution
- auto-reuse / merge of historical evidence
- scheduling or new search providers
- opportunity scoring integration

---

## STOP

Michael reviews Stage 9 before proceeding.
