# Saved progress

**LOCKED PLAN is canon.** `rick/LOCKED-PLAN.md` · `rick/ACTIVE-PHASE.md` · `rick/core/PHASE-0-AUDIT.md` · `rick/core/PHASE-1-AUDIT.md`

## Now
- Foundation audits in order — **Phase 10 not building**
- Phase 0 Core automated audit: **23 PASS / 4 PARTIAL / 0 GAP**
- Phase 1 Obsidian automated audit: **16 PASS / 2 PARTIAL / 0 GAP**
- Phases 2–9 code exists; paused until foundation audits accepted

## Verify
```bash
npm run audit:phase0
npm run smoke:phase0 && npm run smoke:phase0:demo
npm run audit:phase1
npm run smoke:phase1
```

## Do not
- Start Phase 10 AI Lab yet
- Skip ahead while auditing foundation

## After Phase 0 + 1 accepted
Audit Phase 2 Research Engine next.
