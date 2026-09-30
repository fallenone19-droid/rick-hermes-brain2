# Roadmap #10 Slice-1 Repair-9 — PRE_IMPLEMENTATION_FINDINGS

```
PRE_IMPLEMENTATION_FINDINGS_TOTAL=16
AUDIT_MODE=WHOLE_SUBSYSTEM
PR_NUMBER=374
BASE_COMMIT=d77b16cee598439a5308ddd59cb086120e7f2d24
```

## Inventory

### R9-A1 — persist([]) erases RUNNING
- **SEVERITY:** CRITICAL
- **FAILURE_CLASS:** DETACHED_TRANSITION_MUTATION_AUTHORITY_TOO_BROAD
- **PRODUCTION_PATH:** `persistDetachedObservations` → `writeValidatedDetachedStateInternal` removeItem
- **REPRODUCTION:** seed RUNNING; `persistDetachedObservations(storage,[])` → key removed
- **EXPECTED_INVARIANT:** public/persist path cannot erase nonterminal/staged without typed transition
- **CURRENT_BEHAVIOR:** explicit `[]` clears entire store including RUNNING/staged; Repair-8 M4 encodes this as allowed; matrix falsely claims CAN_REMOVE_NONTERMINAL=false
- **ROOT_CAUSE:** empty-list treated as intentional wipe without content-class gate
- **SIBLING_PATHS_CHECKED:** prune/remove (protect); browser global exports persist
- **PLANNED_CLASS_FIX:** refuse `[]` when existing has nonterminal or staged; shrink browser export surface; rewrite M4 as adversarial refuse

### R9-A2 — persist([]) erases staged journal
- **SEVERITY:** CRITICAL
- **FAILURE_CLASS:** same as A1
- **PRODUCTION_PATH:** same
- **REPRODUCTION:** stage journal; persist([]) → journal gone
- **EXPECTED_INVARIANT:** staged journal immutable except DEFINITE_REJECTION / CASE1 reconcile / CONFIRMED_SUCCESS commit
- **CURRENT_BEHAVIOR:** wiped
- **ROOT_CAUSE:** same as A1
- **SIBLING_PATHS_CHECKED:** commit/reconcile paths
- **PLANNED_CLASS_FIX:** same refuse gate

### R9-A3 — commit success with null stagingToken wildcards
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** DETACHED_TRANSITION_MUTATION_AUTHORITY_TOO_BROAD
- **PRODUCTION_PATH:** `commitStagedDetachedOnNewChatSuccess` token guard `if (stagingToken && …)`
- **REPRODUCTION:** staged T1; commit with stagingToken=null → unstages
- **EXPECTED_INVARIANT:** exact non-null stagingToken + clientRequestId + thread required
- **CURRENT_BEHAVIOR:** missing token skips mismatch check
- **ROOT_CAUSE:** optional token as wildcard
- **SIBLING_PATHS_CHECKED:** failure reconcile requires token
- **PLANNED_CLASS_FIX:** require valid stagingToken; fail closed otherwise

### R9-A4 — caller definiteRejection deletes journal
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** same
- **PRODUCTION_PATH:** `reconcileStagedDetachedOnNewChatFailure` `opts.definiteRejection === true`
- **REPRODUCTION:** call with definiteRejection:true without classified outcome
- **EXPECTED_INVARIANT:** only classified DEFINITE_REJECTION outcome authorizes rollback
- **CURRENT_BEHAVIOR:** boolean alone suffices
- **ROOT_CAUSE:** caller trust escape hatch
- **SIBLING_PATHS_CHECKED:** classifyNewChatHttpOutcome
- **PLANNED_CLASS_FIX:** remove boolean; add `applyNewChatHttpOutcome` that classifies then transitions

### R9-A5 — clearDetached trusts caller terminal state
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** same
- **PRODUCTION_PATH:** `clearDetachedAfterProvenTerminalStatus`
- **REPRODUCTION:** stored RUNNING + pack.state=COMPLETED → deleted
- **EXPECTED_INVARIANT:** terminalize/clear only after verified status identity
- **CURRENT_BEHAVIOR:** enum check on caller string
- **ROOT_CAUSE:** no status identity verifier
- **SIBLING_PATHS_CHECKED:** UX poll path
- **PLANNED_CLASS_FIX:** `verifyStatusObservationIdentity` + `applyVerifiedStatusObservation`

### R9-A6 — requestId rebind A→B / A→null
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** same
- **PRODUCTION_PATH:** `upsertDetachedObservation`; ACTIVE persist; UX poll rebinding
- **REPRODUCTION:** upsert RA/A/req_A then req_B → stores B
- **EXPECTED_INVARIANT:** NULL→KNOWN once; A→A ok; A→null preserve; A→B fail
- **CURRENT_BEHAVIOR:** overwrite allowed
- **ROOT_CAUSE:** monotonicity not encoded
- **SIBLING_PATHS_CHECKED:** list load duplicate requestId check
- **PLANNED_CLASS_FIX:** upsert + active write monotonic binding

### R9-B1 — ACTIVE malformed → EMPTY
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** ACTIVE_REQUEST_STORE_NOT_FAIL_CLOSED
- **PRODUCTION_PATH:** `loadPersistedActiveRequest`
- **REPRODUCTION:** raw `{bad` → null
- **EXPECTED_INVARIANT:** HEALTHY_EMPTY vs MALFORMED distinct
- **CURRENT_BEHAVIOR:** collapses to null
- **ROOT_CAUSE:** soft loader
- **SIBLING_PATHS_CHECKED:** detached strict model
- **PLANNED_CLASS_FIX:** `loadActiveRequestStrict` health enum; UX uses it

### R9-B2 — persistActiveRequest({})/null deletes
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** same
- **PRODUCTION_PATH:** `persistActiveRequest`
- **REPRODUCTION:** valid ACTIVE; persist({}) → key deleted
- **EXPECTED_INVARIANT:** named clear transitions only
- **CURRENT_BEHAVIOR:** falsy clears
- **ROOT_CAUSE:** convenience wipe API
- **SIBLING_PATHS_CHECKED:** UX clearActiveIdentity
- **PLANNED_CLASS_FIX:** write returns {ok}; clear only via named reasons with preconditions

### R9-B3 — invalid threadId/requestId normalized to null
- **SEVERITY:** MED
- **FAILURE_CLASS:** same
- **PRODUCTION_PATH:** persist/load ACTIVE
- **REPRODUCTION:** garbage threadId → null field kept
- **EXPECTED_INVARIANT:** integrity failure
- **CURRENT_BEHAVIOR:** soft strip
- **ROOT_CAUSE:** normalization
- **SIBLING_PATHS_CHECKED:** resume gate
- **PLANNED_CLASS_FIX:** refuse write / MALFORMED on load

### R9-B4 — ACTIVE write exceptions swallowed
- **SEVERITY:** MED
- **FAILURE_CLASS:** same + SEND_DURABILITY
- **PRODUCTION_PATH:** persistActiveRequest catch
- **REPRODUCTION:** quota throw → silent
- **EXPECTED_INVARIANT:** {ok:false}; send blocked if identity not durable
- **CURRENT_BEHAVIOR:** void catch
- **ROOT_CAUSE:** legacy soft persist
- **SIBLING_PATHS_CHECKED:** send path rememberActiveIdentity
- **PLANNED_CLASS_FIX:** return result; gate POST on durable persist proof

### R9-C1 — cross-tab suppress clears ACTIVE without detach
- **SEVERITY:** CRITICAL
- **FAILURE_CLASS:** CROSS_TAB_ACTIVE_DETACHED_RECOVERY_GAP
- **PRODUCTION_PATH:** UX `maybeResumeActiveRequestObservation` on suppress_cross_thread
- **REPRODUCTION:** Tab1 RA/A; Tab2 A→B; Tab1 reload → ACTIVE cleared, no detached
- **EXPECTED_INVARIANT:** promote RA→detached A before clear; else retain ACTIVE fail-closed
- **CURRENT_BEHAVIOR:** delete only
- **ROOT_CAUSE:** suppress treated as delete authority
- **SIBLING_PATHS_CHECKED:** staged CASE2 promote (correct)
- **PLANNED_CLASS_FIX:** `promoteCrossThreadActiveToDetached` + UX wiring

### R9-D1 — Life missing/partial fails open
- **SEVERITY:** CRITICAL
- **FAILURE_CLASS:** CANONICAL_LIFECYCLE_DEPENDENCY_FAILS_OPEN
- **PRODUCTION_PATH:** rick-chat-ux.js optional Life branches
- **REPRODUCTION:** Life undefined → New Chat skips staging, clears ACTIVE
- **EXPECTED_INVARIANT:** capability gate before async Roadmap-10 ops
- **CURRENT_BEHAVIOR:** soft fallbacks
- **ROOT_CAUSE:** feature-detect without fail-closed
- **SIBLING_PATHS_CHECKED:** capacity-only branch, lenient load
- **PLANNED_CLASS_FIX:** API version + required methods; disable async wire / legacy form only

### R9-E1 — status missing clientRequestId accepted
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** STATUS_IDENTITY_NOT_STRICTLY_BOUND
- **PRODUCTION_PATH:** pollUntilTerminal / decideAfterStatusPayload OR-fallback
- **REPRODUCTION:** status without clientRequestId still mutates ACTIVE
- **EXPECTED_INVARIANT:** clientRequestId required + exact match
- **CURRENT_BEHAVIOR:** missing skips guard
- **ROOT_CAUSE:** OR to active id
- **SIBLING_PATHS_CHECKED:** detached poll
- **PLANNED_CLASS_FIX:** shared verifier

### R9-E2 — detached requestId rebound before verify
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** same
- **PRODUCTION_PATH:** pollDetachedUntilSettled assigns requestId then clear
- **REPRODUCTION:** req_A local + status req_B → rebinds then may clear
- **EXPECTED_INVARIANT:** verify before rebind/terminalize
- **CURRENT_BEHAVIOR:** mutate first
- **ROOT_CAUSE:** poll loop ordering
- **SIBLING_PATHS_CHECKED:** active poll
- **PLANNED_CLASS_FIX:** verifier then applyVerifiedStatusObservation

### R9-F1 — healStray silent archive no audit
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** SERVER_THREAD_RECOVERY_MUTATION_SURFACE
- **PRODUCTION_PATH:** `healStrayActiveUserThreads` raw UPDATE
- **REPRODUCTION:** stray ACTIVE + resolve → archived, no CHAT_THREAD_ARCHIVED
- **EXPECTED_INVARIANT:** audited archive OR fail closed
- **CURRENT_BEHAVIOR:** silent UPDATE
- **ROOT_CAUSE:** bypasses archiveUserThread
- **SIBLING_PATHS_CHECKED:** archiveUserThread audits
- **PLANNED_CLASS_FIX:** heal via archiveUserThread(audit:true)

### R9-F2 — createUserThread ACTIVE before pointer / recovery unaudited
- **SEVERITY:** HIGH
- **FAILURE_CLASS:** same
- **PRODUCTION_PATH:** createUserThread; resolveActiveUserThread recovery audit:false
- **REPRODUCTION:** create alone → orphan ACTIVE; recovery suppresses audits
- **EXPECTED_INVARIANT:** recovery transactional + durable evidence; create+pointer atomic when recovering
- **CURRENT_BEHAVIOR:** audit:false; non-txn recovery
- **ROOT_CAUSE:** silent self-heal design
- **SIBLING_PATHS_CHECKED:** performNewChat txn (correct)
- **PLANNED_CLASS_FIX:** recovery in withUserStateTransaction; audit:true; document create must pair pointer

### R9-F3 — ARCHIVED reactivate via exports
- **SEVERITY:** N/A — NOT FOUND (status reactivation)
- **FAILURE_CLASS:** n/a
- **NOTE:** setActiveUserPointer refuses ARCHIVED; Item #6 write ≠ reactivate

### R9-F4 — status GET missing ids
- **SEVERITY:** N/A — NOT FOUND on success (both ids present)
- **NOTE:** keep adversarial assertion test S08

### R9-ORACLE — Repair-8 declarative matrix vs M4
- **SEVERITY:** HIGH (test-oracle)
- **FAILURE_CLASS:** TEST_ORACLE_FAILURE
- **PRODUCTION_PATH:** repair8 mutator invariant matrix test
- **REPRODUCTION:** matrix claims CAN_REMOVE_NONTERMINAL=false while M4 deletes RUNNING via persist([])
- **EXPECTED_INVARIANT:** every claimed property has adversarial behavioral proof
- **CURRENT_BEHAVIOR:** tautological self-certifying matrix
- **ROOT_CAUSE:** declaration treated as proof
- **SIBLING_PATHS_CHECKED:** parity != correctness note (Repair-7)
- **PLANNED_CLASS_FIX:** remove authoritative declarative matrix; replace with behavioral D01/D02


## Closure status (post Repair-9)

```
PRE_IMPLEMENTATION_FINDINGS_TOTAL=16
PRE_IMPLEMENTATION_FINDINGS_CLOSED=16
POST_IMPLEMENTATION_NEW_FINDINGS_TOTAL=4
POST_IMPLEMENTATION_NEW_FINDINGS_CLOSED=4
UNRESOLVED_BLOCKERS=0
WHOLE_SUBSYSTEM_AUDIT=PASS
```

### Post-implementation findings closed in same repair

| ID | Severity | Fix |
|----|----------|-----|
| R9-POST-01 | CRITICAL | Non-empty persist refuses drop of staged journal |
| R9-POST-02 | HIGH | Non-empty persist refuses drop of nonterminal |
| R9-POST-03 | CRITICAL | `applyNewChatSuccessToClientStorage` fail-closed retain ACTIVE; UX no weak fallback |
| R9-POST-04 | MEDIUM | `clearPersistedActiveRequest` requires explicit reason |
