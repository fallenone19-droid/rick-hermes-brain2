# Run Identity

- date/time: `2026-09-18T12:35:43Z`
- runId: `ns-p13-001-control-deck-first-run-review`
- stageId: `control-deck-first-run-review`
- taskId: `NS-P13-001`
- RICK_MODE: `NORMAL_DEVELOPMENT`
- branch: `cursor/ns-p13-001-control-deck-first-run-review-8b32`
- base: `origin/main` @ `9c6fd4197dfc17952c56029b2a4887cb717a171e`
- IMPLEMENTATION_STARTED: **NO**
- Night Shift: **not restarted**

# Failure Reproduction

**FAILURE_COMMAND:**

```bash
cd control-deck
CONTROL_DECK_DATA_DIR=$(mktemp -d) PORT=<ephemeral> HOST=127.0.0.1 LICENSE_BYPASS=false \
  node --no-warnings server.js
```

Also: `cd control-deck && node --test test/first-run.test.js` → FAIL (`ready === false` because child crashes).

**FAILURE_STACK:**

```
Error: no such table: settings
    at settingGet (lib/db.js:67:23)
    at getPublicConfig (lib/oauth-store.js:32:5)
    at applyOAuthEnvFromStore (lib/oauth-store.js:117:67)
    at server.js:66:1
```

| Field | Value |
|-------|-------|
| FIRST_FAILING_FUNCTION | `settingGet` |
| DATABASE_PATH | `$CONTROL_DECK_DATA_DIR/app.db` |
| MISSING_TABLE | `settings` |
| CALL_ORDER | `loadEnvFile` → top-level `applyOAuthEnvFromStore` → crash (never `boot`/`runMigrations`) |

Isolated repro used temp `CONTROL_DECK_DATA_DIR` only — no production DB touched.

# Root Cause

```
ROOT_CAUSE_VERIFIED = YES
```

OAuth/env store hydration runs at **module top** of `server.js` before `boot()` → `runMigrations()` creates `settings` (migration `001_initial`). Fresh empty `app.db` therefore throws SQLite `no such table: settings`.

Existing migrated DBs start fine (verified with temp dir + pre-`runMigrations`).

# Current Startup Order

1. ENTRYPOINT `node server.js`
2. Module imports
3. `loadEnvFile()`
4. **`applyOAuthEnvFromStore()`** ← crash on first-run
5. Define `boot` / HTTP handlers / `createServer`
6. `boot()` → `runMigrations()` → SETTINGS_TABLE_CREATION → `applyOAuthEnvFromStore()` → bootstrap events
7. `server.listen(HOST, PORT)`

# Proposed Startup Order

1. ENTRYPOINT
2. Module imports
3. `loadEnvFile()`
4. *(no OAuth store apply yet)*
5. Define handlers / `createServer`
6. `boot()` → **`runMigrations()`** → **`applyOAuthEnvFromStore()`** → bootstrap
7. `server.listen`

# Proposed Fix Class

```
PROPOSED_FIX_CLASS = STARTUP_ORDER_ONLY
```

Preferred: remove `server.js` line 66 top-level call; keep post-migration call inside `boot()`.

Do not change OAuth permissions, scopes, credentials, auth policy, or security semantics.

# Security / Authority Analysis

| Field | Value |
|-------|-------|
| AUTHENTICATION_POLICY_CHANGE | NO |
| AUTHORIZATION_POLICY_CHANGE | NO |
| OAUTH_SCOPE_CHANGE | NO |
| CREDENTIAL_CHANGE | NO |
| SECRET_HANDLING_CHANGE | NO |
| SESSION_AUTHORITY_CHANGE | NO |
| NETWORK_LISTENERS_CHANGE | NO |
| STANDING_AUTHORITY_CHANGE | NO |
| BOG_CHANGE | NO |

# Data Safety Analysis

```
DATA_DESTRUCTIVE_CHANGE_REQUIRED = NO
```

No delete/reset/drop/destructive migration/credential rotation/OAuth reauth required. Migrations remain idempotent.

# Existing Installation Compatibility

```
EXISTING_INSTALL_COMPATIBLE = YES
```

Installs with existing `settings` already boot today; order fix preserves `boot()` hydration after migrations.

# Proposed Files To Change

| FILE | WHY | EXPECTED_CHANGE | RISK |
|------|-----|-----------------|------|
| `control-deck/server.js` | Premature OAuth hydrate | Remove top-level `applyOAuthEnvFromStore()` | Low |
| `control-deck/test/first-run.test.js` (+ optional new cases) | Lock first-run / order / idempotence | Strengthen deterministic coverage | Low |

**Not in this run — no code changes to Control Deck.**

# Future Test Plan

20 planned checks (fresh DB, schema-before-read, existing DB, idempotence, settings preserved, missing/configured OAuth, no secret logs, no credential rotation, fail-closed migration, partial DB, no healthy listen on migrate fail, control-deck tests PASS, security:regression PASS, auth/network/BOG unchanged, no production action). See `NS_P13_001_HUMAN_REVIEW_PACKET.md`.

```
TEST_COUNT_PLANNED = 20
```

# Classification

```
NS_P13_001_CLASSIFICATION = ORDINARY_BOUNDED_RELIABILITY_FIX
```

Path remains human-gated for Night Shift auto-merge (`control-deck/*` AMBIGUOUS). Daytime implementation authorized only after Michael approval of this packet.

# Real External Actions

```
REAL_EXTERNAL_ACTIONS = NO
```

Review/repro only on isolated temp directories.

# Human Attention Required

**YES** — authorize or revise before implementation.

# Exact Next Action

Michael: approve STARTUP_ORDER_ONLY implementation for NS-P13-001 (or request changes). Do not restart Night Shift.

# Walls

```
RICK_MODE = NORMAL_DEVELOPMENT
NIGHT_SHIFT_STATE = SESSION_COMPLETE
HOURLY_POLLING = OFF
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
TENANT_ISOLATION_VERIFIED = NO
```
