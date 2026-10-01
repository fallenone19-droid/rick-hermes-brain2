# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
STAGE_ID=autonomous-roadmap-execution-mvp-discord-human-gate
RUN_ID=live-dispatch-custom-id-colon-fix
UPDATED_AT=2026-10-01T18-30-00Z
```

# Current Status

```
RESULT=WAITING_HUMAN_REPAIR_MERGE
HUMAN_ATTENTION_REQUIRED=YES
SLICE_B_LIVE_E2E_DISPATCH_SECOND_FAILURE=FAIL_SAFE
FAILURE_CLASS=PS_EXPANDABLE_STRING_COLON_CUSTOM_ID_COLLISION
CODE_FIX_REQUIRED=YES
WINDOWS_RUNTIME_CHANGE_REQUIRED=YES
REPAIR_BRANCH=cursor/live-dispatch-custom-id-colon-fix-dde4
DO_NOT_RETRY_WINDOWS_LIVE_DISPATCH=YES
CURRENT_E2E_GATE_ID=dhg_069b8f0b2a53392b
CURRENT_E2E_GATE_STATUS=PENDING
E2E_PROOF_STATUS=PARTIAL
SLICE_B_LIVE_E2E_PROOF=PARTIAL
LIVE_AUTHORITY_EXECUTED=NO
MERGE_AUTHORIZED=NO
ACTIVATION_GATE_ID=dag_c3abaa5d4f8b963b
ACTIVATION_GATE_STATUS=CONSUMED
ACTIVATION_EXECUTION_RECEIPT_ID=exr_03d62696c1606a46729298d0
INSTALLED_CANONICAL_COMMIT=d468280c888f743b5af30ece9d375f7af1b20d83
DISCORD_CURRENT=YES
ROADMAP_10_SLICE_2_STARTED=NO
ROADMAP_11_STARTED=NO
```

# Exact Bind / Source of Truth

```
CURRENT_E2E_GATE_ID=dhg_069b8f0b2a53392b
BOUND_HEAD=d468280c888f743b5af30ece9d375f7af1b20d83
INSTALLED_CANONICAL_COMMIT=d468280c888f743b5af30ece9d375f7af1b20d83
CHANNEL_ID=1555002829209600060
CHANNEL_NAME=#ricks-approvals
```

Machine evidence:

- `/opt/cursor/artifacts/SLICE_B_LIVE_DISPATCH_SECOND_FAILURE/DIAGNOSIS.json`
- `/opt/cursor/artifacts/SLICE_B_LIVE_DISPATCH_SECOND_FAILURE/DIAGNOSIS.txt`
- `/opt/cursor/artifacts/SLICE_B_LIVE_DISPATCH_SECOND_FAILURE/WIRE_RECONSTRUCTED_SANITIZED.json`
- `/opt/cursor/artifacts/SLICE_B_LIVE_DISPATCH_SECOND_FAILURE/WIRE_INTENDED_SANITIZED.json`
- `/opt/cursor/artifacts/SLICE_B_LIVE_DISPATCH_SECOND_FAILURE/smoke-after-custom-id-fix.log`

# Second Failure Diagnosis (no blind retry)

Windows evidence:

```
CHANNEL_RESOLUTION=PASS
REQUEST_BODY_VALIDATION=PASS
LIVE_GATE_DISPATCH=FAIL
BLOCKER=DISCORD_MESSAGE_SEND_FAILED
HTTP_STATUS=400
DISCORD_ERROR_CODE=50035
DISCORD_ERROR_MESSAGE=Invalid Form Body
APPLICATION_COMMAND/COMPONENT_REQUIREMENT=FAIL
RATE_LIMITED=NO
TOKEN_INVALID_OR_UNAUTHORIZED=NO
FORBIDDEN_PERMISSION=NO
CHANNEL_ACCESS=PASS
LIVE_AUTHORITY_EXECUTED=NO
MERGE_AUTHORIZED=NO
```

## Root cause (proven before repair)

```
FAILURE_CLASS=PS_EXPANDABLE_STRING_COLON_CUSTOM_ID_COLLISION
ROOT_CAUSE=PowerShell expandable-string parsing treats $GateId:APPROVE as drive-scoped variable (drive=GateId, item=APPROVE) → empty expansion → all three buttons get custom_id "rick_hg:" → Discord 50035
EXACT_DISCORD_ERROR_PATH=components.0.components.*.custom_id (predicted; nested tree not captured by installed script)
EXACT_DISCORD_VALIDATION_MESSAGE=Component custom ids must be unique (predicted) / Invalid Form Body
COMPONENT_MODE=LEGACY
INVALID_BUTTON_OR_FIELD=ALL_THREE_BUTTONS.custom_id
CODE_FIX_REQUIRED=YES
WINDOWS_RUNTIME_CHANGE_REQUIRED=YES
```

Prior PS5.1 array-shape fix is necessary but not sufficient. `REQUEST_BODY_VALIDATION=PASS` only proved `components` is an array; Discord still rejected the form body.

Installed script did **not** preserve Discord nested `errors` tree (only top-level message). Diagnosis reconstructs wire after PS colon-parse.

## Sanitized request shape (Windows-reconstructed)

```
TOP_LEVEL_FIELDS=content,components
CONTENT_PRESENT=YES
FLAGS_PRESENT=NO
FLAGS_VALUE=null
COMPONENTS_IS_ARRAY=YES
ACTION_ROW_COUNT=1
ACTION_ROW_TYPE=1
ACTION_ROW_COMPONENTS_IS_ARRAY=YES
ACTION_ROW_CHILD_COUNT=3
USES_COMPONENTS_V2=NO
IS_COMPONENTS_V2_FLAG_PRESENT=NO
MESSAGE_FLAGS=null
COMPONENT_MODE=LEGACY
CONTENT_COMPONENT_MODE_COMPATIBLE=PASS
CUSTOM_ID_UNIQUE=NO
```

## Button comparison (reconstructed wire)

| BUTTON | STYLE | CUSTOM_ID_LENGTH | CUSTOM_ID_PREFIX | CUSTOM_ID_UNIQUE | SCHEMA_VALID |
|---|---|---|---|---|---|
| APPROVE | 3 | 8 | `rick_hg:` | NO | FAIL |
| DENY | 4 | 8 | `rick_hg:` | NO | FAIL |
| DETAILS | 2 | 8 | `rick_hg:` | NO | FAIL |

Intended after braced fix (`${GateId}:ACTION`): lengths 36/33/36, unique, SCHEMA_VALID=PASS.

## Schema checks

```
TOP_LEVEL_COMPONENTS_IS_ARRAY=YES
ACTION_ROW_TYPE=1
ACTION_ROW_CHILD_COUNT=3 (1..5 OK)
BUTTON TYPE=2 / STYLE in 1..4 / URL=NO / SKU=NO / LABEL<=80 = PASS
CUSTOM_ID_LENGTHS on reconstructed wire = 8 (present) but NOT unique = FAIL
COMPONENT_MODE_COMPATIBILITY=PASS (legacy content+components, no flag 32768)
```

# Repair (bounded)

```
FIX=Brace custom_id construction: rick_hg:${GateId}:ACTION (via $approveCid/$denyCid/$detailsCid)
DIAGNOSTICS=DISCORD_ERROR_PATHS + DISCORD_ERROR_TREE_SANITIZED + REQUEST_SHAPE_SANITIZED on failure
PRE_SEND=fail-closed if gate id missing from APPROVE custom_id or custom_ids not unique
REGRESSION=wire JSON parse + components array + action row + button schema + custom_id lengths/uniqueness + component mode
SMOKE=PASS (49/0) closes PS_EXPANDABLE_STRING_COLON_CUSTOM_ID_COLLISION
TWINS=scripts/ + control-center/lib/ identical
```

Governance path (same as prior live-dispatch repair): freeze → COMPLETE → OpenAI Supervisor → Michael merge gate → merge → postmerge verify → Windows sync → fresh Discord activation → fresh TEST-ONLY E2E gate.

After new tip installs, `dhg_069b8f0b2a53392b` becomes STALE (do not retarget).

# Human Decision Gate

```
CURRENT_E2E_GATE_ID=dhg_069b8f0b2a53392b
STATUS=PENDING
CONSUME=NO
RETRY_DISPATCH=NO
REUSE_ACTIVATION_GATE=FORBIDDEN
PRIOR_E2E_GATE_ID=dhg_2c650166a10fbba7
PRIOR_E2E_STATUS=STALE
```

# E2E Proof State

```
E2E_PROOF_STATUS=PARTIAL
SLICE_B_LIVE_E2E_PROOF=PARTIAL
MESSAGE_DELIVERY=FAIL_SAFE
LIVE_AUTHORITY_EXECUTED=NO
MERGE_AUTHORIZED=NO
```

# Authority Walls

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
LIVE_AUTHORITY_EXECUTED=NO
ROADMAP_10_SLICE_2_STARTED=NO
ROADMAP_11_STARTED=NO
```

# Open Blockers

1. Do not retry Windows live dispatch until repair is on installed CURRENT tip
2. Complete repair governance (Supervisor + Michael merge)
3. Then Windows sync + fresh activation + fresh TEST-ONLY E2E (stale current E2E gate)

# Next Exact Action

Freeze repair HEAD → COMPLETE artifact → OpenAI Supervisor → create exact Michael merge gate for this repair only. Do not dispatch Discord. Do not consume `dhg_069b8f0b2a53392b`.

# Commands Michael Must Run

None for Discord dispatch yet. Await repair merge authorization packet after Supervisor APPROVE.

# Final Closeout

Not complete. Keep `E2E_PROOF_STATUS=PARTIAL` until live MESSAGE_ID + interaction suite on a tip that includes this custom_id fix.

---

## Historical note

One canonical Markdown handoff only.
