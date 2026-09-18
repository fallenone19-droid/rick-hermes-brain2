# Run Identity
- date/time: 2026-09-18T12-20-36Z
- runId: `phase12-15-test-only-replacement`
- stageId: `phase12-15-stray-assert-test-only`
- RICK_MODE: NORMAL_DEVELOPMENT
- NIGHT_SHIFT: SESSION_COMPLETE (not restarted)
- branch: `cursor/phase12-15-stray-assert-test-only-8b32`
- base: `5a5dbcc6344616abf1e71557445656e08f8d71d6` (current origin/main)
- head: `1e96e9662d7ef00ea6e6be0558cd95a2add12793`
- replacement PR: #143
- superseded: #114

# PR #114 Audit
Provider: draft · tip `5c74bee1e437` ← base `4753924994ca`

| File | Class |
|------|-------|
| `.hermes/development/night-shift/NIGHT_SHIFT_BACKLOG.json` | UNRELATED_NIGHT_SHIFT_STATE |
| `.hermes/development/night-shift/NIGHT_SHIFT_BACKLOG.md` | UNRELATED_NIGHT_SHIFT_STATE |
| `rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json` | UNRELATED_NIGHT_SHIFT_STATE |
| `scripts/night-shift-ns-p0-001-live-openai-review.ts` | UNRELATED_TOOLING |
| `scripts/phase12-hybrid-smoke.ts` | REQUIRED_TEST_ASSERTION_FIX |
| `scripts/phase13-autonomy-smoke.ts` | REQUIRED_TEST_ASSERTION_FIX |
| `scripts/phase14-capability-audit.ts` | REQUIRED_TEST_ASSERTION_FIX |
| `scripts/phase14-learn-smoke.ts` | REQUIRED_TEST_ASSERTION_FIX |
| `scripts/phase15-command-smoke.ts` | REQUIRED_TEST_ASSERTION_FIX |

Prior human review: `PR114_REVIEW_RESULT=REVISE` · `PR114_CHANGE_CLASS=MIXED` · assertion semantics PASS.

# Replacement PR
- PR **#143** — TEST_ONLY from current main `5a5dbcc`
- No Night Shift backlog/state/tooling
- No fingerprint/registry changes
- No production/runtime/intent changes

# Minimal Diff
Flip stale `!isFactoryStray("skip to phase N")` → `isFactoryStray(...)` with skip-ahead lock messages in the five phase scripts above.

# Canonical STRAY Semantics
- CANONICAL_STRAY_SOURCE: `src/lib/rick-core/intent.ts` → `FACTORY_STRAY_RE` / `isFactoryStray()`; reinforced by `AGENTS.md` + `rick/LOCKED-PLAN.md` phase-by-phase no-skip
- CANONICAL_STRAY_RULE: skip-ahead language matching `skip (ahead )?to phase\s*\d+` / `skip to phase\s*\d+` is STRAY; tool asks (e.g. hybrid_route, open command center) remain non-STRAY
- Production already correct (0-byte intent/agent diff on replacement tip)
- Stale component was smoke/audit expectations only
- CANONICAL_SEMANTICS_IDENTIFIED = PASS
- ASSERTION_MATCHES_CANONICAL_SEMANTICS = PASS

# Tests
- smoke:phase12 PASS
- smoke:phase13 PASS
- smoke:phase14 PASS (+ capability audit ran)
- smoke:phase15 PASS

# Regression Tests
- security:regression PASS
- smoke:autonomy-enforcement PASS
- smoke:rick-approval-gate-ordering-stage1 PASS
- smoke:rick-identity-boundary-stage1 PASS
- smoke:rick-mutation-scope-stage1 PASS
- smoke:rick-action-verification-stage1 PASS
- smoke:rick-business-operations-gate-stage1 PASS
- REGRESSION_STATUS = PASS

# OpenAI Review
(Updated after handoff commit — see final binding in PR body / tip review)

# Exact Hash Binding
See final OpenAI binding on tip after this handoff lands.

# Security / Authority
- PRODUCTION_BEHAVIOR_CHANGED = NO
- AUTHORITY_SEMANTICS_CHANGED = NO
- SECURITY_POLICY_CHANGED = NO
- BUSINESS_OPERATIONS_GATE = CLOSED
- LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
- Authority expansion: none
- TENANT_ISOLATION_VERIFIED = NO

# PR #114 Supersession
- PR114_SUPERSEDED_BY = #143
- Do not merge #114
- History retained

# Merge Eligibility
- AUTO_MERGE = false (`scripts/phase*` AMBIGUOUS)
- MERGE_ELIGIBILITY = READY_FOR_HUMAN_MERGE
- STOP BEFORE MERGE

# Human Attention Required
YES — human merge of #143; close/leave #114 superseded

# Exact Next Action
Michael: review + merge **PR #143**; do not merge **PR #114**.

# Phase12 status
- PHASE12_INVESTIGATION = COMPLETED
- PHASE12_FIX = WAITING_HUMAN_PR_143
