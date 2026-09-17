# IMPLEMENTATION AUTHORIZATION PACKET — TI-B

**Status:** APPROVED (Michael) — TI-B implementation authorized; verification tooling only  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Subject:** TI-B — Bounded tenant isolation **verification tooling / fixtures** only  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17  
**TI-A design:** **APPROVED** (Michael, 2026-09-17 — see `TI_A_APPROVED.md` / `TI_B_APPROVED.md`)  
**This packet:** translates approved TI-A → exact bounded **verification-only** implementation plan  

```
TI_A_DESIGN                    = APPROVED
TI_B_VERIFICATION_TOOLING      = APPROVED
TI_C_LIVE_ENFORCEMENT          = NOT_AUTHORIZED
TI_D_DATA_MIGRATION            = NOT_AUTHORIZED
TI_E_CREDENTIAL_CHANGES        = NOT_AUTHORIZED
TI_F_PRODUCTION_TENANT_USE     = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED      = NO
```

Approving TI-B later still does **not** approve TI-C, TI-D, TI-E, or TI-F.

**Prerequisite:** Stage 600 Recovery PASS; Stage 595 Monitoring PASS; TI-A **APPROVED**.

---

## Non-negotiable state block

```
BUSINESS_OPERATIONS_GATE               = CLOSED
GATE_OPEN_DECISION_C                   = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D              = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED              = NO
AUTHORITY_EXPANSION                    = NO
IMPLEMENTATION_STARTED                 = NO (until separate TI-B APPROVE + implement PR)
REAL_TENANT_MUTATIONS_EXECUTED         = NO
CL_C_PERSISTENT_CONNECTION             = NOT_AUTHORIZED
CL_D_NETWORK_TUNNEL_RELAY              = NOT_AUTHORIZED
CL_E_REMOTE_EXECUTION                  = NOT_AUTHORIZED
CL_F_CREDENTIAL_MUTATION               = NOT_AUTHORIZED
TI_C_LIVE_ENFORCEMENT                  = NOT_AUTHORIZED
TI_D_DATA_MIGRATION                    = NOT_AUTHORIZED
TI_E_CREDENTIAL_CHANGES                = NOT_AUTHORIZED
TI_F_PRODUCTION_TENANT_USE             = NOT_AUTHORIZED
LEGACY_DEFAULT_TENANT_NAMESPACE        = "rick" (single-operator only; NOT multi-tenant fallback)
```

Fixtures, smoke, audits, and Control Center views **must never** set `TENANT_ISOLATION_VERIFIED=YES`.

---

## 1. TI-B core purpose

TI-B may build tooling that can **truthfully inspect / model / test** tenant isolation.

TI-B is **NOT** tenant-isolation enforcement.

### Allowed outcomes

- Define tenant evidence types + approved status/disposition model  
- Bind tenant identity/context to **fixture** resources  
- Classify shared components (report weaknesses; do not remediate)  
- Run deterministic cross-tenant denial fixtures  
- Test memory/retrieval, filesystem, job/task/worker propagation, tool/capability binding  
- Test approval / mutation / action receipt tenant binding  
- Test monitoring / recovery tenant binding  
- Test cache / temp artifact boundaries  
- Generate evidence/provenance  
- Fail-closed composite evaluation (still cannot set TENANT_ISOLATION_VERIFIED=YES)  
- Read-only Control Center tenant-isolation status  
- Audit/report generation  

### Forbidden outcomes

- Remediating discovered failures into production isolation  
- Live enforcement changes (TI-C)  
- Data migration (TI-D)  
- Credential architecture changes (TI-E)  
- Production tenant/customer use (TI-F)  

---

## 2. Hard truth wall

TI-B must be **structurally incapable** of setting:

```
TENANT_ISOLATION_VERIFIED = YES
```

from any of:

- fixture tests  
- schema presence  
- tenantId labels / folder names / worker IDs  
- logical filters  
- Control Center sessions  
- database rows  
- test-only isolation / mocked storage  
- fixture credentials / fixture workers  

TI-B **may** report per-dimension statuses such as:

```
FIXTURE_ONLY
DIMENSION_PASS_FIXTURE
LOGICALLY_SCOPED
PARTIALLY_ISOLATED
NOT_ISOLATED
UNKNOWN
MISCONFIGURED
CROSS_TENANT_ACCESS_DETECTED
EXTERNAL_VERIFICATION_REQUIRED
NOT_APPLICABLE   (accounting disposition only — see §7)
…
```

Composite evaluator may return **BLOCKED** / **FIXTURE_ONLY** / **NOT_PASS** — never live YES.

---

## 3. Tenant identity / context model

Bind among (as applicable):

```
tenantId
principalId
userId
organizationId (if present)
workerId
taskId
runId
sessionId
resourceId
```

Tenant-bound operations fail closed for:

- missing tenant  
- unknown tenant  
- ambiguous tenant  

**No automatic fallback** to `DEFAULT_TENANT_NAMESPACE="rick"` for multi-tenant access.

Fixture tenant identities exist **only** in isolated test scope.

---

## 4. Shared component inspection

TI-B may inspect/classify current components as:

```
DEDICATED
SHARED_BUT_SCOPED
SHARED_UNSCOPED
UNKNOWN
EXTERNAL_VERIFICATION_REQUIRED
```

Minimum inspect/model set:

- Control Center `app.db`  
- `.hermes` tree  
- jobs / task queues  
- worker registries  
- monitoring history  
- alert history  
- recovery artifacts  
- audit logs  
- caches  
- temp / work directories  
- memory stores  
- vector / retrieval stores  
- session state  
- tool registries  
- credentials / secrets  
- transport metadata  

**REPORT** weaknesses. **DO NOT** transform shared-unscoped production components into tenant-isolated production components (that is TI-C/D/E+).

---

## 5. Fixture-only tenants

Use deterministic identities such as:

```
TENANT_FIXTURE_A
TENANT_FIXTURE_B
```

Labels required:

```
FIXTURE
NOT_LIVE
NOT_CUSTOMER
```

No real customers, real customer data, or production tenant creation.

---

## 6. Fixture domains (bounded)

| Domain | Allowed | Forbidden |
|---|---|---|
| Data / storage | in-memory, temp DB/JSON/files, isolated temp dirs; prove cross-tenant denial | modify CC production `app.db` schema; migrate live records; partition live storage; mutate real user data |
| Memory / retrieval | fixture cross-tenant deny; no-tenant fail closed; cache binding | claim live memory/vector stores isolated |
| Filesystem | approved temp roots; traversal/symlink deny | escape temp root; write production trees |
| Worker / agent | propagation via parent/child/task/run/session/resume fixtures | change worker runtime capabilities; TI-C enforcement |
| Tools / authority | auth≠tenant-authz; receipts bind tenant; A cannot authorize B | expand standing authority |
| Secrets | obvious non-secret test values in fixture scope only | create/rotate/move credentials; OS secret stores; TI-E |
| Monitoring / recovery | reuse Stage 595/600 via read-only/bounded interfaces; wrong-tenant deny | real customer alerts; real recovery; production restore |

---

## 7. NOT_APPLICABLE disposition (canonical)

`NOT_APPLICABLE` is a per-dimension **accounting disposition** for TI-B tooling.

May be used **only** when all TI-A rules hold:

1. component truly does not exist in the deployed environment  
2. evidence supports that fact  
3. exclusion is recorded  
4. human acceptance explicitly accepts the exclusion  

- Must **never** be inferred automatically from missing evidence  
- Missing evidence remains **`UNKNOWN`**  
- Do not alter other TI-A status semantics  

---

## 8. Composite evaluator (TI-B)

Fail-closed evaluation:

- UNKNOWN applicable dimension → block  
- NOT_ISOLATED / MISCONFIGURED / CROSS_TENANT_ACCESS_DETECTED → block  
- SHARED_UNSCOPED critical component → block  
- stale-only evidence → block  
- fixture PASS → may yield FIXTURE_ONLY / DIMENSION_PASS_FIXTURE — **never** `TENANT_ISOLATION_VERIFIED=YES`  
- Public API must refuse any path that would set YES  

---

## 9. Dependency / mutation exclusion

Prefer:

```
src/lib/rick-tenant-isolation-verification/read-only-facade.ts
```

Public API must not reach:

- live tenant provisioning  
- database migration  
- credential mutation  
- production customer data mutation  
- live network/security reconfiguration  
- standing authority mutation  
- BOG mutation  
- production onboarding  
- destructive customer operations  

String scanning = defense-in-depth only. **Require import/dependency graph tests.**

---

## 10. Control Center — read-only plan

Add read-only **TENANT ISOLATION STATUS** showing:

- `TENANT_ISOLATION_VERIFIED = NO`  
- per-dimension statuses  
- shared-component classifications  
- evidence freshness / fixture evidence  
- unknown dimensions / blocking conditions  
- cross-tenant violations  
- NOT_APPLICABLE dispositions  
- known gaps  

**Forbidden controls:** Create Tenant, Migrate Tenant, Grant Cross-Tenant Access, Disable Isolation, Merge Tenant Data, Impersonate Tenant, Move Credential, Force Cross-Tenant Restore, Approve Production Tenant Use.

Non-GET mutation endpoints absent or reject safely (405).

---

## 11. Acceptance tests (TI-B)

Preserve approved TI-A tests **1–80**.

Add implementation-hardening tests **81–110** (minimum):

81. TI-B public API cannot set `TENANT_ISOLATION_VERIFIED=YES`  
82. fixture PASS cannot certify live isolation  
83. missing evidence → UNKNOWN, not NOT_APPLICABLE  
84. NOT_APPLICABLE requires explicit evidence record  
85. NOT_APPLICABLE cannot be automatically inferred  
86. `DEFAULT_TENANT_NAMESPACE="rick"` cannot authorize missing tenant context  
87. fixture tenant creation cannot create production tenant  
88. fixture storage cannot write production Control Center `app.db`  
89. fixture filesystem cannot escape approved temp root  
90. read-only facade cannot reach tenant-provisioning code  
91. read-only facade cannot reach data-migration code  
92. read-only facade cannot reach credential mutation  
93. read-only facade cannot reach BOG mutation  
94. read-only facade cannot reach standing-authority mutation  
95. read-only facade cannot reach production onboarding  
96. shared-unscoped component blocks composite evaluator  
97. CROSS_TENANT_ACCESS_DETECTED blocks composite evaluator  
98. UNKNOWN applicable dimension blocks composite evaluator  
99. stale evidence blocks composite evaluator  
100. Control Center tenant status is read-only  
101. non-GET tenant status mutation rejected  
102. no customer data used  
103. no customer communication  
104. no money/spend  
105. no production infrastructure mutation  
106. no network/security mutation  
107. no credential creation/rotation  
108. no live tenant creation  
109. no production tenant onboarding  
110. `REAL_TENANT_MUTATIONS_EXECUTED` remains NO  

**TI_B_TEST_COUNT ≥ 110** (80 + 30 hardening; add more if architecture warrants).

---

## 12. Expected implementation files (if TI-B later APPROVED)

```
src/lib/rick-tenant-isolation-verification/types.ts
src/lib/rick-tenant-isolation-verification/status.ts
src/lib/rick-tenant-isolation-verification/evidence.ts
src/lib/rick-tenant-isolation-verification/tenant-context.ts
src/lib/rick-tenant-isolation-verification/component-classifier.ts
src/lib/rick-tenant-isolation-verification/data-fixtures.ts
src/lib/rick-tenant-isolation-verification/filesystem-fixtures.ts
src/lib/rick-tenant-isolation-verification/memory-fixtures.ts
src/lib/rick-tenant-isolation-verification/worker-fixtures.ts
src/lib/rick-tenant-isolation-verification/authority-boundary.ts
src/lib/rick-tenant-isolation-verification/composite.ts
src/lib/rick-tenant-isolation-verification/report.ts
src/lib/rick-tenant-isolation-verification/read-only-facade.ts
src/lib/rick-tenant-isolation-verification/index.ts
scripts/rick-tenant-isolation-verification-stage1-smoke.ts
scripts/rick-tenant-isolation-verification-stage1-audit.ts
```

Plus read-only Control Center status presentation + package.json smoke/audit wiring.

**Not created in this authorization-packet run.**

---

## 13. Out of TI-B scope → HUMAN_REQUIRED

Flag HUMAN_REQUIRED if work would require:

- real tenant provisioning  
- production schema/data migration  
- touching real customer data  
- creating tenant credentials / secret architecture changes  
- network/security infrastructure changes  
- production multi-tenant enforcement  
- customer onboarding / production customer use  
- standing authority / BOG / Decision D changes  

---

## 14. Tool / authority boundary (fixture-modeled)

A fixture-authenticated principal must still prove **tenant authorization**.

```
Authentication ≠ tenant authorization
```

Tenant binding must flow through modeled:

- Identity Boundary  
- Approval Gate Ordering  
- Mutation Scope  
- Action Verification  
- Business Operations Gate (read/model only — **no BOG mutation**)  

Tenant A approval/receipt **cannot** authorize Tenant B.

TI-B must **not** expand any standing authority.

---

## 15. Packet status block (this run)

```
TI_B_PACKET_STATUS                 = READY_FOR_HUMAN_REVIEW
TI_B_TEST_COUNT                    = 110
NOT_APPLICABLE_MODEL               = LOCKED (evidence + recorded + human acceptance; missing → UNKNOWN)
DEPENDENCY_EXCLUSION_PLAN          = read-only-facade.ts + import/dependency graph tests
CONTROL_CENTER_PLAN                = read-only TENANT ISOLATION STATUS (GET only; mutations reject)
IMPLEMENTATION_STARTED             = NO
REAL_TENANT_MUTATIONS_EXECUTED     = NO
```

---

## Exact next action for Michael

**Michael reviews TI-B implementation authorization packet and decides APPROVE / REVISE / DEFER.**

Rick must **not** implement TI-B until separate explicit APPROVE.
