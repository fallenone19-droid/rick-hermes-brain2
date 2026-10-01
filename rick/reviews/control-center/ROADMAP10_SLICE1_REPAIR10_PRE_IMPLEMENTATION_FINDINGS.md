# Roadmap #10 Slice-1 Repair-10 — PRE_IMPLEMENTATION_FINDINGS

```
PRE_IMPLEMENTATION_FINDINGS_TOTAL=25
AUDIT_MODE=WHOLE_SUBSYSTEM
PR_NUMBER=374
BASE_COMMIT=d77b16cee598439a5308ddd59cb086120e7f2d24
PRIOR_REPAIR9_SHA256=d29f172540e15b6d638096f53a05a4e9d0f5f6b66101b8e620d72d2d2ee4fd4f
```

## Class 1 — Browser mutation authority

### R10-1A — public persist rebinds retained live identity
- SEVERITY: CRITICAL · MUTATION_AUTHORITY
- REPRO: persist RUNNING RA/A/req_A; persist same id thr_b/req_B/COMPLETED → ok
- EXPECTED: refuse rewrite of retained live identity fields
- PLANNED: immutability gate on retained nonterminal/staged; browser unexport raw persist

### R10-1B — upsert fakes terminal without verified status
- SEVERITY: CRITICAL
- REPRO: upsert RUNNING→COMPLETED → ok
- PLANNED: upsert refuses terminalize unless verified-status capability; remove uses verified path

### R10-1B2 — upsert introduces staged journal outside stage
- SEVERITY: CRITICAL
- REPRO: upsert staged=true + token → ok
- PLANNED: staged only via stageDetachedObservationBeforeNewChat internal

### R10-1C / R10-1D — named PROVEN_TERMINAL clears RUNNING without proof
- SEVERITY: CRITICAL/HIGH
- REPRO: clearActiveRequestObservation({reason:"PROVEN_TERMINAL"}) erases RUNNING
- PLANNED: PROVEN_TERMINAL requires verified statusData; bare reason fails

### R10-1E — outcome string rolls back staged journal
- SEVERITY: CRITICAL
- REPRO: reconcileStaged…({outcome:"DEFINITE_REJECTION"}) removes journal
- PLANNED: only applyNewChatHttpOutcome mints/consumes transition auth

### R10-1F — direct commit grants transition without server proof
- SEVERITY: CRITICAL
- REPRO: commitStaged with matching token → ok without HTTP success
- PLANNED: commit requires auth from applyNewChatHttpOutcome; UX uses apply* only

### R10-1G — browser exports all raw mutators
- SEVERITY: HIGH
- REPRO: RickChatUxLifecycle.persistDetachedObservations etc. present
- PLANNED: PUBLIC_BROWSER_EXPORTS allowlist; raw writers private

## Class 2 — Strict storage health

### R10-2A1 / R10-2A2 — raw "" treated as empty
- SEVERITY: HIGH · STRICT_STORAGE
- REPRO: ACTIVE/DETACHED key="" → HEALTHY_EMPTY / ok empty list
- PLANNED: key present with "" = MALFORMED

### R10-2B — reconcile page-load mutates journal under malformed ACTIVE
- SEVERITY: HIGH
- REPRO: staged + ACTIVE="{bad}" + reconcile → CASE1 deletes journal
- PLANNED: loadActiveRequestStrict; fail closed preserve journal

### R10-2C — malformed ACTIVE allows New Chat POST
- SEVERITY: CRITICAL
- REPRO: ACTIVE="{bad}" → gate.allow=true needsDetach=false
- PLANNED: decideNewChatClientGate refuses when ACTIVE malformed/unavailable

## Class 3 — Transition truthfulness

### R10-3A — commit ok=true when ACTIVE clear fails
- SEVERITY: HIGH · TRANSITION_TRUTH
- REPRO: removeItem throws → ok=true activeCleared=false
- PLANNED: ok=false partial; UX must not proceed as finalized

### R10-3B — no-detach branch may report activeCleared:true ignoring clear
- SEVERITY: MEDIUM (sibling of 3A)
- PLANNED: always return actual clear result

## Class 4 — Capability gate incomplete

### R10-4A — gate misses many Life.* UX dependencies; weak fallbacks remain
- SEVERITY: HIGH · CAPABILITY_GATE
- REPRO: API_VERSION=9 + missing decideAfterChatPost still may wire partial paths
- PLANNED: exhaustive required list from UX inventory; remove weak fallbacks after PASS

## Class 5 — Server thread mutation boundary

### R10-C5-01 — createUserThread orphans ACTIVE
### R10-C5-02 — archive leaves stale pointer
### R10-C5-03 — setActiveUserPointer leaves sibling ACTIVES
### R10-C5-04 — pointer accepts non-ACTIVE status
### R10-C5-05 — assertThreadWritable fails open on unknown status
### R10-C5-06 — resolve returns non-ACTIVE corrupt primary
### R10-C5-07 — String() coerces object/array IDs
### R10-C5-08 — OPS pointer/write gaps (omit bind)

## Class 6 — BOUND tenant

### R10-C6-01 — BOUND resolve dead-ends on LEGACY primary (CRITICAL)
### R10-C6-02 — global OPS id collision across BOUND tenants (HIGH)
### R10-C6-03 — omitted callerBindKey skips tenant check (CRITICAL)
### R10-C6-04 — two-tenant isolation incomplete (HIGH)


## Closure status (post Repair-10)

```
PRE_IMPLEMENTATION_FINDINGS_TOTAL=25
PRE_IMPLEMENTATION_FINDINGS_CLOSED=25
POST_IMPLEMENTATION_NEW_FINDINGS_TOTAL=0
POST_IMPLEMENTATION_NEW_FINDINGS_CLOSED=0
UNRESOLVED_BLOCKERS=0
WHOLE_SUBSYSTEM_AUDIT=PASS
MUTATION_AUTHORITY_CLOSED=PASS
STRICT_STORAGE_HEALTH=PASS
TRANSITION_RESULT_TRUTHFULNESS=PASS
LIFECYCLE_CAPABILITY_EXHAUSTIVE=PASS
THREAD_MUTATION_BOUNDARY=PASS
BOUND_TENANT_END_TO_END=PASS
TEST_ORACLE_BEHAVIORAL=PASS
GENERATED_BROWSER_CURRENT=PASS
FULL_CONTROL_CENTER=PASS
```
