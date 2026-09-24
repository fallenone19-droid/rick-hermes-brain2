# RICK HANDOFF — provenance-claim-classifier-repair

**Stage:** `provenance-claim-classifier-repair`  
**RunId:** `run_prov_claim_clf_9b5f`  
**Timestamp:** `2026-09-24T19-06-02Z`  
**Status:** WAITING_HUMAN (DO NOT MERGE · OpenAI Supervisor review next)

---

## Report

```
STAGE = provenance-claim-classifier-repair
TASK = provenance_claim_classifier_repair
RESULT = PASS

BRANCH = cursor/provenance-claim-classifier-repair-9b5f
PR_NUMBER = 361
PR_URL = https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/361

BASE_COMMIT = a9866894f4dfaa04b9655ecd7131b5e34d2ef912
IMPLEMENTATION_COMMIT = d7d7937c85a907bf8d9f64d61338d15368e4331a

ROOT_CAUSE = soft report-format tokens (evidence_block_ldiag / git_tool_ldiag / probes_executed / tools_invoked_line / probe_proof / PROBE_EVIDENCE= / etc.) independently triggered provenance blocks; PR #360 banner gate was insufficient
FIX = class-level claim classifier — HARD current/fresh assertions still block; SOFT format tokens only count as positive current assertions (not explanatory/denial/education/quote); no broad historical bypass

SOFT_PATTERNS_NO_LONGER_STANDALONE_BLOCKERS = YES
HARD_CURRENT_CLAIMS_STILL_BLOCKED = YES
HISTORICAL_EXPLANATION_ALLOWED = YES
DENIAL_TEXT_ALLOWED = YES
FORMAT_EDUCATION_ALLOWED = YES

FOCUSED_TESTS = PASS 34/34
FULL_CONTROL_CENTER_TESTS = PASS 338/338
STAGE2A_REGRESSION = PASS 116/116
CHAT_REGRESSIONS = PASS 69/69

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

- `control-center/lib/llm-provenance-guard.js` — claim classifier (hard vs soft + local discourse)
- `control-center/test/rick-chat-diagnostic-provenance.test.js` — required scenarios 23–34; preserved 1–22
- `openai.md` — permanent OpenAI continuation handoff

## Human attention

**YES** — OpenAI Supervisor review of PR #361; do not merge from agent; do not sync/install from this run.

## Next action

OpenAI Supervisor review of PR #361.
