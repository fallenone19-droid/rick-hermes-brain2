# RICK HANDOFF — pr358-historical-provenance-fp

**Stage:** `pr358-historical-provenance-fp`  
**RunId:** `run_pr358_hist_fp_86aa`  
**Timestamp:** `2026-09-24T18-22-00Z`  
**Status:** WAITING_HUMAN (DO NOT MERGE · OpenAI Supervisor review next)

---

## Report

```
STAGE = pr358-historical-provenance-fp
TASK = pr358_historical_provenance_false_positive
RESULT = PASS

BRANCH = cursor/pr358-historical-provenance-fp-86aa
PR_NUMBER = 360
PR_URL = https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/360

BASE_COMMIT = 19f166ebe43d8d148c6488ad3073d725cc74a6e3
IMPLEMENTATION_COMMIT = c82f66db77b0c1107e151dc8a78420aad4765661
DOCS_COMMIT = 3f1000847067de835989ced2ab895f012b97138a
REMOTE_HEAD = 3f1000847067de835989ced2ab895f012b97138a

ROOT_CAUSE = detectLlmProvenanceViolations treated soft local_diagnostic_stage11_banner as standalone fresh-execution claim
FIX = gate soft Stage 1 banner — only violate when combined with ≥1 hard provenance/execution claim

FOCUSED_TESTS = PASS 22/22
FULL_CONTROL_CENTER_TESTS = PASS 326/326
STAGE2A_REGRESSION = PASS 116/116
CHAT_REGRESSIONS = PASS 57/57
SECURITY_REGRESSION = PASS
HISTORICAL_DISCUSSION_ALLOWED = YES
FABRICATED_EVIDENCE_STILL_BLOCKED = YES

AUTHORITY_EXPANDED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
ZERO_TEST_PASS_ISSUE_FIXED = NO (deferred by design)

MERGED = NO
SYNC_RUN = NO
INSTALLER_BUILT = NO
REAL_MACHINE_ACTIONS = NO

OPENAI_MD_PATH = openai.md
NEXT_ACTION = OpenAI Supervisor review
```

---

## What changed

- `control-center/lib/llm-provenance-guard.js` — soft banner gated
- `control-center/test/rick-chat-diagnostic-provenance.test.js` — regressions 16–22
- `openai.md` — permanent OpenAI continuation handoff

## Human attention

**YES** — OpenAI Supervisor review of PR #360; do not merge from agent; do not sync/install from this run.

## Next action

OpenAI Supervisor review of PR #360.
