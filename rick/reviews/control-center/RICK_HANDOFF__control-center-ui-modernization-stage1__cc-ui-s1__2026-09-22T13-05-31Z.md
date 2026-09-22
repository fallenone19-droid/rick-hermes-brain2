# RICK HANDOFF — Control Center UI Modernization Stage 1

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center-ui-modernization-stage1__cc-ui-s1__2026-09-22T13-05-31Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center-ui-modernization-stage1 / IMPLEMENTED / HUMAN_MERGE_REQUIRED
NEXT ACTION: Michael human-merges PR #333 (Origin token scope still blocks autonomous merge); sync Windows desktop after merge
```

## Status

| Field | Value |
| --- | --- |
| APPROVAL | APPROVE_RICK_COMMAND_CENTER_UI_MODERNIZATION_STAGE_1 |
| PR_NUMBER | **333** |
| PR_HEAD | `4bd7b9af14507c261d39d95dc354ec109daa9b77` |
| BASE_MAIN | `7ad9d18eb85dd5b0c338f70e4b96b9991e06f6fa` |
| REVIEWED_DIFF_HASH | `806ffae692a3291601cea1436f8f0400a5e1033dcee3cd7bca716eab5eeb071c` |
| CURRENT_TIP_DIFF_HASH | `806ffae692a3291601cea1436f8f0400a5e1033dcee3cd7bca716eab5eeb071c` |
| HASH_MATCH | PASS (self) |
| OPENAI_DECISION | NOT_BOUND_THIS_RUN |
| HUMAN_MERGE_REQUIRED | YES |
| PR_MERGED | NO |
| TESTS | control-center 64/64 pass |

## Walls preserved (unchanged)

- BUSINESS_OPERATIONS_GATE = CLOSED
- LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
- NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY = PARKED_HUMAN
- SPEND / PUBLISH / DEPLOY = DISABLED
- No Permission Boundary Verification / AI Factory / Stage 2 roadmap
- PR #314 / #315 untouched
- No fake income / approvals / agent activity / project completion

## UI structure changed

### Shell
- Left sidebar with icons; groups: **Command** · **Business** · **System**
- Top header with page title + wall pills
- Premium dark navy/charcoal + electric cyan accents

### Top-level IA (Command)
1. Home → `/`
2. Rick → `/chat`
3. Tasks → `/tasks`
4. Projects → `/projects`
5. Agents → `/multi-ai` (label Agents; route preserved)
6. Approvals → `/approvals`

### Business (grouped)
Income · Reports · Money Goals · Budget / Spending · Ads · Opportunities

### System (grouped)
Overview · Night Shift · Sync & Repair · Logs · Runtime / Health · Settings · Rick Activity · Task Command  
Advanced technical pages remain on System hub.

### Key screens modernized
- **Home**: Mission Control command console, summary strip (active work / approvals / agent readiness / opportunities), current work, live agents, business snapshot, attention-when-needed, System Sync truth block
- **Rick**: flagship chat + side context (tasks / projects / approvals)
- **Agents**: 32-agent card control room (no second runtime)
- **Tasks**: Planned / Active / Waiting / Completed grouping + filters
- **Projects / Approvals / System**: cleaner cards and organized hubs

## Invariants preserved

- Existing routes and handlers intact
- Truthful empty states (NOT CONNECTED, NO DATA, UNKNOWN ≠ healthy, PARKED_HUMAN, ORIGIN_TOKEN_SCOPE)
- Bind/approval paths unchanged
- `NAV_GROUPS` still includes unlocked `/multi-ai`
- Single Control Center; single multi-agent runtime

## Evidence

- Automated: `control-center` test suite 64/64 including `stage1-ui-modernization.test.js`
- Manual: Home / Rick / Agents / Tasks / System screenshots + nav demo video under `/opt/cursor/artifacts/cc_ui_stage1_*`

## Out of scope / next

This is UI Stage 1 only (look-and-feel + IA).  
Do **not** start Permission Boundary, AI Factory, or Stage 2 from this PR.  
Optional follow-up: exact-tip OpenAI bind for PR #333 if Michael wants the standard review packet before merge.
