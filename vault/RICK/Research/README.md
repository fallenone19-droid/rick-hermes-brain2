# RICK/Research

Shared Obsidian state for Cloud Rick ↔ Local Rick research memory.

## Layout (Stage 10)

- `Runs/` — generated projections of Stage 9 canonical ResearchRuns (`propose` → `approve` → write)
- `Indexes/Research History.md` — derived rebuildable history index
- `Topics/` — navigation-only topic pages (no cross-run truth merge)
- `User Notes/` — Michael annotations (not overwritten by rebuild)
- `fixtures/` — offline smoke fixtures

## Source of truth

Canonical research state lives in the Stage 9 application store:

```text
.hermes/memory/research/   (or $RICK_RESEARCH_STORE_ROOT)
```

Obsidian notes are **derived projections**. Manual edits to generated run notes are **not** imported back into ResearchRun state. Rebuild restores projections from canonical data.

## Cloud / Local

Projected notes become visible across deployments via the shared vault sync Michael already uses. Stage 10 does **not** synchronize the per-deployment `.hermes` ResearchRun JSON store.

## Write policy

Vault writes still require approval (`proposeVaultWrite` → `applyVaultWrite` with `approved=true`).
