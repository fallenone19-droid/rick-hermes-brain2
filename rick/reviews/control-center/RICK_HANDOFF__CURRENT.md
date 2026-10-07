# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
ARTIFACT_COPY_IS_CANONICAL=NO
STAGE_ID=wake-once-ps51-emdash-parse
RUN_ID=p0-pr421-wake-once-parse-failure-2026-10-07
UPDATED_AT=2026-10-07T14:05:00Z
CURRENT_STAGE=WAITING_SUPERVISOR_THEN_NEW_GATE
```

# Owner bootstrap authorization

```
OWNER_BOOTSTRAP_DECISION=AUTHORIZED
AUTHORIZED_OBJECT=NEW_PARSER_REPAIR_ARTIFACT_ONLY
BOOTSTRAP_EXCEPTION_SCOPE=PARSER_REPAIR_ONLY
BOOTSTRAP_EXCEPTION_REUSABLE=NO
BOOTSTRAP_EXCEPTION_ENDS_AFTER_INSTALL=YES
REQUIRES_NEW_SUPERVISOR_APPROVE=YES
REQUIRES_NEW_HUMAN_GATE_APPROVE=YES
DIRECT_PR421_MERGE_AUTHORIZED=NO
DIRECT_PR417_MERGE_AUTHORIZED=NO
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
```

# Old PR421 post-repair discovery (defined + tested)

```
OLD_PR421_GATE=dhg_95c19940338f38d2
OLD_PR421_APPROVAL=APPROVED_NOT_EXECUTED
OLD_PR421_HEAD=5812b5c0938eee06e5e83e12ed7bcaecf41f1c54
OLD_PR421_COMPLETE=8bfc9502f09d433adfdb1840a71716c72327350632e6d1bf18d75dd9aecbe7a6
OLD_PR421_DISCORD_MESSAGE_ID=1557380424714551342
OLD_PR421_REMINT=NO
OLD_PR421_REAPPROVE=NO
OLD_PR421_SEPARATE_MERGE=NO
OLD_PR421_NEVER_CONSUMED=YES

OLD_PR421_POST_REPAIR_DISCOVERY_BEHAVIOR=
  ONLY after superseding parser-repair HEAD is contained in origin/main:
  offline recovery + approved-resume BOTH detect bound_head ⊂ origin/main
  AND superseding_repair_head ⊂ origin/main
  → markGateStale(SUPERSEDED_WITHOUT_EXECUTION)  [NOT CONSUMED]
  → write superseded_without_execution_receipt_v1 binding:
       old_gate_id, old_head, old_complete,
       superseding_repair_head, observed_origin_main_sha,
       reason=SUPERSEDED_WITHOUT_EXECUTION, consumed_at=null
  → do NOT merge
  → do NOT prepare reconcile branch
  → do NOT create NEW human gate for old PR421
  → do NOT remint/re-approve
  → do NOT set consumed_at
  Gate bind fields + file preserved (status→STALE, stale_reason set).

OLD_PR421_EXECUTION_STATUS=PENDING_SUPERSESSION_UNTIL_NEW_REPAIR_LANDS
OLD_PR421_DUPLICATE_WORK_PREVENTED=YES
SMOKE_SUPERSEDED_WITHOUT_EXECUTION=PASS (wake-consumer §15)
CLOUD_PS51_PARSER_BINARY=ABSENT
```

# Historical PR421 / PR417 (untouched)

```
PR421_GATE_PRESERVED=YES
PR417_GATE=dhg_c67d54fce75528b9
PR417_STATUS=APPROVED
PR417_CONSUMED_AT=null
NO_REMINT_PR417=YES
NO_REAPPROVE_PR417=YES
NO_MANUAL_WAKE_PR417=YES
NO_MANUAL_MERGE_PR417=YES
PR417_TOUCHED=NO
```

# Parser repair contents

```
1) PR421 functional repair (startup reconcile offline APPROVED + STALE_BASE_ADVANCED)
2) PS5.1 no-BOM em-dash → ASCII in wake-once twins
3) ASCII-only regression assert + SUPERSEDED_WITHOUT_EXECUTION path
4) SWE receipt binds: old_gate/old_head/old_complete + superseding_repair_head + observed_origin_main
WAKE_ONCE_ASCII_ONLY_ASSERT=PASS
WAKE_ONCE_TWIN_CONTENT_MATCH=PASS (scripts === control-center/lib)
CLOUD_PS51_PARSER_BINARY=ABSENT (no live PS5.1 ParseFile claim from Cloud)
TEN_MINUTE_WAKE_CURRENT_ATTEMPT=INVALID_AS_ACCEPTANCE
```

# Prior freezes SUPERSEDED / REUSE_FORBIDDEN

```
SUPERSEDED_FREEZE_HEAD=fc9784f7b698b44471a3eae7d624e17aebf9bd53
SUPERSEDED_FREEZE_COMPLETE=64ae042ae748b9b115dfbeb1fc15d4596576f034bcbf7dc9deddb9adc6613f3b
SUPERSEDED_SUPERVISOR=sup_e930b617b162e8cd
SUPERSEDED_GATE=dhg_3bae6cc161a8b2b2
REUSE_FORBIDDEN=YES (tip advanced for SWE receipt bind strengthening)

PRIOR_SUPERSEDED_HEAD=db214dde343c9959adb7a63dc58134bd0e7afbe3
PRIOR_SUPERSEDED_GATE=dhg_c082dfb02ebb12e8
```

# Exact frozen bind — PR422 parser-repair (filled after freeze; tip must not mutate after Supervisor)

```
PR=422
BRANCH=cursor/wake-once-ps51-emdash-parse-4b54
BASE=9b4127774f60cab69b5ceab8112f2e6ea412adef
HEAD=<pending_freeze>
COMPLETE_DIFF_SHA256=<pending_freeze>
SUPERVISOR_REVIEW_ID=<pending>
SUPERVISOR_DECISION=<pending>
GATE_ID=<pending>
GATE_SHA256=<pending>
GATE_STATUS=<pending>
DISCORD_MESSAGE_ID=null
OLD_PR421_GATE_PRESERVED=YES
OLD_PR421_EXECUTION_STATUS=PENDING_SUPERSESSION_UNTIL_NEW_REPAIR_LANDS
PR417_TOUCHED=NO
POST_SUPERVISOR_TIP_MUTATION=NO
CLOUD_PS51_PARSER_BINARY=ABSENT
```

# Next Exact Action

```
Freeze tip → OpenAI Supervisor → mint NEW human gate if APPROVE → Michael Windows live-dispatch with CLI corroboration → Discord APPROVE → bootstrap merge exact HEAD → consume once → sync+activate → prove old PR421 SUPERSEDED_WITHOUT_EXECUTION (receipt binds) + PR417 STALE_BASE_ADVANCED; never CONSUMED old PR421.
```
