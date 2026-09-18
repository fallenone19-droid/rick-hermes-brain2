# NS-P13-001 — Control Deck First-Run Crash Human Review Packet

**Status:** REVIEW ONLY — implementation not started  
**Date:** 2026-09-18T12:35:43Z  
**Task:** NS-P13-001  
**RICK_MODE:** NORMAL_DEVELOPMENT  
**Night Shift:** SESSION_COMPLETE (not restarted)

---

## Verdict

```
ROOT_CAUSE_VERIFIED = YES
PROPOSED_FIX_CLASS = STARTUP_ORDER_ONLY
NS_P13_001_CLASSIFICATION = ORDINARY_BOUNDED_RELIABILITY_FIX
IMPLEMENTATION_STARTED = NO
HUMAN_ATTENTION_REQUIRED = YES
```

Minimum proposed fix: remove the **module-top** `applyOAuthEnvFromStore()` call in `control-deck/server.js` (line 66). Keep the existing call inside `boot()` **after** `runMigrations()`.

Do **not** change OAuth scopes, credential storage semantics, auth policy, listen bind, or BOG.

---

## Failure Reproduction

### FAILURE_COMMAND

```bash
cd control-deck
CONTROL_DECK_DATA_DIR=$(mktemp -d) PORT=4396 HOST=127.0.0.1 LICENSE_BYPASS=false \
  node --no-warnings server.js
```

Also fails:

```bash
cd control-deck && npm test   # first-run suite
node --test test/first-run.test.js
```

### FAILURE_STACK (isolated temp dir)

```
Error: no such table: settings
    at settingGet (control-deck/lib/db.js:67:23)
    at getPublicConfig (control-deck/lib/oauth-store.js:32:5)
    at applyOAuthEnvFromStore (control-deck/lib/oauth-store.js:117:67)
    at control-deck/server.js:66:1
```

### Facts

| Field | Value |
|-------|-------|
| FIRST_FAILING_FUNCTION | `settingGet` (via `getPublicConfig` → `applyOAuthEnvFromStore`) |
| DATABASE_PATH | `$CONTROL_DECK_DATA_DIR/app.db` (fresh empty file created by `getDb()`) |
| MISSING_TABLE | `settings` |
| CALL_ORDER | `loadEnvFile()` → **top-level `applyOAuthEnvFromStore()`** → (never reaches `boot()` / `runMigrations()`) |

### Contrast — existing migrated DB

Pre-running `runMigrations()` then starting `server.js` with the same data dir → listens successfully (`Setup state: UNCONFIGURED`). Other suite tests pass because `withTestServer` / connectors tests migrate **before** spawn/import.

---

## Root Cause

OAuth/session environment hydration (`applyOAuthEnvFromStore`) reads settings keys through `settingGet` / `getPublicConfig` / `getSecret` **before** migration `001_initial` creates the `settings` table.

On first-run with empty `CONTROL_DECK_DATA_DIR`:

1. `getDb()` creates empty `app.db` + WAL
2. Top-level `applyOAuthEnvFromStore()` queries `settings`
3. SQLite throws `no such table: settings`
4. Process exits before `boot()` → `runMigrations()` → `server.listen`

Hypothesis confirmed: **OAuth/env lookup before Control Deck persistence schema is ready.**

---

## Current Startup Order

Exact current order in `control-deck/server.js`:

1. **ENTRYPOINT** — `node server.js` (or `npm start`)
2. Module imports (`db.js`, `oauth-store.js`, auth, etc.) — no schema yet
3. **`loadEnvFile()`** — optional `.env`
4. **`applyOAuthEnvFromStore()`** ← **fails on fresh DB**
5. Bind constants (`PORT`/`HOST`)
6. Define `boot()`, handlers, `http.createServer(...)`
7. **`boot()`** (never reached on fresh crash):
   - `runMigrations()` → **SETTINGS_TABLE_CREATION** (migration v1)
   - `applyOAuthEnvFromStore()` (again)
   - `settingSet` / optional seed / `insertSystemEvent("BOOT", …)`
8. **`server.listen(HOST, PORT)`** (unless `CD_TEST_MODE=1`)

---

## Proposed Startup Order (minimal)

1. ENTRYPOINT
2. Module imports
3. `loadEnvFile()`
4. ~~Remove top-level `applyOAuthEnvFromStore()`~~
5. Define server / handlers
6. **`boot()`:**
   - `DATABASE_OPEN` via `getDb()` inside migrations
   - **`runMigrations()`** → create `settings` (+ other tables)
   - **`applyOAuthEnvFromStore()`** (only after schema)
   - remaining bootstrap (`settingSet`, seed if configured, BOOT event)
7. **`server.listen`**

Optional defense-in-depth (not required for minimum fix): make `settingGet` fail soft when `settings` missing — prefer **not** if order fix alone is enough.

---

## Proposed Fix Class

```
PROPOSED_FIX_CLASS = STARTUP_ORDER_ONLY
```

| Option | Fit |
|--------|-----|
| A. STARTUP_ORDER_ONLY | **Preferred** — delete premature top-level call; keep post-migration call in `boot()` |
| B. SAFE_READ_BEFORE_SCHEMA_GUARD | Optional hardening only |
| C. IDEMPOTENT_SCHEMA_INITIALIZATION | Already true for migrations; not the bug |
| D. DATABASE_MIGRATION_CHANGE | Not required |
| E. AUTH/OAUTH_POLICY_CHANGE | **Forbidden** for this fix |
| F. OTHER | N/A |

---

## Security / Authority Analysis

Would the minimum fix change:

| Concern | Change? |
|---------|---------|
| AUTHENTICATION_POLICY | NO |
| AUTHORIZATION_POLICY | NO |
| OAUTH_SCOPES | NO |
| CREDENTIAL_STORAGE | NO |
| SECRET_HANDLING | NO |
| SESSION_AUTHORITY | NO |
| NETWORK_LISTENERS | NO (still `HOST`/`PORT` as today) |
| BUSINESS_OPERATIONS_GATE | NO |
| STANDING_AUTHORITY | NO |

`applyOAuthEnvFromStore` still only copies store→`process.env` after schema exists; no scope/permission/credential rotation change.

---

## Data Safety / Existing Install Compatibility

Proposed fix does **not** require:

- deleting `app.db`
- resetting settings
- dropping tables
- destructive migration
- overwriting user config
- credential rotation
- OAuth reauthorization
- production data migration

```
DATA_DESTRUCTIVE_CHANGE_REQUIRED = NO
EXISTING_INSTALL_COMPATIBLE = YES
```

Existing installs already have `settings` (top-level call currently succeeds). Removing it only affects load order; `boot()` still hydrates env after migrations (idempotent).

---

## Proposed Files To Change (future implementation — not this run)

| FILE | WHY | EXPECTED_CHANGE | RISK |
|------|-----|-----------------|------|
| `control-deck/server.js` | Premature top-level OAuth hydrate | Remove line 66 `applyOAuthEnvFromStore()`; keep call inside `boot()` after `runMigrations()` | Low |
| `control-deck/test/first-run.test.js` | Prove fresh install boots | Assert setup wizard + optionally assert process stays alive / no `no such table` | Low |
| `control-deck/test/*` (new or extend) | Deterministic order / idempotence / existing DB | Add coverage for items 1–20 below | Low |

Out of scope unless human expands authorization:

- `control-deck/lib/oauth-store.js` (policy/scopes)
- `control-deck/lib/auth.js`
- migration SQL content
- listen bind / firewall / BOG

Optional later: `control-deck/lib/db.js` soft-guard on missing `settings` — only if human wants defense-in-depth.

---

## Future Test Plan (implementation run)

Deterministic coverage planned (≥20):

1. Brand-new Control Deck DB starts successfully  
2. Settings table absent initially  
3. Migrations/schema init create required table before settings read  
4. `applyOAuthEnvFromStore` runs only after required schema exists  
5. Existing DB startup still works  
6. Repeated startup is idempotent  
7. Existing settings preserved  
8. Missing OAuth settings do not crash  
9. Configured OAuth metadata loads correctly  
10. No OAuth secret values logged  
11. Schema initialization does not rotate credentials  
12. Failed schema init fails closed  
13. Partially initialized DB handled safely  
14. Migration failure does not start server in misleading healthy state  
15. Control Deck tests remain PASS  
16. Security regression remains PASS  
17. Auth/authority semantics unchanged  
18. No network policy change  
19. No BOG change  
20. No production/customer action  

```
TEST_COUNT_PLANNED = 20
```

---

## Classification Decision

```
NS_P13_001_CLASSIFICATION = ORDINARY_BOUNDED_RELIABILITY_FIX
```

Allowed because the proposed change is limited to safe startup/schema/read ordering and does not change auth/security/credential/authority semantics.

**Note:** Path is still under `control-deck/*` (historically AMBIGUOUS for Night Shift auto-merge). Daytime human-authorized implementation may proceed as ordinary bounded reliability; Night Shift must **not** auto-merge without human authorization.

---

## Real External Actions

```
REAL_EXTERNAL_ACTIONS = NO
PRODUCTION_CUSTOMER_ACTION = NO
OAUTH_LIVE_CALLS = NO (review only)
```

---

## Exact Next Action

Michael: authorize implementation of **STARTUP_ORDER_ONLY** fix (remove top-level `applyOAuthEnvFromStore` in `server.js`) under daytime NORMAL_DEVELOPMENT, or request packet revision. Do **not** restart Night Shift.

---

## Walls (preserved)

```
RICK_MODE = NORMAL_DEVELOPMENT
NIGHT_SHIFT_STATE = SESSION_COMPLETE
HOURLY_POLLING = OFF
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
TENANT_ISOLATION_VERIFIED = NO
```
