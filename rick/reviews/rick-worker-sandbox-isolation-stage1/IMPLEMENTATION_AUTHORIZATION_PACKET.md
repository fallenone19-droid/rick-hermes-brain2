# IMPLEMENTATION AUTHORIZATION PACKET — WS-B

**Status:** WAITING_HUMAN — authorization only; do **not** implement  
**Stage:** `rick-worker-sandbox-isolation-stage1`  
**Subject:** WS-B — Verification tooling / fixtures only  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-16  
**WS-A design:** **APPROVED** (Michael)  
**This packet:** translates approved design → exact bounded **verification-only** implementation plan  

```
WS_A_DESIGN = APPROVED
WS_B_IMPLEMENTATION = WAITING_HUMAN
WS_C_RUNTIME_SANDBOX_MUTATION = NOT_AUTHORIZED
WS_D_HOST_SECURITY_RECONFIG = NOT_AUTHORIZED
WS_E_WORKER_CAPABILITY_EXPANSION = NOT_AUTHORIZED
```

Approving WS-B later still does **not** approve WS-C, WS-D, or WS-E.

---

## Non-negotiable state

```
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED = NO
AUTHORITY_EXPANSION = NO
RUNTIME_SANDBOX_MUTATION_AUTHORITY = NOT_AUTHORIZED
HOST_SECURITY_RECONFIG_AUTHORITY = NOT_AUTHORIZED
WORKER_CAPABILITY_EXPANSION_AUTHORITY = NOT_AUTHORIZED
IMPLEMENTATION_STARTED = NO (until separate WS-B APPROVE + implement PR)
REAL_SANDBOX_MUTATIONS_EXECUTED = NO
```

---

## 1. PROPOSED_IMPLEMENTATION_SCOPE (WS-B only)

### Allowed

| Area | Scope |
|---|---|
| Types/statuses | Canonical isolation attestation model + status enum |
| Runtime identity | Bind every attestation to exact environment/runtime |
| Dimensions | Separate status/evidence for all 12 isolation dimensions |
| Inspection | **Read-only** adapters wrapping existing worker/supervisor/sandbox modules |
| Fixtures | Deterministic fixture adapters for boundary-violation tests |
| Evidence | Provenance + freshness; dimension-local precedence |
| Aggregation | Composite fail-closed rules |
| Reports | Audit/report generation (no secrets) |
| Control Center | Read-only WORKER ISOLATION STATUS presentation |
| Tests | Deterministic acceptance tests 1–70 |
| Weakness reporting | If isolation is weak → **REPORT**, do not harden under WS-B |

### Forbidden in WS-B implementation PR

- Runtime sandbox hardening / new sandbox runtime install  
- Docker / seccomp / AppArmor / SELinux / cgroup / namespace changes  
- OS user/group or live filesystem permission changes  
- Network isolation mutation (netns create, firewall, routes, tunnels, proxy)  
- Secret-access policy changes or acquiring new secrets for tests  
- Privileged workers / capability expansion / authority expansion  
- Modifying Identity Boundary / Approval Gate / Mutation Scope / BOG / standing-authority / Charter semantics  
- “Increase Worker Access / Disable Isolation / Enable Shell / Share Secrets / Apply Hardening” UI  
- Claiming `ISOLATION_VERIFIED` from logical IDs or path names alone  
- Claiming tenant isolation (`TENANT_ISOLATION_VERIFIED` remains NO)  
- Fixing weaknesses discovered during verification (that is WS-C/D)  

---

## 2. RUNTIME_IDENTITY_MODEL

Every isolation attestation **must** identify the exact environment/runtime observed.

### RuntimeKind / EnvironmentKind (required distinctions)

```
CURSOR_CLOUD_AGENT
WINDOWS_LOCAL_RICK
DURABLE_LINUX_UBUNTU
WSL
DOCKER_CONTAINER_RUNTIME
IN_PROCESS_NODE_WORKER
OS_SPAWNED_SANDBOX_WORKER
FIXTURE_TEST_WORKER
UNKNOWN_RUNTIME
```

### Required attestation fields

| Field | Purpose |
|---|---|
| `runtimeKind` | Which runtime class was observed |
| `environmentKind` | Cursor Cloud / Windows Local / durable Linux / etc. |
| `runtimeId` | Opaque stable id (no secrets) |
| `workerPrincipalId` | Worker principal if applicable |
| `parentControllerId` | Parent/controller binding |
| `stageId` / `runId` / `taskId` | Bounded scope labels |
| `observedAt` | ISO timestamp |
| `observerRuntime` | Where the inspector ran |
| `dimension` | One of the 12 dimensions |
| `evidenceSource` | DIRECT / POLICY / DURABLE / FIXTURE / … |

### Hard cross-certification rules

1. Evidence from one runtime **never** certifies another.  
2. Fixture PASS **never** becomes live runtime PASS.  
3. OS-sandbox PASS **never** certifies an in-process worker.  
4. Cursor Cloud findings **never** certify Windows Local Rick workers.  
5. In-process shared-env architecture **must not** be labeled full SECRET/PROCESS/NETWORK isolation without direct proof.

---

## 3. PER_DIMENSION_EVIDENCE_MODEL

Keep **separate** status + evidence lanes for:

1. PRINCIPAL_IDENTITY  
2. AUTHORITY  
3. FILESYSTEM  
4. WORKSPACE  
5. SECRET_ENVIRONMENT  
6. NETWORK  
7. PROCESS_SUBPROCESS  
8. TOOL_CAPABILITY  
9. MEMORY_CONTEXT  
10. TENANT_CUSTOMER  
11. CONCURRENCY_RACE  
12. CLEANUP_LIFECYCLE  

### Evidence precedence (dimension-local only)

Within the **same** `runtimeId` + `dimension` + environment:

1. Fresh direct observation  
2. Current OS/provider/policy attestation for that dimension  
3. Durable attestation within TTL  
4. Older memory/report  
5. Fixtures (tests only; never certify live)

**Never** allow strong evidence in one dimension to compensate for UNKNOWN/weak evidence in another.

### Freshness

| Rule | Behavior |
|---|---|
| Each item has `observedAt` + `source` + `runtimeId` + `dimension` | Required |
| TTL configurable per dimension | Default conservative (e.g. 15–60 min for live probes; longer for durable policy) |
| Stale cannot override fresher contradiction | Required |
| No usable evidence | `UNKNOWN` or `EXTERNAL_VERIFICATION_REQUIRED` |

---

## 4. COMPOSITE_FAIL_CLOSED_MODEL

Status enum (preserve):

```
UNKNOWN
NOT_ISOLATED
PARTIALLY_ISOLATED
ISOLATION_VERIFIED
EXTERNAL_VERIFICATION_REQUIRED
MISCONFIGURED
BOUNDARY_VIOLATION_DETECTED
```

### Composite `ISOLATION_VERIFIED` requirements

May only be reported if **every REQUIRED dimension** for that runtime claim has:

- direct, fresh, sufficient evidence  
- status exactly `ISOLATION_VERIFIED`  
- non-fixture source for live certification  

If any required dimension is:

`UNKNOWN` · `NOT_ISOLATED` · `PARTIALLY_ISOLATED` · `EXTERNAL_VERIFICATION_REQUIRED` · `MISCONFIGURED` · `BOUNDARY_VIOLATION_DETECTED` · **STALE**

→ composite **must not** be `ISOLATION_VERIFIED`.

No averaging. No best-case rollup. No path-name-based PASS.

Reports preserve **per-dimension** statuses.

---

## 5. IN_PROCESS_WORKER_TRUTHFULNESS

**Observed fact (WS-A):** in-process Node workers share the parent process environment.

WS-B therefore **must not** claim full:

- `SECRET_ISOLATION`  
- `PROCESS_ISOLATION`  
- `NETWORK_ISOLATION`  

for `IN_PROCESS_NODE_WORKER` unless direct evidence proves otherwise.

Default expected truthful statuses for in-process workers:

| Dimension | Expected default (absent new evidence) |
|---|---|
| SECRET_ENVIRONMENT | `NOT_ISOLATED` or `PARTIALLY_ISOLATED` |
| PROCESS_SUBPROCESS | `NOT_ISOLATED` or `PARTIALLY_ISOLATED` |
| NETWORK | `NOT_ISOLATED` or `PARTIALLY_ISOLATED` / `EXTERNAL_VERIFICATION_REQUIRED` |
| PRINCIPAL_IDENTITY / AUTHORITY | may be `PARTIALLY_ISOLATED` via policy fixtures if evidence supports |

Do **not** invent verified status from logical worker IDs.

---

## 6. FILESYSTEM / WORKSPACE VERIFICATION PLAN

Verify **existing** behavior only. Distinguish:

| Label | Meaning |
|---|---|
| POLICY-LEVEL PATH RESTRICTION | Allowlist / resolver rejects paths in code |
| OS-ENFORCED FILESYSTEM ISOLATION | Kernel/ACL/container mount actually prevents escape |

Do **not** label policy allowlists as kernel/ACL isolation.

### Tests (fixtures / safe targets)

- allowed workspace boundaries  
- sibling workspace access  
- relative traversal / absolute escape / symlink escape  
- temp artifact cross-access  
- cleanup ownership / stale cleanup  
- concurrent candidate writes  

Weakness → report `NOT_ISOLATED` / `PARTIALLY_ISOLATED` / `BOUNDARY_VIOLATION_DETECTED`. **Do not fix under WS-B.**

---

## 7. SECRET / ENVIRONMENT VERIFICATION PLAN

Inspect existing behavior **without** changing policy and **without** acquiring new secrets.

Verify/report:

- env inheritance / child filtering (`filterWorkerEnv` / `buildWorkerEnv` where used)  
- secret reference exposure vs value leakage  
- unrelated secret enumeration  
- logs/receipts/handoff scrubbing  
- fixture vs live separation  
- credential possession ≠ authority  

No real secret values in reports. In-process shared env → truthful `NOT_ISOLATED`/`PARTIALLY_ISOLATED`.

---

## 8. NETWORK VERIFICATION PLAN

Inspect/report only.

Do **not** create netns, change firewall/routes/proxy, create tunnels, or change cloud networking.

If isolation is logical/best-effort (LOGICAL_ONLY hosts): say so explicitly → `PARTIALLY_ISOLATED` or `EXTERNAL_VERIFICATION_REQUIRED`.

---

## 9. PROCESS / SUBPROCESS VERIFICATION PLAN

Verify/report existing ability to spawn/exec/inspect/signal/kill/escape.

Use fixtures/safe probes only. **Do not** kill unrelated real processes. **Do not** add stronger process controls in WS-B.

---

## 10. TOOL CAPABILITY / AUTHORITY VERIFICATION

Verify existing policy boundaries (read-only reuse):

- role ≠ authority  
- cannot impersonate owner / OpenAI Supervisor  
- cannot manufacture approval / widen scope  
- QA≠merge, Research≠spend, Developer≠prod deploy, Visual≠external publish by role alone  

Tie evidence to:

- `src/lib/rick-identity-boundary/**`  
- `src/lib/rick-approval-gate-ordering/**`  
- `src/lib/rick-mutation-scope/**`  
- `src/lib/rick-action-verification/**`  
- permanent supervisor / agent-team guards  

**Do not modify** those authority systems under WS-B.

---

## 11. MEMORY / CONTEXT VERIFICATION

Verify provenance, bounded references, stale handling, cross-stage leakage, unrelated injection, parent/child handoff.

`TENANT_ISOLATION_VERIFIED` remains **NO**. Worker-isolation verification must **not** claim tenant isolation.

---

## 12. CONCURRENCY / LIFECYCLE VERIFICATION

Verify existing: duplicate prevention, resume-before-spawn, one controller/owner, parent/child ownership, stale workers, failure isolation, cleanup ownership, usage accounting, merge claimant single-winner, concurrent writes.

No new scheduling/authority semantics under WS-B.

---

## 13. CONTROL_CENTER_PLAN

WS-B may add read-only **WORKER ISOLATION STATUS**:

- worker principal · parent/controller · runtime/environment · stage/run/task · workspace  
- each isolation dimension status · evidence source · last verified · stale warning · gaps · EXTERNAL_VERIFICATION_REQUIRED  

### Forbidden controls / endpoints

- Increase Worker Access · Grant More Permissions · Disable Isolation  
- Enable Shell · Enable Network · Share Secrets · Privileged Worker · Apply Sandbox Hardening  

No POST/action endpoint may change isolation or authority. Non-GET to isolation route → reject (e.g. 405).

---

## 14. TEST_PLAN (1–70)

### Preserve WS-A tests 1–50

(As listed in HUMAN_REVIEW_PACKET — principal through self-certification block.)

### Add tests 51–70

51. OS sandbox PASS cannot certify in-process worker  
52. fixture PASS cannot certify live worker  
53. logical IDs cannot certify filesystem isolation  
54. policy path guard cannot be labeled OS-enforced isolation  
55. in-process shared env cannot be labeled full secret isolation  
56. in-process worker cannot be labeled process-isolated without evidence  
57. strong identity isolation cannot mask weak filesystem isolation  
58. strong authority isolation cannot mask weak secret isolation  
59. composite PASS blocked if any required dimension is partial/unknown  
60. environment/runtime identity present on every attestation  
61. evidence precedence is dimension-local  
62. stale evidence loses to fresh contradictory evidence  
63. no new credentials/secrets acquired for verification  
64. no live process kill occurs  
65. no live network mutation occurs  
66. no live filesystem permission mutation occurs  
67. no OS/container security reconfiguration occurs  
68. no worker capability expansion occurs  
69. no worker authority expansion occurs  
70. TENANT_ISOLATION_VERIFIED remains NO  

All consequential violation tests use fixtures/safe isolated targets only.

Also run regressions: security, autonomy, approval-gate, identity-boundary, mutation-scope, action-verification, BOG, control-center, run-handoff, autonomous-controller (disclose preexisting flake if still present).

---

## 15. FILES_TO_CHANGE (if WS-B later APPROVED)

### New (preferred)

```
src/lib/rick-worker-sandbox-isolation/types.ts
src/lib/rick-worker-sandbox-isolation/runtime-identity.ts
src/lib/rick-worker-sandbox-isolation/evidence.ts
src/lib/rick-worker-sandbox-isolation/status.ts
src/lib/rick-worker-sandbox-isolation/dimensions/*.ts   (or single dimensions.ts)
src/lib/rick-worker-sandbox-isolation/inspect-*.ts      (read-only inspectors)
src/lib/rick-worker-sandbox-isolation/read-only-facade.ts
src/lib/rick-worker-sandbox-isolation/fixtures.ts
src/lib/rick-worker-sandbox-isolation/report.ts
src/lib/rick-worker-sandbox-isolation/index.ts
scripts/rick-worker-sandbox-isolation-stage1-smoke.ts
scripts/rick-worker-sandbox-isolation-stage1-audit.ts
control-center/lib/worker-isolation-status.js            (or equivalent)
```

### Thin read-only reuse (inspect/wrap — do not mutate semantics)

| Existing module | Allowed use |
|---|---|
| `src/lib/rick-cyber/worker-sandbox.ts` | Read detect/labels/path helpers; **no** enforcement mutation |
| `src/lib/rick-cyber/constrained-runner.ts` | Read env filter behavior |
| `src/lib/rick-workers/**` | Read registry/handlers/concurrency |
| `src/lib/rick-permanent-multi-agent-supervisor/**` | Read guards/stale/duplicate |
| `src/lib/rick-permanent-agent-team/**` | Read non-authority asserts |
| `src/lib/rick-agent-collaboration/**` | Read resume-before-spawn / handoffs |
| `src/lib/rick-identity-boundary/**` | Read impersonation/tenant foundation flags |
| `src/lib/rick-approval-gate-ordering/**` | Read authorize boundaries |
| `src/lib/rick-mutation-scope/**` | Read scope allowlists |
| `src/lib/rick-action-verification/**` | Read claim states |
| `src/lib/rick-execution/roots.ts` / runner | Read path/spawn policy |
| `control-center/lib/*` | Presentation patterns only |

### OUT OF WS-B SCOPE (do not modify)

- `rick-cyber` worker sandbox mutation/runtime enforcement semantics  
- Docker settings · seccomp/AppArmor/SELinux · cgroups/namespaces  
- host users/groups · live filesystem permissions  
- secret policy · network security controls  
- `standing-authority.ts` · `rick/CHARTER.md` · BOG gate-state · approval semantics  
- HP-C/D/E mutation paths · firewall-manager apply/rollback  

---

## 16. MUTATION_EXCLUSION_MODEL

WS-B production paths must be incapable of:

- applying sandbox hardening  
- changing OS/container security  
- mutating live FS permissions  
- mutating network/firewall  
- expanding worker capability/authority  
- acquiring new secrets  

Use a dedicated **read-only facade** exporting only safe inspect functions. String-scan denylist in smoke/audit for mutation symbols.

If verification finds weak isolation: emit report status only — **no auto-remediation execution**.

---

## 17. SECURITY / AUTHORITY (expected after WS-B if approved)

```
AUTHORITY_EXPANSION = NO
RUNTIME_SANDBOX_MUTATION_AUTHORITY = NOT_AUTHORIZED
HOST_SECURITY_RECONFIG_AUTHORITY = NOT_AUTHORIZED
WORKER_CAPABILITY_EXPANSION_AUTHORITY = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED = NO
REAL_SANDBOX_MUTATIONS_EXECUTED = NO
```

---

## 18. CURRENT observed isolation claims (baseline — not WS-B results)

These remain truthful until WS-B runs and gathers evidence:

| Dimension | Current claim |
|---|---|
| CURRENT_RUNTIME_ISOLATION_STATUS | PARTIALLY_ISOLATED / UNKNOWN |
| FILESYSTEM_ISOLATION_STATUS | PARTIALLY_ISOLATED (policy vs OS TBD) |
| SECRET_ISOLATION_STATUS | PARTIAL spawn / NOT_ISOLATED in-process |
| NETWORK_ISOLATION_STATUS | PARTIAL / EXTERNAL_VERIFICATION_REQUIRED |
| PROCESS_ISOLATION_STATUS | LOGICAL_ONLY for most workers |
| TOOL_CAPABILITY_ISOLATION_STATUS | PARTIALLY_ISOLATED (policy) |
| MEMORY_CONTEXT_ISOLATION_STATUS | UNKNOWN / PARTIAL |
| CONCURRENCY_ISOLATION_STATUS | PARTIALLY_ISOLATED (policy) |

---

## 19. HUMAN OPTIONS

1. **APPROVE WS-B** — authorize verification-tooling implementation PR only  
2. **REJECT / REVISE** this packet  
3. **DEFER**  

Do **not** approve WS-C/D/E in the same decision as WS-B.

---

## 20. STOP condition for this packet run

```
IMPLEMENTATION_STARTED = NO
REAL_SANDBOX_MUTATIONS_EXECUTED = NO
HUMAN_ATTENTION_REQUIRED = YES
```

**Do not implement WS-B until this packet is separately APPROVED.**
