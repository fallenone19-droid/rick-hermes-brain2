# Virtual Creator — Content Factory

Derived Obsidian projection. Canonical JSON under `.hermes/development/` remains authoritative.

**Stage:** `virtual-creator-content-factory`  
**Lane:** virtual_creator  
**Scope:** Internal content-production infrastructure only.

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
