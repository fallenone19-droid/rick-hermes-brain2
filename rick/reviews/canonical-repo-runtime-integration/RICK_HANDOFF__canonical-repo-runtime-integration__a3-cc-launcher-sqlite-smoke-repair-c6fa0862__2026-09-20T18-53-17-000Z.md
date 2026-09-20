# RICK HANDOFF — Slice A3 Control Center launcher sqlite smoke repair

**Classification:** FINAL_PREMERGE_OPENAI_HASH_BIND / WAITING_HUMAN  
**Stage:** `canonical-repo-runtime-integration` (Slice A3 repair)  
**Canonical handoff for this run (exactly one).**  
**Artifact mirror:** `/opt/cursor/artifacts/RICK_HANDOFF__canonical-repo-runtime-integration__a3-cc-launcher-sqlite-smoke-repair-c6fa0862__2026-09-20T18-53-17-000Z.md`

---

# Run Identity

```
STAGE_ID = canonical-repo-runtime-integration
SUBSTAGE = SLICE_A3_CC_LAUNCHER_SQLITE_SMOKE_REPAIR
RUN_ID = a3-cc-launcher-sqlite-smoke-repair-c6fa0862
TIMESTAMP = 2026-09-20T18-53-17-000Z
AUTHORIZATION = APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI
CANONICAL_REPO = michael-hall/rick-hermes-brain2
CURRENT_MAIN = da30dbe03e84a5a842577d4dd2d1924f4403cd26
PR = #298
PR_URL = https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/298
PR_HEAD = 8c199d07f21a43a87da77c04c9f27e50d0e60ce8
IMPLEMENTATION_TIP = c6fa0862be5dd488bb017c73b992a4f68f612568
```

---

# Real Windows failure (proven by Michael)

```
ROOT_CAUSE = MISSING_CLOSING_PAREN_IN_START_CONTROL_CENTER_NODE_SQLITE_SMOKE
CONTROL_CENTER_LAUNCHER_SQLITE_SMOKE_SYNTAX_BUG = YES
NODE_SQLITE_DIRECT_WINDOWS_TEST = PASS
OBSERVED_NODE_VERSION = 22.23.2
NODE_VERSION_INSUFFICIENT = NO
NODE_SQLITE_UNAVAILABLE = NO
CONTROL_CENTER_SERVER_FAILURE_PROVEN = NO
```

Malformed line (pre-repair):

```
$null = & node --input-type=module -e "import('node:sqlite').then(()=>process.exit(0)).catch(()=>process.exit(2)"
```

Corrected JS (proven exit 0 on same Windows host):

```
import('node:sqlite').then(()=>process.exit(0)).catch(()=>process.exit(2))
```

---

# Repair

```
AUTHORIZED_SCOPE_ONLY = YES
UNEXPECTED_CHANGES = NO
REPAIR_IMPLEMENTED = YES
START_CONTROL_CENTER_SQLITE_SMOKE_SYNTAX_VALID = YES
NODE_SQLITE_CHECK_PRESERVED = YES
LOCALHOST_ONLY_BIND_PRESERVED = YES
DEFAULT_CONTROL_CENTER_PORT = 8788
```

Also replaced two U+2014 em-dashes in comments with ASCII `--` so PS5.1 ASCII checks pass. Did not weaken/remove the sqlite capability check.

Changed files vs `origin/main`:

- `scripts/start-control-center.ps1`
- `scripts/rick-canonical-repo-runtime-slice-a3-smoke.ts`
- `scripts/rick-slice-a3-cc-launcher-sqlite-smoke-repair-live-openai-review.ts`
- `rick/ACTIVE-PHASE.md`
- `rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json`
- (+ this handoff after commit)

`scripts/rick-canonical-sync.ps1` unchanged.

---

# Suites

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

Linux agent Node executed the exact corrected JS smoke successfully (`NODE_SQLITE_SMOKE_EXEC = PASS` on Node 22.14.0). Windows-native Control Center start was NOT re-run by this agent.

---

# Invariants / walls

```
RICK_STATUS_CANONICAL_IDENTITY_SOURCE = RUNTIME_SYNC_MANIFEST
STALE_WSL_WORKTREE_HEAD_CAN_OVERRIDE_MANIFEST = NO
RICK_STATUS_ASCII_SAFE = YES
ACTIVE_PHASE_MANIFEST_FALLBACK = YES
CONTROL_CENTER_RUNTIME_SYNC_MUTATION = NO
CONTROL_CENTER_RUNTIME_SYNC_ENDPOINT_READ_ONLY = YES
A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED = NO
A3_BOOTSTRAPPER_RESEED_REQUIRED_AFTER_MERGE = NO
TENANT_ISOLATION_VERIFIED = YES
ACCEPT_TENANT_ISOLATION_VERIFIED = APPROVED
FINAL_TENANT_ISOLATION_ACCEPTANCE = ISSUED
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

Implementation tip `c6fa086` bind: `sup_1a375009fd814255` / hash `1c4cf693…` / HASH_MATCH PASS.

Final tip bind (this PR_HEAD, after handoff):

```
OPENAI_DECISION = APPROVE
OPENAI_REVIEW_ID = sup_1b1a84e5e3afe02c
REVIEWED_DIFF_HASH = 9e6c8e00f87a7ea5c79646e24d59b4d5aaef8db3da20a1a9e1380eec8ed333ed
CURRENT_TIP_DIFF_HASH = 9e6c8e00f87a7ea5c79646e24d59b4d5aaef8db3da20a1a9e1380eec8ed333ed
HASH_MATCH = PASS
HUMAN_MERGE_REQUIRED = YES
PR_MERGED = NO
```

If a subsequent docs commit advances PR_HEAD, a fresh exact-tip rebind is obtained again before human merge.

---

# Postmerge Windows sequence (after human merge only)

```
POSTMERGE_STABLE_BOOTSTRAPPER_SYNC_REQUIRED = YES
POSTMERGE_MANUAL_BOOTSTRAPPER_RESEED_REQUIRED = NO
```

A. Human merge this repair PR.  
B. `powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"` once (NO manual reseed).  
C. Run synchronized `start-control-center.ps1`.  
D. Verify `127.0.0.1:8788` listener.  
E. Query GET `/runtime-sync`.  
F. Confirm read-only + current canonical/runtime identities.

---

# Explicit non-actions this run

- DID NOT merge  
- DID NOT manually patch Windows launcher  
- DID NOT reseed A2 bootstrapper  
- DID NOT retry Control Center start from this agent  
- DID NOT Discord / BOG / Decision D / Multi-Agent  

---

# NEXT_ACTION

```
NEXT_ACTION = Human merge PR #298 at OpenAI-bound tip; then stable LocalAppData sync once (NO reseed); then start-control-center.ps1 and GET /runtime-sync. Do NOT Discord/BOG/D/Multi-Agent.
```
