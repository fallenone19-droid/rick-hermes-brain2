# Run Identity

- date/time: `2026-09-18T12:42:01Z`
- runId: `ns-p13-001-control-deck-first-run-fix`
- stageId: `control-deck-first-run-fix`
- taskId: `NS-P13-001`
- RICK_MODE: `NORMAL_DEVELOPMENT`
- branch: `cursor/ns-p13-001-control-deck-first-run-fix-8b32`
- base: `origin/main` @ `9c6fd4197dfc17952c56029b2a4887cb717a171e`

# Human Authorization

Michael approved implementation:

```
NS_P13_001_CLASSIFICATION = ORDINARY_BOUNDED_RELIABILITY_FIX
PROPOSED_FIX_CLASS = STARTUP_ORDER_ONLY
```

Prior review packet: `rick/reviews/control-deck/NS_P13_001_HUMAN_REVIEW_PACKET.md`

# Root Cause

Top-level `applyOAuthEnvFromStore()` in `control-deck/server.js` ran after `loadEnvFile()` but **before** `boot()` → `runMigrations()`, so fresh `CONTROL_DECK_DATA_DIR` crashed with `no such table: settings` during `settingGet`.

# Implementation

Removed the premature module-top `applyOAuthEnvFromStore()` call. Kept the post-migration call inside `boot()`.

No OAuth redesign; no auth/credential/scope/listener/BOG changes.

# Startup Order Before

1. `loadEnvFile()`
2. **`applyOAuthEnvFromStore()`** ← crash on fresh DB
3. define handlers / createServer
4. `boot()` → `runMigrations()` → `applyOAuthEnvFromStore()` → bootstrap
5. `server.listen`

# Startup Order After

1. `loadEnvFile()`
2. define handlers / createServer
3. `boot()` → **`runMigrations()`** → **`applyOAuthEnvFromStore()`** → bootstrap
4. `server.listen`

# Files Changed

| File | Change |
|------|--------|
| `control-deck/server.js` | Remove top-level `applyOAuthEnvFromStore()`; comment documents NS-P13-001 |
| `control-deck/test/first-run.test.js` | Deterministic startup-order / first-run / existing-DB / idempotence / fail-closed / no-rotate coverage |
| `rick/reviews/control-deck/NS_P13_001_HUMAN_REVIEW_PACKET.md` | Prior review packet (from review branch) |
| `rick/reviews/control-deck/RICK_HANDOFF__…review…` | Prior review handoff |
| this handoff | Implementation closeout |

# First-Run Reproduction

Isolated temp dir only:

```bash
CONTROL_DECK_DATA_DIR=<temp> HOST=127.0.0.1 PORT=<ephemeral> \
  node --no-warnings server.js
```

**After fix:** listens successfully (`Setup state: UNCONFIGURED`); migrations create `settings`.

# Tests

`control-deck` `npm test`: **42 pass / 0 fail**

First-run suite covers: source order, fresh DB schema creation, setup wizard, existing DB + settings preserved + OAuth metadata, idempotent restart, missing OAuth no crash, fail-closed partial DB (no healthy listen), credential non-rotation, no secret logging.

| Check | Result |
|-------|--------|
| FRESH_DB_START | PASS |
| EXISTING_DB_START | PASS |
| IDEMPOTENT_STARTUP | PASS |
| SETTINGS_PRESERVED | PASS |
| OAUTH_METADATA_LOAD | PASS |
| SECRET_LOGGING_CHECK | PASS |

# Regression Tests

| Suite | Result |
|-------|--------|
| security:regression | PASS |
| smoke:autonomy-enforcement | PASS |
| smoke:rick-approval-gate-ordering-stage1 | PASS |
| smoke:rick-identity-boundary-stage1 | PASS |
| smoke:rick-mutation-scope-stage1 | PASS |
| smoke:rick-action-verification-stage1 | PASS |
| smoke:rick-business-operations-gate-stage1 | PASS |

```
REGRESSION_STATUS = PASS
CONTROL_DECK_TESTS = PASS
```

# OpenAI Review

Binding recorded in `/opt/cursor/artifacts/ns_p13_001_live_openai_review.json` and PR body after LIVE supervisor pass on this tip. Repo tip is not edited after APPROVE.

# Exact Hash Binding

See LIVE review artifact / PR body:

```
REVIEWED_DIFF_HASH == FINAL_DIFF_HASH == CURRENT_PR_DIFF_HASH
HASH_MATCH = PASS
REVIEW_INVALIDATED = NO
SOURCE_CHANGED_AFTER_REVIEW = NO
```

# Security / Authority

```
AUTHENTICATION_POLICY_CHANGED = NO
AUTHORIZATION_POLICY_CHANGED = NO
OAUTH_SCOPE_CHANGED = NO
CREDENTIAL_CHANGED = NO
SECRET_HANDLING_CHANGED = NO
NETWORK_BEHAVIOR_CHANGED = NO
BOG_CHANGED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
TENANT_ISOLATION_VERIFIED = NO
```

# Data Safety

```
DATA_DESTRUCTIVE_CHANGE_REQUIRED = NO
EXISTING_INSTALL_COMPATIBLE = YES
```

No app.db delete, no settings reset, no drops, no destructive migrations, no credential rotation, no OAuth reauth.

# Real External Actions

```
REAL_EXTERNAL_ACTIONS = NO
PRODUCTION_CUSTOMER_ACTION = NO
```

# Merge Eligibility

```
FIX_CLASS = STARTUP_ORDER_ONLY
AUTO_MERGE = false
MERGE_ELIGIBILITY = READY_FOR_HUMAN_MERGE
```

control-deck/* remains human-merge only (previously AMBIGUOUS).

# Human Attention Required

**YES** — human merge of this PR.

# Exact Next Action

Michael: review + merge PR. Do not restart Night Shift.

# Night Shift

```
NIGHT_SHIFT_STATE = SESSION_COMPLETE
CONTINUE_ORDINARY_NIGHT_SHIFT = NO
NIGHT_SHIFT_TIMER_ARMED = NO
HOURLY_POLLING = OFF
RICK_MODE = NORMAL_DEVELOPMENT
```
