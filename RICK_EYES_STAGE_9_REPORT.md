# Rick Eyes Stage 9 Report — Persistent Research Runs & Research History

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Stage 9 complete — **do not start Stage 10** until Michael orders it.

---

## 1. Files changed

### New
- `src/lib/rick-research/research-history.ts` — file repository, atomic writes, index, list/filter, formatters
- `src/lib/rick-research/persistent-research-run.ts` — ID safety, secret scrub, validate, prepare, summarize, provenance fingerprint
- `scripts/rick-eyes-stage9-smoke.ts`
- `scripts/rick-eyes-stage9-capability-audit.ts`
- `RICK_EYES_STAGE_9_REPORT.md` / `RICK_EYES_STAGE_9_AUDIT.md`

### Updated
- `types.ts` — `version`, `updatedAt`, `originalRequest`, `executedQueries`, `errors`, `persistenceWarnings`, `metadata`; `RESEARCH_RUN_SCHEMA_VERSION`; summary/list/load result types
- `pipeline.ts` — `persist` option (default true), `maybePersistRun` on success and live-failure paths; executed query log
- `planning/execute.ts` — re-save enriched run after plan execution
- `index.ts` — Stage 9 exports
- `package.json` — `smoke:eyes-stage9` / `audit:eyes-stage9`
- Stage 7 audit stop-check → Stage 10 (Obsidian modules)
- Stage 8 audit already pointed at Stage 10
- `rick/ACTIVE-PHASE.md`, `CONTINUE.md`, `README.md`, vault tracker

---

## 2. Persistence architecture

Provider-neutral `ResearchRunRepository`:

- `save` / `getById` / `list` / optional `delete` / `rebuildIndex` / `storageStats`

Higher-level research code does not know about JSON file layout.

Public API: `saveResearchRun`, `getResearchRun`, `listResearchRuns`, `findResearchRuns`, `loadStoredResearchRun`, `validatePersistedResearchRun`, `formatResearchHistory`, `formatResearchRunDetail`.

---

## 3. Canonical ResearchRun format

Existing Stage 1–8 `ResearchRun` extended (not renamed) with Stage 9 fields. Full chain persists:

```text
Plan → ExecutedQuery → Evidence → Assessments → Claims → Synthesis
+ unknowns / warnings / errors / status / mode
```

---

## 4. Schema versioning

`RESEARCH_RUN_SCHEMA_VERSION = 1` stamped on every save.  
Load rejects `version > 1` (and invalid versions) with `UNSUPPORTED_RESEARCH_RUN_VERSION`.  
Validation/load is the migration boundary for future `v1 → v2`.

---

## 5. Storage location

Default:

```text
<project root>/.hermes/memory/research/
  runs/<safeId>.json    ← canonical
  index.json            ← derived, rebuildable
```

Override: `$RICK_RESEARCH_STORE_ROOT`.

No hard-coded Windows paths.

---

## 6. Atomic-write behavior

`writeAtomicFile`: write temp → rename/replace.  
Process-local write queue (`withWriteLock`) reduces concurrent same-process corruption.

---

## 7–12. What persists

| Layer | Persistence |
|-------|-------------|
| Plan | Full `researchPlan` (goal, subquestions, queries, requirements, constraints, assumptions, unknowns, budgets, capability bindings) |
| Execution | `executedQueries` (plan vs actual capability/adapter, status, evidence IDs, warnings) |
| Evidence | Full Stage 1–4 objects including `dataKind`, URLs, excerpts, search→page provenance |
| Assessments | Stage 5 credibility + quality (HEURISTIC bands, strengths/weaknesses/warnings) |
| Claims | Stage 6 with `truthStatus: NOT_EVALUATED` preserved |
| Syntheses | Stage 7 statements + claim/evidence linkage |
| Unknowns / warnings / errors | Retained; failed and no-result runs kept |

Lifecycle: pipeline persists completed/failed/partial runs; plan executor re-saves after enrichment. Mid-run `running`/`planned` status is preserved across restart (surfaces as `interrupted` in summaries).

---

## 13. Provenance integrity

Round-trip fingerprint covers mode, status, evidence `dataKind` + `discoveredFromEvidenceId`, claim→evidence, synthesis→claim/evidence, `truthStatus`.  
Missing refs produce `persistenceWarnings` (`MISSING_EVIDENCE_REF` / `MISSING_CLAIM_REF`) — no silent deletion of provenance.

---

## 14–16. History / index / corruption

- Listing uses lightweight `ResearchRunSummary` (not full evidence dumps).
- Sort: **`updatedAt DESC`** (documented).
- Filters: status, mode, text (goal/originalRequest), date range, limit.
- Index is derived; `rebuildResearchIndex` / `repairResearchIndexDrift` rebuild from canonical run files. Canonical wins on drift.
- Corrupt JSON / invalid schema for one run → `CORRUPT` / `VALIDATION_FAILED`; siblings still list/load.

---

## 17. Validation

Rejects invalid modes (never defaults to `live`), invalid statuses, bad IDs, missing required fields, unsupported versions.  
Path traversal IDs (`../../escape`) rejected before filesystem use.

---

## 18. Secret / security audit

- Env secret scrub (`BRAVE_SEARCH_API_KEY`, etc.) before write
- Dangerous metadata keys (`authorization`, `apiKey`, header bags) redacted/dropped
- Smoke: `TOP_SECRET_TEST_VALUE` zero matches in store
- Raw HTML/script stored as text data only (never executed)
- Historical LIVE remains LIVE (not rewritten to CACHED)

---

## 19. Restart testing

New repository instance after save loads full plan/evidence/claims/synthesis with status and mode preserved.  
`status: running` remains incomplete/interrupted — not auto-completed, not auto-resumed.

---

## 20. Cloud / local limitation

**Stage 9 store is per-deployment.** It does **not** sync Cloud Rick ↔ Local Rick.  
Shared human-readable research brain is Stage 10 (Obsidian). Do not treat Stage 9 alone as cross-machine sync.

---

## 21. Regression results

| Suite | Result |
|-------|--------|
| Eyes Stage 1–9 smoke + audit | PASS |
| Phase 2 smoke + audit | PASS (live web PARTIAL as before) |
| Stage 9 TypeScript (smoke assert fix) | clean for Stage 9 paths |
| Unrelated pre-existing `tsc` errors in older phase\* audit scripts | documented separately; not introduced by Stage 9 |

---

## 22. Known limitations

- No automatic resume of interrupted runs
- No automatic historical reuse / merge / freshness
- No Obsidian export
- No retention/deletion policy (optional explicit delete only)
- Index is best-effort acceleration; always rebuildable
- Formatters are programmatic; agent command surface not bloated with new tools yet

---

## 23. Stage 10 readiness

Canonical durable `ResearchRun` JSON is ready for Obsidian export to **derive from** this store.  
Do **not** make Obsidian a competing authoritative database unless explicitly designed later.

---

## STAGE 9 MUST NOT CLAIM

Stage 9 does **not** mean:

- long-term intelligent research memory
- automatic freshness management
- cross-run conflict resolution
- automatic reuse of old findings
- shared Cloud/Local research synchronization

It means: **Research runs are durable and retrievable.**

---

## STOP

Michael reviews Stage 9 before proceeding to Stage 10.
