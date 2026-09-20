# RICK HANDOFF — Slice A3 tenant isolation certification runtime display repair

**Classification:** FINAL_PREMERGE_OPENAI_HASH_BIND / WAITING_HUMAN  
**Stage:** `canonical-repo-runtime-integration` (Slice A3 repair)  
**Canonical handoff for this run (exactly one).**  
**Artifact mirror:** `/opt/cursor/artifacts/RICK_HANDOFF__canonical-repo-runtime-integration__a3-tenant-cert-runtime-display-79641104__2026-09-20T20-16-00-000Z.md`

---

# Run Identity

```
STAGE_ID = canonical-repo-runtime-integration
SUBSTAGE = SLICE_A3_TENANT_CERT_RUNTIME_DISPLAY_REPAIR
RUN_ID = a3-tenant-cert-runtime-display-79641104
TIMESTAMP = 2026-09-20T20-16-00-000Z
AUTHORIZATION = APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI
CANONICAL_REPO = michael-hall/rick-hermes-brain2
CURRENT_MAIN = ef19bcf57f6991c5ee54fdef4d2d66fadb09e528
PR = #302
PR_URL = https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/302
PR_HEAD = (see OpenAI bind section — final tip after this handoff commit)
```

---

# Diagnosis (origin/main + real Windows)

```
CANONICAL_GAP04_EXISTS = YES
CANONICAL_HRS_EXISTS = YES
WINDOWS_GAP04_EXISTS_BEFORE_REPAIR = NO
WINDOWS_HRS_EXISTS_BEFORE_REPAIR = NO
TENANT_ISOLATION_CERTIFICATION_ACTUALLY_REVOKED = NO
ROOT_CAUSE = WINDOWS_RUNTIME_MISSING_TENANT_ISOLATION_CERT_EVIDENCE_UNDER_RICKROOT
```

Canonical Stage 605 GAP_04 / HRS exist on `origin/main` under
`rick/reviews/rick-tenant-isolation-verification-stage1/`.

Windows destination-only runtime (Desktop sync) does **not** install that
reviews tree under `rickRoot()`. Control Center resolver previously required
GAP04 then HRS under `rickRoot()`; both absent → fail-closed →
`TENANT_ISOLATION_VERIFIED=NO` despite Stage 605 COMPLETE.

BOM manifest reader and launcher sqlite repairs remain intact on main
(`ef19bcf`). Walls in runtime manifest remain CLOSED / NOT_AUTHORIZED / NO.

---

# Selected architecture

```
SELECTED_CERT_RUNTIME_ARCHITECTURE = MANIFEST_EMBED_PLUS_CC_LIB_SNAPSHOT
SELECTED_CERT_RUNTIME_ARCHITECTURE_REASON = Ship immutable Stage 605 GAP_04 display snapshot inside already-archived control-center/lib (destination install) AND embed the same evidence into RICK_RUNTIME_SYNC_MANIFEST.json via sync-hermes; CC resolver prefers manifest then snapshot then GAP04/HRS; fail-closed otherwise. Avoids full reviews-tree copy and avoids A2 bootstrapper change.
```

Resolver priority (first valid wins):

1. `manifest.tenantIsolationCertification`
2. `control-center/lib/tenant-isolation-cert-snapshot.json`
3. GAP_04 durable under `rickRoot`
4. HUMAN_REVIEW_STATUS under `rickRoot`
5. fail-closed → `TENANT_ISOLATION_VERIFIED=NO`

Provenance field: `TENANT_ISOLATION_CERT_SOURCE`.

---

# Repair

```
AUTHORIZED_SCOPE_ONLY = YES
UNEXPECTED_CHANGES = NO
REPAIR_IMPLEMENTED = YES

TENANT_ISOLATION_VERIFIED = YES
ACCEPT_TENANT_ISOLATION_VERIFIED = APPROVED
FINAL_TENANT_ISOLATION_ACCEPTANCE = ISSUED
TENANT_ISOLATION_CERT_SOURCE = control_center_lib_tenant_isolation_cert_snapshot | runtime_sync_manifest.tenantIsolationCertification

TENANT_ISOLATION_ACCEPT_REEXECUTED = NO
TENANT_ISOLATION_CERTIFICATION_MUTATION = NO

WINDOWS_TENANT_CERT_ARTIFACT_INSTALLED = YES
WINDOWS_RUNTIME_MANIFEST_TENANT_CERT_PRESENT = YES

MISSING_CERT_FAIL_CLOSED = YES
MALFORMED_CERT_FAIL_CLOSED = YES
INCOMPLETE_CERT_FAIL_CLOSED = YES

CONTROL_CENTER_RUNTIME_SYNC_MUTATION = NO
CONTROL_CENTER_RUNTIME_SYNC_ENDPOINT_READ_ONLY = YES
RUNTIME_SYNC_POST_ACTION_ENDPOINTS = NONE
RUNTIME_SYNC_AUTH_GATE_PRESERVED = YES

RUNTIME_SYNC_MANIFEST_UTF8_BOM_ACCEPTED = YES
RUNTIME_SYNC_MANIFEST_NORMAL_UTF8_ACCEPTED = YES
RUNTIME_SYNC_MANIFEST_MALFORMED_JSON_NOT_ACCEPTED = YES

START_CONTROL_CENTER_SQLITE_SMOKE_SYNTAX_VALID = YES
NODE_SQLITE_CHECK_PRESERVED = YES
LOCALHOST_ONLY_BIND_PRESERVED = YES
DEFAULT_CONTROL_CENTER_PORT = 8788

RICK_STATUS_CANONICAL_IDENTITY_SOURCE = RUNTIME_SYNC_MANIFEST
STALE_WSL_WORKTREE_HEAD_CAN_OVERRIDE_MANIFEST = NO
RICK_STATUS_ASCII_SAFE = YES
ACTIVE_PHASE_MANIFEST_FALLBACK = YES

GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO
```

`scripts/rick-canonical-sync.ps1` unchanged (blob `329e9e74…` / SHA256 `f4164b31…`).

```
A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED = NO
A3_BOOTSTRAPPER_RESEED_REQUIRED_AFTER_MERGE = NO
```

---

# Suites (this run)

```
WINDOWS_PS51_COMPAT_TEST_STATUS = PASS
SLICE_A3_ANTI_STALE_STATUS_CI_TEST_STATUS = PASS
SLICE_A2_WSL_NATIVE_WRAPPER_TEST_STATUS = PASS
SLICE_A2_WSL_TRANSPORT_TEST_STATUS = PASS
SLICE_A2_REPO_DETECTION_TEST_STATUS = PASS
SLICE_A2_BOOTSTRAP_RUNTIME_TEST_STATUS = PASS
SLICE_A2_ANTI_STALE_CORE_TEST_STATUS = PASS
A2_BOOTSTRAPPER_TRANSPORT_REGRESSION = PASS
SLICE_A_TEST_STATUS = PASS
FINAL_SECURITY_REGRESSION_STATUS = PASS
```

Evidence logs under `/opt/cursor/artifacts/`:
- `slice_a3_tenant_cert_smoke.log` / `slice-a3-anti-stale-status-ci-smoke.log`
- `slice-a-after-a3-smoke.log`
- `slice-a2-*.log`
- `slice-a3-security-regression.log`

---

# Invariants / walls

```
STAGE_605_STATUS = COMPLETE
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
AUTHORITY_EXPANSION = NO
LIVE_SECRET_ROTATION = NO
DISCORD_AUTO_UPDATE = NO
LIVE_DISCORD_UPDATE_STARTED = NO
```

---

# OpenAI exact-tip bind

Implementation tip before this handoff commit:

```
OPENAI_DECISION = APPROVE
OPENAI_REVIEW_ID = sup_063c3cce815b5380
REVIEWED_DIFF_HASH = 9fc4f65530205c14ce3b069d2a0abb46449d461412665938c0bfc1535d8960bc
CURRENT_TIP_DIFF_HASH = 9fc4f65530205c14ce3b069d2a0abb46449d461412665938c0bfc1535d8960bc
HASH_MATCH = PASS
HEAD = 79641104fcb7939936e57b152a101242b420f8f2
BASE = ef19bcf57f6991c5ee54fdef4d2d66fadb09e528
```

If this handoff commit advances PR_HEAD, a fresh exact-tip rebind is obtained for the final tip in the same run (required: APPROVE + HASH_MATCH).

```
HUMAN_MERGE_REQUIRED = YES
PR_MERGED = NO
```

---

# Postmerge Windows sequence (after human merge only)

```
POSTMERGE_STABLE_BOOTSTRAPPER_SYNC_REQUIRED = YES
POSTMERGE_MANUAL_BOOTSTRAPPER_RESEED_REQUIRED = NO
```

A. Stop currently running Control Center with Ctrl+C.  
B. `powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"` once (NO manual reseed).  
C. Start synchronized `start-control-center.ps1`.  
D. Sign in normally.  
E. Open `http://127.0.0.1:8788/runtime-sync`.  
F. Verify:
   - manifest CURRENT (BOM still accepted)
   - `TENANT_ISOLATION_VERIFIED = YES`
   - `ACCEPT_TENANT_ISOLATION_VERIFIED = APPROVED`
   - `FINAL_TENANT_ISOLATION_ACCEPTANCE = ISSUED`
   - `TENANT_ISOLATION_CERT_SOURCE` is manifest or CC lib snapshot (not fail_closed)
   - walls still CLOSED / NOT_AUTHORIZED / NO

Do **not** manually copy GAP04/HRS into Windows. Sync installs evidence.

---

# Explicit non-actions this run

- DID NOT merge  
- DID NOT re-run Stage 605 ACCEPT  
- DID NOT manually patch Windows / copy certification files  
- DID NOT change `scripts/rick-canonical-sync.ps1`  
- DID NOT Discord / BOG / Decision D / Multi-Agent  
- DID NOT rotate secrets / spend / publish / deploy  

---

# NEXT_ACTION

```
NEXT_ACTION = Human merge PR #302 at OpenAI-bound tip; then stop CC, stable LocalAppData sync once (NO reseed), restart CC, sign in, open /runtime-sync and confirm TENANT_ISOLATION_VERIFIED=YES with provenance. Do NOT Discord/BOG/D/Multi-Agent.
```
