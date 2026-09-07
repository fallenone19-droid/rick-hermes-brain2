# Rick Eyes Stage 10 Report — Shared Obsidian Research Memory

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Stage 10 complete — **do not start Stage 11** until Michael orders it.

---

## 1. Files changed

### New
- `src/lib/rick-research/obsidian-research.ts` — `ResearchVaultProjector`, Markdown/frontmatter, YAML/HTML safety
- `src/lib/rick-research/research-vault-sync.ts` — propose/apply, rebuild, discover, orphan handling, secret scan
- `scripts/rick-eyes-stage10-smoke.ts`
- `scripts/rick-eyes-stage10-capability-audit.ts`
- `RICK_EYES_STAGE_10_REPORT.md` / `RICK_EYES_STAGE_10_AUDIT.md`

### Updated
- `src/lib/rick-core/obsidian.ts` — `Runs` / `Indexes` / `Topics` / `User Notes` directories
- `pipeline.ts` — `researchRunToVaultNote` uses Stage 10 projector
- `tools.ts` — vault path `RICK/Research/Runs/<id>.md` (overwrite mode)
- `index.ts` — Stage 10 exports
- `package.json` — `smoke:eyes-stage10` / `audit:eyes-stage10`
- Stage 7/8 audits → Stage 11 stop-check; Stage 9 audit allows Stage 10 modules
- `vault/RICK/Research/README.md`, `rick/ACTIVE-PHASE.md`, `CONTINUE.md`, README

---

## 2. Canonical-store relationship

```text
Stage 9 ResearchRun JSON  =  canonical application truth
Stage 10 Obsidian Markdown =  derived, human-readable, shareable projection
```

Manual Obsidian edits are **never** imported into ResearchRun (`importVaultNoteIntoResearchRun` throws). Rebuild restores projections from Stage 9.

---

## 3. Projection architecture

```text
ResearchRun
  → projectResearchRun() / ResearchVaultProjector
  → ResearchVaultProjection { files[] }
  → proposeVaultWrite → applyVaultWrite(approved)
```

Centralized in `obsidian-research.ts`. Pipeline/tools do not hand-roll ad-hoc research Markdown.

---

## 4. Vault paths

Root: `$RICK_VAULT_PATH` or `cwd/vault` (no hardcoded Windows paths).

```text
RICK/Research/Runs/<safeRunId>.md
RICK/Research/Indexes/Research History.md
RICK/Research/Topics/<Topic>.md
RICK/Research/User Notes/   (not overwritten on rebuild)
```

---

## 5. Markdown / frontmatter schema

Frontmatter (controlled YAML via `yamlScalar`):

- `rick_type`, `research_run_id`, `research_schema_version`, `projection_version`
- `mode`, `status`, `created_at`, `updated_at`, `projected_at`
- `generated_by: rick_eyes`, `source_hash`, counts, optional `origin` / `tags`

`RESEARCH_VAULT_PROJECTION_VERSION = 1` (independent of ResearchRun schema v1).

---

## 6–9. Run rendering

Body includes: mode (LIVE at retrieval time / FIXTURE / MIXED), status (RUNNING/INCOMPLETE when applicable), goal + original request, plan, executed queries (desired vs fallback), findings (reported vs inference vs unresolved vs insufficient), unknowns, warnings, bounded claims, bounded evidence (excerpt only — no raw page dump), credibility/quality bands, search vs page, provider vs destination, provenance, retrieval dates.

Truth status stays `NOT_EVALUATED`. No TRUE/Verified rewrite.

---

## 10. Indexing

`Research History.md` is derived/rebuildable. Topic pages are **navigation only** — no cross-run truth merge.

---

## 11. Idempotent rebuild

`rebuildResearchVaultProjection({ approved: true })` regenerates run notes + index + topics from Stage 9. Same paths overwritten; no duplicates. Deleted notes recreated. Orphans flagged via `discoverVaultResearchProjections` (optional remove only with explicit `removeOrphans`).

---

## 12. Manual edit policy

> Manual edits to generated research run notes are not imported back into canonical ResearchRun state. Rebuild overwrites projections from Stage 9.

User annotations: `RICK/Research/User Notes/`.

---

## 13–14. Security

- Path: `assertSafeResearchRunId` + vault-root containment
- YAML: always-quoted scalars; injection stays in body
- Secrets: Stage 9 scrub before project; vault scan test for `OBSIDIAN_SECRET_TEST`
- HTML: escaped in body; rawEvidence omitted from primary note
- URL sanitization strips known credential query params

---

## 15. Cloud / Local shared-vault behavior

Projected notes in the shared Obsidian vault become visible to the other deployment after existing vault sync.  
`discoverVaultResearchProjections()` supports read/index discovery.  

**Does not** sync `.hermes/memory/research/` between Cloud and Local. Optional `RICK_DEPLOYMENT_ORIGIN=cloud|local` frontmatter.

---

## 16. Limitations

- No freshness / auto-reuse / conflict resolution
- No semantic memory injection into chat
- No automatic scheduling
- Evidence notes optional — Stage 10 uses single primary run note + index/topics
- Vault write still requires `approved=true`

---

## 17. Regression results

| Suite | Result |
|-------|--------|
| Eyes Stages 1–10 smoke + audit | PASS |
| Phase 2 smoke + audit | PASS (live web PARTIAL as before) |

---

## 18. Stage 11 readiness

Shared readable research memory exists. Freshness judgment and historical reuse must wait for Stage 11.

---

## STAGE 10 MUST NOT CLAIM

Not provided: automatic freshness, historical evidence reuse, cross-run conflict resolution, canonical Cloud/Local `.hermes` sync, truth knowledge graph, research scheduling.

**Provided:** A shared, human-readable Obsidian projection of durable research history.

---

## STOP

Michael reviews Stage 10 before proceeding.
