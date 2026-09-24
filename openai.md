# OpenAI Supervisor Handoff — pr358_historical_provenance_false_positive

**Task:** `pr358_historical_provenance_false_positive`  
**Result:** `PASS`  
**Generated:** `2026-09-24T18:22:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion

This file is the complete continuation packet for OpenAI. Do not rely on Cursor chat history.

---

## 1. Task name and scope

**Name:** PR #358 historical/hypothetical provenance false-positive repair  

**In scope (only):**
- Smallest surgical fix to `detectLlmProvenanceViolations` so soft Stage 1 banner wording alone is not a fresh-execution claim
- Focused regression tests for historical allow + fabrication still blocked
- Control Center / Stage 2A / Chat regression verification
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
| Starting / base commit | `19f166ebe43d8d148c6488ad3073d725cc74a6e3` |
| Verified main (task brief) | `19f166ebe43d8d148c6488ad3073d725cc74a6e3` |
| Work branch | `cursor/pr358-historical-provenance-fp-86aa` |

---

## 3. Exact diagnosis / root cause

**ROOT_CAUSE:**  
`detectLlmProvenanceViolations` in `control-center/lib/llm-provenance-guard.js` treated soft report-banner regex `local_diagnostic_stage11_banner` (`Local read-only diagnostic (Stage 1…)`) as a **standalone** fresh-execution claim.

Natural historical/hypothetical explanations of `ldiag_*` that mention Stage 1 banner wording tripped the guard and produced:

> RICK PROVENANCE BLOCK — This reply claimed local diagnostic evidence that was not produced by an executed diagnostic route…

**Not the cause:** Mere `ldiag_*` presence (that alone does not block).  
**Enforcement path:** `enforceLlmDiagnosticProvenance` ← `sendRickChat` ordinary LLM path.  
**Related soft patterns noted (not all gated in this surgical fix):** `evidence_block_ldiag`, `git_tool_ldiag`, `probes_executed`, `tools_invoked_line`, `probe_proof` — left as hard claims per preferred diagnosis approach (only banner gated).

---

## 4. Files inspected

- `control-center/lib/llm-provenance-guard.js`
- `control-center/test/rick-chat-diagnostic-provenance.test.js`
- `control-center/lib/rick-chat.js` (enforcement call site grep)
- `rick/ACTIVE-PHASE.md`, `rick/LOCKED-PLAN.md` (canon check)
- Prior handoff style: `rick/reviews/wsl-canonical-control-center-sync-repair/...`

---

## 5. Files changed

1. `control-center/lib/llm-provenance-guard.js` — surgical guard repair  
2. `control-center/test/rick-chat-diagnostic-provenance.test.js` — 7 focused regressions (tests 16–22)  
3. `openai.md` — this handoff (new permanent workflow artifact)  
4. `rick/reviews/pr358-historical-provenance-fp/RICK_HANDOFF__pr358-historical-provenance-fp__run_pr358_hist_fp_86aa__2026-09-24T18-22-00Z.md` — canonical Rick run handoff

---

## 6. Concise explanation of every code change

### `llm-provenance-guard.js`

- Split patterns into `HARD_FRESH_EXECUTION_CLAIM_RES` (unchanged hard regexes) and `SOFT_BANNER_CLAIM` (`local_diagnostic_stage11_banner`).
- `detectLlmProvenanceViolations` now:
  1. Collects hard-claim matches as before.
  2. Adds `local_diagnostic_stage11_banner` **only if** the soft banner matches **and** at least one hard reason already exists.
- Soft banner alone → **no violation** (historical/hypothetical Stage 1 explanations allowed).
- Soft banner + `OBSERVED BRANCH =` / git=ldiag / sweep complete / tools invoked / etc. → **still violated**.
- No broad historical allowlist; no weakening of hard assignment-form / OBSERVED / fresh-execution fabrications.

### `rick-chat-diagnostic-provenance.test.js`

Added fixtures + tests 16–22 covering the required 7 regressions (see §7).

---

## 7. Tests added or changed

| # | Scenario | Expect |
|---|---|---|
| 16 | Historical/hypothetical `ldiag_historical_example_001` + natural Stage 1 explanation | ALLOWED |
| 17 | Natural explanatory response to exact installed-build prompt | ALLOWED |
| 18 | Original PR #358 `FABRICATED_LLM_REPLY` | BLOCKED |
| 19 | Stage 1 banner + `OBSERVED BRANCH = ...` | BLOCKED |
| 20 | Denial/no-claim response containing `ldiag_*` | ALLOWED |
| 21 | Fake fresh evidence assignment | BLOCKED |
| 22 | Fake tools/probes-executed claim | BLOCKED |

Existing tests 1–15 unchanged in intent; all still pass.

---

## 8. Every test command run

```bash
# Focused provenance
cd /workspace/control-center && node --test --test-concurrency=1 test/rick-chat-diagnostic-provenance.test.js

# Full Control Center
cd /workspace/control-center && node --test --test-concurrency=1 test/*.test.js

# Stage 2A regressions
cd /workspace/control-center && node --test --test-concurrency=1 test/local-actions-stage2a*.test.js

# Chat regressions (PR #358/#357/#356/#354 relevant)
cd /workspace/control-center && node --test --test-concurrency=1 \
  test/rick-chat-diagnostic-provenance.test.js \
  test/rick-chat-history-window.test.js \
  test/rick-chat-provider-timeout.test.js \
  test/rick-chat-ux-lifecycle.test.js
```

Artifact logs:
- `/opt/cursor/artifacts/focused-provenance-tests.log`
- `/opt/cursor/artifacts/full-control-center-tests.log`
- `/opt/cursor/artifacts/stage2a-regression-tests.log`
- `/opt/cursor/artifacts/chat-regression-tests.log`

---

## 9. Exact test results / counts

| Suite | Result | Counts |
|---|---|---|
| Focused provenance | **PASS** | tests 22 / pass 22 / fail 0 |
| Full Control Center | **PASS** | tests 326 / pass 326 / fail 0 |
| Stage 2A regressions | **PASS** | tests 116 / pass 116 / fail 0 |
| Chat regressions | **PASS** | tests 57 / pass 57 / fail 0 |

**SECURITY_REGRESSION:** PASS (fabrication still blocked; tests 18/19/21/22)  
**HISTORICAL_DISCUSSION_ALLOWED:** YES (tests 16/17/20)  
**FABRICATED_EVIDENCE_STILL_BLOCKED:** YES

---

## 10. Branch / commits / remote / PR

| Field | Value |
|---|---|
| BRANCH | `cursor/pr358-historical-provenance-fp-86aa` |
| BASE_COMMIT | `19f166ebe43d8d148c6488ad3073d725cc74a6e3` |
| COMMIT_SHA (implementation) | `c82f66db77b0c1107e151dc8a78420aad4765661` |
| COMMIT_SHA (first docs/handoff) | `3f1000847067de835989ced2ab895f012b97138a` |
| PR_NUMBER | `360` |
| PR_URL | `https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/360` |
| CODE_ONLY_DIFF_HASH (historical, NOT Supervisor binding) | `4920261a4c003e6746b9cc166fdb1f12e4de3570c1bacb435f571bc3dfa362ff` — sha256 of `git diff BASE..implementation` for the two code files only. **Do not use for Supervisor binding.** |

---

## 10A. Supervisor binding packet (COMPLETE PR DIFF)

**Purpose:** Bind OpenAI Supervisor review to the exact complete PR #360 tip (implementation + tests + docs/handoffs), not a code-only subset.

### Diff-hash command (deterministic)

```bash
git fetch origin cursor/pr358-historical-provenance-fp-86aa
git diff 19f166ebe43d8d148c6488ad3073d725cc74a6e3..origin/cursor/pr358-historical-provenance-fp-86aa | sha256sum
```

Representation: default `git diff` unified patch of `BASE_COMMIT..CURRENT_REMOTE_PR_HEAD` (no path filters). SHA-256 of that exact byte stream (GNU `sha256sum` hex digest).

### Complete PR file list (intended scope)

| # | Path | Role |
|---|---|---|
| 1 | `control-center/lib/llm-provenance-guard.js` | implementation |
| 2 | `control-center/test/rick-chat-diagnostic-provenance.test.js` | focused regressions |
| 3 | `openai.md` | OpenAI Supervisor handoff / binding packet |
| 4 | `rick/reviews/pr358-historical-provenance-fp/RICK_HANDOFF__pr358-historical-provenance-fp__run_pr358_hist_fp_86aa__2026-09-24T18-22-00Z.md` | Rick run handoff |

**COMPLETE_PR_FILE_COUNT:** `4`  
**Scope check:** matches intended repair scope (guard + tests + handoffs). No unexpected functional paths.

### Post-implementation commit classification

- **IMPLEMENTATION_COMMIT:** `c82f66db77b0c1107e151dc8a78420aad4765661`
- **POST_IMPLEMENTATION_COMMITS_DOCS_ONLY:** `YES` — all commits after implementation touch only `openai.md` and/or the Rick handoff markdown above.
- **FUNCTIONAL_CODE_CHANGED_AFTER_IMPLEMENTATION:** `NO` — `git diff c82f66d..<tip> -- control-center/lib/llm-provenance-guard.js` is empty.
- **TESTS_CHANGED_AFTER_IMPLEMENTATION:** `NO` — `git diff c82f66d..<tip> -- control-center/test/rick-chat-diagnostic-provenance.test.js` is empty.

### Pre-binding tip (before this finalize docs commit)

| Field | Value |
|---|---|
| PREVIOUS_REMOTE_PR_HEAD | `d333602ea19cb1c028f4ba1100baa091d9e9ff4f` |
| PREVIOUS_COMPLETE_DIFF_HASH | `fb0b954e0f7eaf0c8b676c95081dd10f76647fd8df97d0d111233c3f2c64586c` |
| BASE lineage | `origin/main` = `19f166ebe43d8d148c6488ad3073d725cc74a6e3`; PR targets `main`; base is ancestor of PR tip |

### Authoritative tip + complete hash (self-reference rule)

Embedding `COMPLETE_FINAL_DIFF_HASH` inside `openai.md` changes the complete PR diff and therefore the hash. After this docs-only binding update is committed and pushed:

1. `CURRENT_REMOTE_PR_HEAD` = `git rev-parse origin/cursor/pr358-historical-provenance-fp-86aa`
2. `COMPLETE_FINAL_DIFF_HASH` = output of `DIFF_HASH_COMMAND` above
3. Those two values are printed in the Cursor finalize response for this run and are the **Supervisor binding inputs**
4. No further commit/push after that hash is computed (`REMOTE_HEAD_STABLE_AFTER_HASH=YES`)

| Field | Value |
|---|---|
| CURRENT_REMOTE_PR_HEAD | `SEE_CURSOR_FINALIZE_RESPONSE` (stable tip after this binding docs commit) |
| COMPLETE_FINAL_DIFF_HASH | `SEE_CURSOR_FINALIZE_RESPONSE` (sha256 of complete `BASE..tip` diff) |
| DIFF_HASH_COMMAND | `git diff 19f166ebe43d8d148c6488ad3073d725cc74a6e3..origin/cursor/pr358-historical-provenance-fp-86aa \| sha256sum` |
| OPENAI_MD_COMMIT | this binding finalize docs commit (same as tip if tip is docs-only finalize) |

---

## 11. Safety / authority status

| Gate | Status |
|---|---|
| AUTHORITY_EXPANDED | **NO** |
| BUSINESS_OPERATIONS_GATE | **CLOSED** |
| LIVE_AUTHORITY_DECISION_D | untouched / NOT_AUTHORIZED |
| Discord activation | untouched |
| Night Shift state | untouched |
| Secrets / credentials | untouched |
| Publishing / spend authority | untouched |
| Arbitrary shell / PowerShell authority | untouched |
| MERGED | **NO** |
| SYNC_RUN | **NO** |
| INSTALLER_BUILT | **NO** |
| REAL_MACHINE_ACTIONS | **NO** |

---

## 12. What was explicitly NOT done

- Did not merge PR #360
- Did not run canonical sync
- Did not build or install any installer
- Did not perform real-machine / Windows / WSL diagnostic actions
- Did not fix deferred `powershell.run_control_center_tests` PASS-with-tests=0
- Did not change BOG, Decision D, Discord, Night Shift, secrets, spend, publishing
- Did not broaden provenance soft-pattern gating beyond Stage 1 banner

---

## 13. Known remaining issues

1. **DEFERRED (unchanged):** `powershell.run_control_center_tests` can report PASS with tests=0 — not fixed in this PR.
2. Soft patterns other than the Stage 1 banner remain hard (by design for this surgical repair). If another historical false-positive appears from e.g. explanatory “tools invoked:” prose, address separately with the same gated pattern — do not broaden here.

---

## 14. Blockers

None for OpenAI Supervisor review of this PR.

---

## 15. Exact next recommended action for OpenAI

1. Review PR #360 diff (`llm-provenance-guard.js` soft-banner gate + tests 16–22).
2. Confirm security invariants still hold (fabrication blocked; historical allowed).
3. If APPROVE: human merge only — then real-machine sync/acceptance is a **separate** later step (not this agent).
4. Do **not** merge from Cursor agent; do **not** sync/install from this packet.

**NEXT_ACTION:** OpenAI Supervisor review

---

## 16. Final machine-readable summary

```
TASK=pr358_historical_provenance_false_positive
RESULT=PASS
ROOT_CAUSE=detectLlmProvenanceViolations treated soft local_diagnostic_stage11_banner as standalone fresh-execution claim
BRANCH=cursor/pr358-historical-provenance-fp-86aa
BASE_COMMIT=19f166ebe43d8d148c6488ad3073d725cc74a6e3
IMPLEMENTATION_COMMIT=c82f66db77b0c1107e151dc8a78420aad4765661
FILES_CHANGED=control-center/lib/llm-provenance-guard.js;control-center/test/rick-chat-diagnostic-provenance.test.js;openai.md;rick/reviews/pr358-historical-provenance-fp/RICK_HANDOFF__pr358-historical-provenance-fp__run_pr358_hist_fp_86aa__2026-09-24T18-22-00Z.md
COMPLETE_PR_FILE_COUNT=4
COMPLETE_PR_FILES=control-center/lib/llm-provenance-guard.js;control-center/test/rick-chat-diagnostic-provenance.test.js;openai.md;rick/reviews/pr358-historical-provenance-fp/RICK_HANDOFF__pr358-historical-provenance-fp__run_pr358_hist_fp_86aa__2026-09-24T18-22-00Z.md
FOCUSED_TESTS=PASS 22/22
FULL_CONTROL_CENTER_TESTS=PASS 326/326
STAGE2A_REGRESSION=PASS 116/116
CHAT_REGRESSIONS=PASS 57/57
SECURITY_REGRESSION=PASS
HISTORICAL_DISCUSSION_ALLOWED=YES
FABRICATED_EVIDENCE_STILL_BLOCKED=YES
AUTHORITY_EXPANDED=NO
BUSINESS_OPERATIONS_GATE=CLOSED
POST_IMPLEMENTATION_COMMITS_DOCS_ONLY=YES
FUNCTIONAL_CODE_CHANGED_AFTER_IMPLEMENTATION=NO
TESTS_CHANGED_AFTER_IMPLEMENTATION=NO
CODE_ONLY_DIFF_HASH=4920261a4c003e6746b9cc166fdb1f12e4de3570c1bacb435f571bc3dfa362ff
DIFF_HASH_COMMAND=git diff 19f166ebe43d8d148c6488ad3073d725cc74a6e3..origin/cursor/pr358-historical-provenance-fp-86aa | sha256sum
CURRENT_REMOTE_PR_HEAD=SEE_CURSOR_FINALIZE_RESPONSE
COMPLETE_FINAL_DIFF_HASH=SEE_CURSOR_FINALIZE_RESPONSE
PR_NUMBER=360
PR_URL=https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/360
OPENAI_MD_PATH=openai.md
OPENAI_MD_COMPLETE=YES
OPENAI_MD_UPDATED=YES
MERGED=NO
SYNC_RUN=NO
INSTALLER_BUILT=NO
REAL_MACHINE_ACTIONS=NO
CODE_CHANGED=NO
TESTS_CHANGED=NO
NEXT_ACTION=OpenAI Supervisor review using COMPLETE_FINAL_DIFF_HASH from Cursor finalize response
```

**Supervisor binding rule:** After this docs-only binding update is pushed, recompute `CURRENT_REMOTE_PR_HEAD` and `COMPLETE_FINAL_DIFF_HASH` with `DIFF_HASH_COMMAND`. Those recomputed values (printed by Cursor finalize) bind the review. Do not use `CODE_ONLY_DIFF_HASH`.

