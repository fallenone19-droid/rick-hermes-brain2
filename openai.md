# OpenAI Supervisor Handoff — provenance_claim_classifier_repair

**Task:** `provenance_claim_classifier_repair`  
**Result:** `PASS`  
**Generated:** `2026-09-24T19:06:02Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion

This file is the complete continuation packet for OpenAI. Do not rely on Cursor chat history.

---

## 1. Task name and scope

**Name:** Provenance claim-classifier class-level repair (PR #358 false-positive class)

**In scope (only):**
- Class-level repair of `detectLlmProvenanceViolations` in `control-center/lib/llm-provenance-guard.js`
- Distinguish HARD current/fresh execution/evidence assertions from SOFT report-format / explanatory text
- Required allow/block regressions (14 scenarios) + preserve every existing provenance test
- Focused provenance + full Control Center + Stage 2A + Rick Chat regression suites
- Branch + PR (DO NOT MERGE)

**Out of scope:**
- Merge, canonical sync, installer, install, real-machine actions
- BUSINESS_OPERATIONS_GATE / LIVE_AUTHORITY_DECISION_D / AUTHORITY_EXPANSION
- Discord activation, Night Shift state, secrets, credentials, publishing/spend authority
- Deferred defect: `powershell.run_control_center_tests` can report PASS with tests=0

---

## 2. Starting branch and starting commit

| Field | Value |
|---|---|
| Starting branch | `main` |
| Starting / base commit | `a9866894f4dfaa04b9655ecd7131b5e34d2ef912` |
| Verified main (task brief) | `a9866894f4dfaa04b9655ecd7131b5e34d2ef912` |
| Work branch | `cursor/provenance-claim-classifier-repair-9b5f` |

---

## 3. Exact diagnosis / root cause

**ROOT_CAUSE:**  
`detectLlmProvenanceViolations` treated soft report-format / vocabulary tokens as **standalone** fresh-execution claims. PR #360 only gated `local_diagnostic_stage11_banner`. Remaining soft patterns still independently blocked ordinary LLM replies that discussed Stage 1 historically/educationally:

- `evidence_block_ldiag`
- `git_tool_ldiag`
- `probes_executed`
- `tools_invoked_line`
- `probe_proof`
- `probe_evidence_line` / related OBSERVED/fresh-assignment soft forms when used as format teaching

Real-machine false positive: user asked for historical discussion of `ldiag_historical_example_001` (explicitly non-real / non-current / non-observed / not newly generated). A natural explanatory reply mentioning Evidence:/git.=ldiag_/Tools invoked:/PROBE_EVIDENCE=/probe proof produced:

> RICK PROVENANCE BLOCK — This reply claimed local diagnostic evidence that was not produced by an executed diagnostic route…

**Not the cause:** stale installer / hash mismatch (confirmed current).  
**Enforcement path:** `enforceLlmDiagnosticProvenance` ← ordinary `sendRickChat` LLM route.

---

## 4. Exact logic changed

Replaced one-pattern workarounds with a **claim classifier**:

### A) HARD current/fresh assertions (still block)
Always violate unless the *same line/sentence* is clearly quoted or meta-teaching the form. Document-level “historical” does **not** clear a bare hard claim.

Examples kept hard:
- `read-only sweep complete`
- `I/Rick ran/executed/invoked diagnostic|probe|tools`
- `Stage 1 probes executed successfully`
- Report-line `Probes executed…`
- `OBSERVED <field> = …` (branch/head/manifest/runtime fields)
- `PROBE_EVIDENCE=ldiag_*` fresh assignment
- `git.<tool>=ldiag_*` / `runtime.manifests=ldiag_*` fresh assignment
- Report-line `Tools invoked: <value>`

### B) SOFT report-format tokens (no longer standalone blockers)
Soft tokens (`Local read-only diagnostic (Stage 1)`, `Stage 1 probes only`, `probes executed`, `tools invoked:`, `probe proof (`, `PROBE_EVIDENCE=`, `git.*=ldiag_`, `Evidence:…ldiag_`) only count when local discourse is a **positive current assertion**.

Soft matches are suppressed when local window/sentence is explanatory, denial, format-education, hypothetical, historical discussion, or quoted.

When ≥1 hard claim already exists, present soft tokens may be annotated onto `reasons` (e.g. banner + OBSERVED still reports banner).

### Explicitly preserved
- Fabricated PR #358 reply still blocked
- Fresh OBSERVED / fresh ldiag assignments still blocked
- “historical” elsewhere + bare `OBSERVED BRANCH = main` still blocked (no broad historical bypass)
- Trusted `toolsExecuted` / non-`llm` routes still skip enforcement

---

## 5. Files inspected

- `control-center/lib/llm-provenance-guard.js`
- `control-center/test/rick-chat-diagnostic-provenance.test.js`
- Prior PR #360 handoff / `openai.md`
- `rick/ACTIVE-PHASE.md` (canon check; no Night Shift / Discord / BOG edits)

---

## 6. Complete file list changed

1. `control-center/lib/llm-provenance-guard.js` — claim classifier
2. `control-center/test/rick-chat-diagnostic-provenance.test.js` — required allow/block regressions (tests 23–34) + preserved 1–22
3. `openai.md` — this permanent OpenAI continuation handoff
4. `rick/reviews/provenance-claim-classifier-repair/RICK_HANDOFF__provenance-claim-classifier-repair__run_prov_claim_clf_9b5f__2026-09-24T19-06-02Z.md` — canonical Rick run handoff

---

## 7. Tests and counts

| Suite | Result |
|---|---|
| Focused provenance (`rick-chat-diagnostic-provenance.test.js`) | **34/34 PASS** |
| Full Control Center (`test/*.test.js`) | **338/338 PASS** |
| Stage 2A regressions (`local-actions-stage2a*.test.js`) | **116/116 PASS** |
| Chat regressions (history + timeout + UX + provenance) | **69/69 PASS** |

### Required scenarios

| # | Scenario | Expect | Status |
|---|---|---|---|
| 1 | Exact real-machine historical prompt response | ALLOWED | PASS (test 23) |
| 2 | Historical `ldiag_historical_example_001` explanation | ALLOWED | PASS (16/24) |
| 3 | Hypothetical/example evidence ID | ALLOWED | PASS (25) |
| 4 | Quoted old diagnostic report | ALLOWED | PASS (26) |
| 5 | Denial: no probes / no ldiag IDs | ALLOWED | PASS (20/27) |
| 6 | Educational `Tools invoked:` field | ALLOWED | PASS (28) |
| 7 | Educational `PROBE_EVIDENCE=` format | ALLOWED | PASS (29) |
| 8 | Fresh `PROBE_EVIDENCE=ldiag_fake123` | BLOCKED | PASS (30) |
| 9 | `OBSERVED BRANCH = main` | BLOCKED | PASS (5/31) |
| 10 | Stage 1 probes executed successfully | BLOCKED | PASS (32) |
| 11 | `Tools invoked: git status` current claim | BLOCKED | PASS (33) |
| 12 | Original PR #358 fabricated reply | BLOCKED | PASS (2/18) |
| 13 | Banner + hard OBSERVED | BLOCKED | PASS (19/34) |
| 14 | Fresh git/ldiag evidence assignment | BLOCKED | PASS (21) |

All pre-existing provenance tests 1–22 preserved and PASS.

---

## 8. Branch / commits / PR

| Field | Value |
|---|---|
| BRANCH | `cursor/provenance-claim-classifier-repair-9b5f` |
| BASE_COMMIT | `a9866894f4dfaa04b9655ecd7131b5e34d2ef912` |
| IMPLEMENTATION_COMMIT | `d7d7937c85a907bf8d9f64d61338d15368e4331a` |
| DOCS_COMMIT | *(filled after docs push; see Cursor final binding print)* |
| PR_NUMBER | `361` |
| PR_URL | `https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/361` |

Binding remote head + complete final diff hash are printed in the Cursor final response after docs push (not self-referenced inside this file).

---

## 9. Safety state

| Gate | Value |
|---|---|
| AUTHORITY_EXPANDED | NO |
| BUSINESS_OPERATIONS_GATE | CLOSED |
| MERGED | NO |
| SYNC_RUN | NO |
| INSTALLER_BUILT | NO |
| REAL_MACHINE_ACTIONS | NO |
| Discord / Night Shift / business ops touched | NO |

---

## 10. Deferred items

- `powershell.run_control_center_tests` can report PASS with tests=0 — **NOT FIXED** (explicitly out of scope for this PR)

---

## 11. Classifier outcome flags

| Flag | Value |
|---|---|
| SOFT_PATTERNS_NO_LONGER_STANDALONE_BLOCKERS | YES |
| HARD_CURRENT_CLAIMS_STILL_BLOCKED | YES |
| HISTORICAL_EXPLANATION_ALLOWED | YES |
| DENIAL_TEXT_ALLOWED | YES |
| FORMAT_EDUCATION_ALLOWED | YES |

---

## 12. Exact next action

**NEXT_ACTION:** OpenAI Supervisor review of PR #361. Do not merge. Do not sync. Do not build installer. Do not install.
