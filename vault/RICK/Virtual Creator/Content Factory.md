# Virtual Creator — Content Factory

Derived Obsidian projection. Canonical JSON under `.hermes/development/` remains authoritative.

**Stage:** `virtual-creator-content-factory`  
**Lane:** virtual_creator  
**Status:** **PASS / COMPLETED** (historical land; do not re-execute)  
**Scope:** Internal content-production infrastructure only.

## Historical evidence
- OpenAI **APPROVE** `rev_2f250f84e2dd44af`
- AUTO_POLICY `auto_e893c4126c9b4b6c` (consumed)
- Successful run: `run_virtual-creator-content-factory_mtvnzym7_sys7`
- Failed history: `run_virtual-creator-content-factory_mtvntux6_hr20` (AUDIT_FAILED / MODULE_NOT_FOUND)
- PRs: #35 + #36

## Safety

- Live platform writes: DISABLED
- Spend / paid ads: DISABLED
- Publish: DISABLED
- Deploy: DISABLED
- Consumes Character Engine Content Context Package (no Character Engine fork)

## Commands

- `npm run smoke:virtual-creator-content-factory`
- `npm run audit:virtual-creator-content-factory`

Smoke uses isolated temporary fixture storage and must not overwrite live canonical Character Engine or Content Factory stores.
