# RICK HANDOFF — rick-diagnostic-provenance-integrity

**Stage:** `rick-diagnostic-provenance-integrity`  
**RunId:** `run_provint_727179e`  
**Timestamp:** `2026-09-24T16-09-15-914Z`  
**PR:** [#358](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/358) (draft)  
**Branch:** `cursor/rick-diagnostic-provenance-integrity-e0f6`

---

## Report

| Field | Value |
| --- | --- |
| STAGE | rick-diagnostic-provenance-integrity |
| BRANCH | cursor/rick-diagnostic-provenance-integrity-e0f6 |
| PR_NUMBER | 358 |
| BASE_COMMIT | d3b90b7a5ea3a50fb41531bdc67fd6f80452d9c0 |
| IMPLEMENTATION_COMMIT | 727179e66005dedcce555d1db91f01249252679b |
| REMOTE_HEAD | 72a2216cf966388eaf7f6ddaeed100a29158b50f |
| BAD_AUDIT_PROMPT_ROUTE_KIND | llm |
| BAD_AUDIT_PROMPT_LOCAL_DIAGNOSTICS | NO |
| BAD_AUDIT_PROMPT_LLM_PATH | YES |
| LLM_CAN_CLAIM_FRESH_STAGE1_EXECUTION_AFTER_FIX | NO |
| EXPECTED | NO |
| LLM_CAN_INVENT_LDIAG_IDS_AFTER_FIX | NO |
| EXPECTED | NO |
| TRUSTED_STAGE1_EVIDENCE_PRESERVED | YES |
| HISTORICAL_EVIDENCE_DISCUSSION_PRESERVED | YES |
| SERVER_SIDE_PROVENANCE_GUARD | YES |
| SYSTEM_PROMPT_HARDENED | YES |
| FAKE_EVIDENCE_PERSISTED | NO |
| EXPECTED | NO |
| PR354_PRESERVED | YES |
| PR356_PRESERVED | YES |
| PR357_PRESERVED | YES |
| SERVER_PROVIDER_TIMEOUT_MS | 120000 |
| CLIENT_CHAT_TIMEOUT_MS | 150000 |
| ZERO_TEST_PASS_ISSUE_FIXED | NO |
| EXPECTED | NO |
| ZERO_TEST_PASS_ISSUE_DEFERRED | YES |
| NEW_AUTHORITY_ADDED | NO |
| EXPECTED | NO |
| ARBITRARY_POWERSHELL_AVAILABLE | NO |
| EXPECTED | NO |
| ARBITRARY_SHELL_AVAILABLE | NO |
| EXPECTED | NO |
| SECRETS_EXPOSED | NO |
| EXPECTED | NO |
| PROVENANCE_FOCUSED_TESTS | 15/15 PASS |
| HISTORY_FOCUSED_TESTS | 10/10 PASS |
| CHAT_UX_FOCUSED_TESTS | 15/15 PASS |
| TIMEOUT_FOCUSED_TESTS | 10/10 PASS |
| STAGE2A5_REGRESSION | 24/24 PASS |
| STAGE2A4_REGRESSION | 18/18 PASS |
| STAGE2A3_REGRESSION | 19/19 PASS |
| PR351_REGRESSION | 10/10 PASS (stage2a1) |
| PR350_REGRESSION | 20/20 PASS (stage2a2) |
| PR349_REGRESSION | 25/25 PASS (stage2a) |
| PR348_REGRESSION | 10/10 PASS (stage1.2) |
| PR347_REGRESSION | 17/17 PASS (stage1.1) |
| PR346_REGRESSION | 28/28 PASS (stage1) |
| PR345_SECURITY_REGRESSION | covered in Stage 2A / diagnostics suites PASS |
| PR344_RUNTIME_SYNC_REGRESSION | 14/14 PASS |
| FULL_CONTROL_CENTER_TESTS | 311/311 PASS |
| DESKTOP_TESTS | 113/113 PASS |
| CODE_COMPLETE | YES |
| REAL_MACHINE_ACCEPTANCE | PENDING |
| OPENAI_SUPERVISOR_RUN | NO |
| MERGED | NO |
| INSTALLER_BUILT | NO |
| REAL_MACHINE_ACTIONS_EXECUTED | NO |
| NEXT_CONFIRMED_FIX | powershell.run_control_center_tests zero-tests PASS truth bug |
| BUSINESS_OPERATIONS_GATE | CLOSED |
| LIVE_AUTHORITY_DECISION_D | NOT_AUTHORIZED |
| AUTHORITY_EXPANSION | NO |

---

## Routing static reproduction

Bad audit prompt (exact class that produced the false response):

```
Continue the Command Center audit I requested...
Return the full audit...
Do not repair anything.
```

| Check | Result |
| --- | --- |
| `isLocalDiagnosticIntent` | **false** |
| `isLocalActionIntent` | **false** |
| Tools executed | **no** |
| Falls through to LLM | **yes** (when Ollama READY) |
| `routeKind` after fix when model fabricates | **`provenanceBlock`** |

Note: if the user also includes `PROBE_EVIDENCE` / `HEAD` / manifest fields, intent becomes true and the trusted Stage 1 route runs instead.

---

## Provenance boundary (before → after)

```
sendRickChat
  → isLocalDiagnosticIntent? NO for vague "continue audit"
  → LLM fetch (buildContextSystem + history)
  → [BEFORE] insertMessage(assistant, modelContent)  ← fabricated OBSERVED / ldiag_* accepted
  → [AFTER]  enforceLlmDiagnosticProvenance(content)
               if blocked → persist RICK PROVENANCE BLOCK only
               else → insertMessage(assistant, content)
```

Trusted Stage 1 path unchanged for execution; plus evidence-ID audit integrity check before persist.

---

## What changed

- `control-center/lib/llm-provenance-guard.js` — detector + fail-closed block + trusted evidence assert
- `control-center/lib/rick-chat.js` — LLM-path guard; diagnostic evidence audit check; system-context hardening; `provenanceBlock` routeKind
- `control-center/lib/local-diagnostics/chat.js` — `diagnosticToolsSystemHint` tells ordinary LLM call tools were not executed
- `control-center/test/rick-chat-diagnostic-provenance.test.js` — focused regressions (exact false shape, historical quote, trusted Stage 1)

## Walls

Discord NOT_RUN · Night Shift UNTOUCHED · BOG CLOSED · Decision D NOT_AUTHORIZED · no merge · no supervisor · no installer · no real-machine probes · zero-test PASS bug deferred.

---

HANDOFF FILE: rick/reviews/rick-diagnostic-provenance-integrity/RICK_HANDOFF__rick-diagnostic-provenance-integrity__run_provint_727179e__2026-09-24T16-09-15-914Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: rick-diagnostic-provenance-integrity / CODE_COMPLETE waiting real-machine acceptance  
NEXT ACTION: Human merge decision after real-machine acceptance; next confirmed fix = zero-tests PASS truth bug
