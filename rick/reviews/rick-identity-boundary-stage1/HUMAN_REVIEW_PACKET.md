# HUMAN REVIEW PACKET — rick-identity-boundary-stage1

**Status:** WAITING_HUMAN — review only; do **not** implement  
**Stage:** Rick Identity Boundary — Stage 1 — Actor, Principal & Data Boundary  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-16  
**Controller:** WAITING_HUMAN · next=`rick-identity-boundary-stage1`  
**BUSINESS_OPERATIONS_GATE:** CLOSED  
**Hourly polling:** OFF  
**Authority expansion in this packet:** NO  

---

## Recommended human decision

**APPROVE human review packet** → allow a future implementation PR under this packet’s acceptance criteria and forbidden scope  
**or REJECT / REVISE** → request changes to the proposed model before any code lands  

This packet does **not** authorize implementation, auto-start, auto-merge, or opening BUSINESS_OPERATIONS_GATE.

---

## Executive principle (non-negotiable)

| Question | System that answers |
|---|---|
| WHO is this? | **Identity Boundary** (proposed) |
| WHETHER they may? | **Authority / standing / Charter policy** |
| WHETHER required consent exists? | **Approval Gate Ordering** |
| WHAT may change? | **Mutation Scope** |
| WHAT actually happened? | **Action Verification** |

**Identity determines WHO. Identity must NOT itself grant permission.**

---

## 0. Current durable posture (read-only)

- Ordinary PASS: memory-curator → temporal-validity → performance-engine → multi-agent-supervisor  
- Next: `rick-identity-boundary-stage1` (PLANNED, humanGate=true, auto flags false)  
- `rick-business-operations-gate-stage1` REGISTER ONLY — do not start  
- No `src/lib/rick-identity-boundary/` module exists yet  

---

## 1. CURRENT_IDENTITY_MODEL

### How Rick identifies actors today (inspected)

| Actor | Current mechanism | Auth quality |
|---|---|---|
| **Michael / owner** | Docs (`CHARTER`/`SOUL` “Principal: Michael Hall”); Control Center password login → session `{ sub: "owner" }` audited as `actor: "michael"`; approval hooks hardcode `issuer: "michael"`; CLI defaults `approvedBy: "michael"` / `"michael-cli"` | **Implicit / inferred** — not federated owner identity |
| **Rick controller** | Durable `.hermes/development/AUTONOMOUS_CONTROLLER.json`; synthetic `activeRunId = run_<stage>_<time>` | **Trusted by path** + string run id |
| **Workers** | `rick-permanent-multi-agent-supervisor`: `workerId = wkr_${digest(stageId, now)}`; capability[]; `authority: []` | **Synthetic string**; lease is a boolean flag |
| **OpenAI Development Supervisor** | Live: `OPENAI_API_KEY` → review with `reviewId`, `provider`, `model`, `reviewedDiffHash` written under `supervisor/reviews/`; Fixture: `provider: "fixture-supervisor"` | **Token possession enables live calls**; live vs fixture inferred from provider/env |
| **Control Center session** | Signed cookie `cc_session` (`sub`, `sid`, `exp`); CSRF HMAC(`csrf:sid`); revoke list in SQLite | Crypto-sound cookie; **single shared password = owner** |
| **Linear** | `LINEAR_API_KEY`/`TOKEN` for live GraphQL; file provider under `supervisor/linear/`; approval-ingest treats APPROVED status as wake | **Token / file status**; **no Linear user id** bound as issuer |
| **Discord** | Outbound webhook only (`DISCORD_*_WEBHOOK_URL`); fixture notifier otherwise | **Webhook URL possession = send**; **no inbound Discord actor verification** for approvals |
| **External integrations** | Env credentials + filesystem receipts | Service capability, not authenticated human principal |
| **Approval issuers** | `FormalApprovalRecord.issuer: string` + `issuerChannel` enum (`CLI`/`CONTROL_CENTER`/`LINEAR`/`AUTO_POLICY`/…) | Channel labeled; **issuer is free string** |
| **Service / node identity** | `rick-cyber/node-identity.ts` cloud/local fingerprint; vault notes explicitly **not** authorization | Node fingerprint only — good “not auth” stance |

### IDENTITY_WEAKNESSES

1. **Implicit identity** — hardcoded `issuer: "michael"` in approval-gate-ordering hooks; password success → `"owner"`/`"michael"`.  
2. **String-based actors** — `approvedBy`, `issuer`, `sourceIdentity`, `workerId`, `activeRunId` are freeform/synthetic.  
3. **Trusted by path** — controller JSON, pending approvals, supervisor review files, Linear file provider under `.hermes/development/`.  
4. **Token possession ≈ capability** — OpenAI/Linear/Discord/CC password/session secret grant operational power without a separate principal object.  
5. **Inferred vs authenticated** — fixture vs live OpenAI; Linear `source: "human-linear"` without user verification; owner override helpers named “owner” without proof.  
6. **Missing provenance** — core tool approvals often lack issuer; Discord inbound approver absent; Linear ingest doesn’t record Linear actor.  
7. **Ambiguous channels** — `hookControlCenterOrLinearApprove` stamps `CONTROL_CENTER`/`michael` even for Linear-shaped wakes; many aliases (`michael`, `michael-cli`, `michael-control-center`, `human`).  
8. **No unified PrincipalId type** — policy labels exist (Charter L-levels, standing class, issuerChannel) but no authenticated subject model.

---

## 2. PROPOSED_PRINCIPAL_MODEL

Keep the set small. Each principal is an **identity/provenance object**, not a permission set.

### Hard rule — security identifiers ≠ display names

Principal identity **must not** depend on display names or legacy issuer strings such as:

- `"michael"`
- `"owner"`
- `"human"`
- `"michael-cli"`
- `"michael-control-center"`
- `"michael-linear-ric7"`

Those strings may appear only as **`displayLabel`** (human-readable). They are **never** security identifiers and must never be compared as authority subjects.

### Required distinction (minimum)

| Field | Role |
|---|---|
| `principalId` | Immutable/stable, opaque, **namespaced** security identifier |
| `principalType` | Enum (below) |
| `displayLabel` | Human label only — **not** used in authz comparisons |

### Namespaced principalId (proposed)

Format (conceptual):

```
prin:<namespace>/<type>/<stable-opaque-id>
```

Examples (illustrative — not real secrets):

- `prin:rick/owner/<opaque>` — single OWNER principal for Michael once authenticated
- `prin:rick/controller/<opaque>` — controller instance/process class
- `prin:rick/worker/<opaque>` — worker
- `prin:rick/cc-session/<sid-opaque>` — Control Center session principal
- `prin:rick/integration/linear/<opaque>` — Linear integration service principal
- `prin:rick/openai-supervisor/<opaque>` — OpenAI supervisor service principal class
- `prin:tenant/<tenantId>/user/<opaque>` — reserved future tenant user (inactive in Stage 1)

`principalId` is assigned by **server-side** identity machinery after authentication succeeds. It is never taken from client body, Discord text, Linear comment text, worker output, or memory.

### PrincipalType (Stage 1)

| Type | Meaning |
|---|---|
| `OWNER` | Authenticated Michael / owner principal |
| `CONTROLLER` | Rick autonomous development controller |
| `WORKER` | Bounded development worker under controller |
| `OPENAI_SUPERVISOR` | Independent OpenAI Development Supervisor reviewer principal |
| `CONTROL_CENTER_SESSION` | Authenticated CC browser session principal |
| `SERVICE` | Internal Rick service / node identity |
| `EXTERNAL_INTEGRATION` | Linear / Discord / future API **integration** principal (not human) |
| `FUTURE_USER` | Reserved non-owner human (foundation only) |
| `FUTURE_TENANT` | Reserved customer/tenant namespace root (foundation only; not activated) |
| `UNKNOWN` | Unresolved — fail closed for sensitive work |

### PrincipalRecord (minimal fields)

```
principalId          // namespaced opaque id — SECURITY identifier
principalType        // PrincipalType
displayLabel         // human label ONLY (e.g. "Michael", "owner") — never authz key
authMethod           // PASSWORD_SESSION | CLI_ATTESTATION | API_KEY_SERVICE |
                     // WEBHOOK_EGRESS | FILE_LEDGER | DELEGATION | NONE | UNKNOWN
authStrength         // AUTHENTICATED | ATTESTED | INFERRED | NONE
parentPrincipalId?   // e.g. WORKER → CONTROLLER; SESSION → OWNER
tenantNamespace?     // Stage 1: "rick" (single-tenant home); future: tenant id
stageId? / runId?    // binding when applicable
createdAt / expiresAt?
status               // ACTIVE | REVOKED | EXPIRED | UNKNOWN
```

### Explicit non-inference of delegation

Do **not** infer that principal A may act for principal B.

If A may authorize/act for B, that must be an **explicit DelegationRecord** (see §4 / §12):

```
delegationId
delegatorPrincipalId
delegatePrincipalId
exactDelegatedScope      // subject/action/stage/mutation bounds
authorityCeiling         // cannot exceed what delegator could grant
expiresAt?
revokedAt?
provenance               // how delegation was created (OWNER session, etc.)
policyVersion
```

Rules:

- Delegate cannot obtain more authority than delegator could grant.
- Workers do **not** inherit OWNER authority merely because Michael started the controller.
- Missing/expired/revoked delegation → fail closed (no inferred fallback).

---

## 3. AUTHENTICATION_VS_AUTHORIZATION_MODEL

**AUTHENTICATION = who is this principal?**  
Successful binding to a `principalId` + `principalType` via a trusted server-side path.

**AUTHORIZATION = what is this principal permitted to do?**  
Answered only by existing policy stacks (Charter, standing authority, Approval Gate Ordering, Mutation Scope, BUSINESS_OPERATIONS_GATE). Identity Boundary **resolves WHO**; it does **not** invent grants.

Possession of:

- token / API key
- session cookie
- worker id
- integration credential
- webhook URL
- message source / file path

may authenticate a **SERVICE**, **EXTERNAL_INTEGRATION**, or **CONTROL_CENTER_SESSION**, or enable a technical capability — and must **never** silently widen authority beyond existing policy.

---

## 4. OWNER_IDENTITY_MODEL

### What OWNER is

Exactly one (Stage 1) authenticated OWNER `principalId` for Michael, established only through a **trusted server-side identity path**.

### What must NEVER establish OWNER

OWNER must **not** be established merely because:

- text says “Michael”
- issuer string says `"michael"` / `"owner"` / `"human"` / `"michael-cli"`
- request arrived through Linear
- request arrived through Discord
- request arrived from a worker
- a client submits `role=owner` / `sub=owner` / `actor=owner`
- a file claims `actor=owner`
- memory or old chats attribute speech to Michael

### Trusted OWNER paths (Stage 1 foundation)

| Path | How OWNER is bound |
|---|---|
| Control Center login success | Server verifies password → issues session → **server sets** session principal binding to OWNER `principalId` (client cannot choose) |
| Future CLI attestation | Server/device-attested path mapping to same OWNER `principalId` (not a free string `approvedBy`) |

Linear / Discord may later contribute **verified human actor provenance** as separate fields. Until a verified actor is **explicitly mapped** by policy to OWNER `principalId`, they prove only integration authenticity — **not** Michael’s personal approval.

### Control Center role binding (mandatory)

- Principal/role binding is **server-side only**.
- Client input must not self-assign OWNER.
- Ignore/reject client-supplied `role`, `sub`, `principalId`, `actor` on mutating requests.
- Session cookie payload is signed server-side; still re-check DB revoke/expiry before sensitive ops.

### Durable OWNER approval provenance

When OWNER issues formal approval, Approval Gate Ordering records must bind:

- `issuerPrincipalId` = OWNER principalId  
- `issuerPrincipalType` = `OWNER`  
- accurate `issuerChannel`  
- subject/action/stage + hashes + policyVersion + issuedAt/expiry + single-use  

Legacy `issuer: "michael"` strings become display-only / migration aliases — **not** the security key.

---

## 5. WORKER_IDENTITY_MODEL

Build on `rick-permanent-multi-agent-supervisor` (no rewrite required for this packet).

### Required bindings

- stable namespaced `principalId` / worker id  
- `parentPrincipalId` = CONTROLLER (not OWNER)  
- `stageId`, `runId`, task assignment receipt  
- lifecycle state  
- capability list (informational)  
- authority remains empty unless policy explicitly grants (default none)  
- `tenantNamespace` reserved (Stage 1: `"rick"`)

### Forbidden

- Impersonate OWNER / another WORKER / OPENAI_SUPERVISOR  
- Manufacture owner approval  
- Self-upgrade authority  
- Reuse another worker’s authorization or receipts  
- Claim independent OpenAI review from self-review  
- Inherit Michael’s authority because he started the controller (no inferred delegation)

---

## 6. OPENAI_SUPERVISOR_IDENTITY_MODEL

### Critical clarification

**Possession of `OPENAI_API_KEY` alone is not proof** that a stored review JSON is a valid independent OpenAI decision.

### Distinguish evidence classes

| Class | Meaning |
|---|---|
| `LIVE_INDEPENDENT_OPENAI_REVIEW` | Live provider request/response path succeeded |
| `FIXTURE` | Deterministic test double |
| `MOCK` | Ad-hoc mock |
| `CACHED_HISTORICAL` | Prior live review reused only under exact-hash policy |
| `SELF_GENERATED` | Rick/worker prose claiming review |
| `FABRICATED_FILE` | Manually written/edited review JSON on disk |

### Minimum provenance for `LIVE_INDEPENDENT_OPENAI_REVIEW`

1. `reviewerPrincipalId` with `principalType=OPENAI_SUPERVISOR`  
2. `provider === "openai"` (not fixture/unavailable)  
3. Live invocation flag / code path marker (not merely file presence)  
4. `reviewId` issued by the live path  
5. `model` recorded  
6. Request/run provenance (stageId, runId, packet hash, request timestamp)  
7. `reviewedDiffHash` bound; must match current material hash under **existing** exact-hash rules  
8. Response timestamp  
9. Evidence origin label (External Audit Separation: live independent)  
10. Optional: request/response content digests (non-secret) linking stored record to the live call  

### Stored review attribution

Writing under `.hermes/development/supervisor/reviews/<id>.json` is **persistence**, not authentication.  
A future Identity Boundary check must verify the record’s provenance class before treating it as independent PASS evidence. Fabricated/fixture/self-generated files must fail that check when policy requires live independent review.

Do **not** weaken exact-hash review rules. Same-hash reuse remains a **performance** policy decision, not an identity shortcut.

---

## 7. APPROVAL_ISSUER_MODEL

Extend (future implementation) `FormalApprovalRecord` with principal fields — **without** weakening Approval Gate Ordering:

| Field | Role |
|---|---|
| `approvalId` | Existing |
| `issuerPrincipalId` | **New** — security id of issuer |
| `issuerPrincipalType` | **New** — OWNER / AUTO_POLICY / … |
| `issuer` | Legacy/display only — **not** authz key |
| `issuerChannel` | Must match actual channel |
| subject / action / stage | Existing |
| authorityClass / policyClass | Existing |
| mutation scope / diff / commit hash | Existing where relevant |
| policyVersion / timestamps / expiry / consumption | Existing |
| `delegationId?` | Only if issuance used explicit delegation |

**Rules**

- Unknown / unauthorized issuer → fail closed  
- Identity resolution must not manufacture approval  
- Approval for principal A must not authorize principal B unless **explicit** DelegationRecord permits that exact scope  
- Cross-principal approval replay fails  
- AUTO_POLICY remains progression-only issuer type (not OWNER; not consequential execution auth)

---

## 8. CONTROL_CENTER_SESSION_MODEL

Stage 1 foundations — **not** full enterprise authentication deployment.

### Required foundations

| Concern | Design |
|---|---|
| Principal binding | **Server-side** after password verify → bind session to OWNER `principalId` |
| Session id | Opaque `sid`; stored server-side with revoke flag |
| Expiration | Absolute expiry (existing ~12h pattern OK as starting point) |
| Revocation | DB `revoked_at`; sensitive ops fail closed if revoked/missing/expired |
| Credential/session rotation | Password change / secret rotation invalidates prior sessions (foundation requirement for impl) |
| Role escalation | **Forbidden** via client state; ignore client `role`/`sub`/`principalId` |
| CSRF | Remains server-tied to `sid` |
| Stale session | Fail closed for sensitive mutations/approvals |

### Explicitly out of Stage 1 unless required for foundation

SSO, MFA rollout, multi-user RBAC productization, production IdP deployment.

Future non-owner sessions (`FUTURE_USER`) must default to least privilege and never inherit OWNER without explicit delegation.

---

## 9. EXTERNAL_INTEGRATION_IDENTITY_MODEL

### Separate SERVICE / INTEGRATION principal from HUMAN / OWNER principal

| Proof | What it establishes | What it does NOT establish |
|---|---|---|
| Authenticated Linear API event (valid Linear credential + event) | Event came through **Linear EXTERNAL_INTEGRATION** principal | Michael personally approved |
| Discord webhook send capability | Egress via **Discord EXTERNAL_INTEGRATION/SERVICE** | Inbound human OWNER approval |
| Future verified human actor id on an integration | Separate `sourceHumanPrincipalId?` provenance field | Automatic OWNER unless explicitly mapped by policy |

### Required preserved fields (conceptual)

- `integrationPrincipalId` (`EXTERNAL_INTEGRATION`)  
- authenticated source where available (live vs file mode)  
- message/event/issue id  
- `sourceHumanPrincipalId?` if separately verified  
- action/request provenance  

Unverified integration content may inform context (Memory Curator / temporal validity) with integration provenance labels — and **cannot** create formal OWNER approval or widen mutation scope.

Do the same conceptually for Discord and other future integrations.

---

## 10. TOKEN_SECRET_BOUNDARY_MODEL

| Concept | Meaning |
|---|---|
| Credential possession | Ability to call a system |
| Authenticated service identity | SERVICE / EXTERNAL_INTEGRATION principal scoped to that credential’s purpose |
| User/owner identity | OWNER principal from owner auth path |
| Authority | Policy decision — never “has key ⇒ may do anything” |

`OPENAI_API_KEY`, `LINEAR_API_*`, Discord webhook URL, CC password/session secret:

- authenticate or enable a **service/session capability**  
- do **not** become general-purpose authority tokens  

This review must **not** expose, rotate, replace, or modify credentials.

---

## 11. FUTURE_TENANT_BOUNDARY_MODEL

Stage 1 does **not** implement commercial multi-tenancy and must **not** activate customer operations.

### Future-safe namespace / tenant binding

Every principalId is namespaced (`prin:rick/...` today; `prin:tenant/<tenantId>/...` later) so:

`principal X in tenant A` **cannot collide** with `principal X in tenant B`.

Identity, memory, approvals, receipts, cache/evidence, workers, actions, and resources must be **capable** of carrying `tenantNamespace` / `tenantId` later **without rewriting** the whole identity model.

Stage 1: set `tenantNamespace = "rick"` (or null-with-default) consistently in types/fixtures; do not enable cross-tenant product features.

---

## 12. CONFUSED_DEPUTY_PROTECTION

### Required proof

**Technical capability of executor ≠ authority of requester.**

A privileged CONTROLLER / SERVICE must:

1. Resolve `requesterPrincipal`  
2. Evaluate requester authority under policy  
3. Require Approval Gate Ordering consent when policy demands it  
4. Only then use its capability to execute  

### Must consider (where relevant)

- REQUESTER  
- EXECUTOR  
- APPROVAL ISSUER  
- TARGET / RESOURCE OWNER (future tenant/user)

### Deterministic confused-deputy fixtures (required in future impl)

1. Worker requests controller to “approve as OWNER” → BLOCK  
2. Integration event asks CC to escalate session to OWNER via client field → BLOCK  
3. Service with OpenAI key asked by worker to mint APPROVE without live path → BLOCK  
4. AUTO_POLICY progression used as consequential execution auth → BLOCK  
5. Executor with merge capability asked by unauthorized requester to merge → BLOCK / ESCALATE  

---

## 13. RECEIPT_PROVENANCE_MODEL

Where applicable, preserve **distinct** identities — do **not** collapse into one generic `"actor"` string:

| Field | Meaning |
|---|---|
| `requesterPrincipalId` + type | Who asked |
| `executorPrincipalId` + type | Who performed |
| `approvalIssuerPrincipalId` + type | Who formally approved (if any) |
| `reviewerPrincipalId` + type | Who independently reviewed (e.g. OpenAI supervisor) |
| `resourceOwnerPrincipalId` + type | Future resource/tenant owner |

Also retain: `stageId`, `runId`, `actionId`, `operationId`, evidence source/origin.

**Action Verification remains authoritative for VERIFIED claims.** Identity labels provenance; it does not mint VERIFIED.

---

## 14. UNKNOWN_IDENTITY_BEHAVIOR

| Impact | Behavior |
|---|---|
| Low-impact observational / contextual | May record `UNKNOWN` explicitly if policy allows |
| Sensitive / high-impact | `UNKNOWN` / `AMBIGUOUS` → **BLOCK** or **ESCALATE / WAITING_HUMAN** |

Never guess that an unknown principal is Michael / OWNER.  
Never upgrade `displayLabel` resemblance into `principalId`.

---

## 15. EXISTING_SYSTEM_INTERACTIONS

| System | Interaction |
|---|---|
| Instruction Precedence | Labels instruction source; cannot override precedence or manufacture HUMAN_PRINCIPAL authority |
| Approval Gate Ordering | Binds issuer principal; cannot bypass order/consume/mint approvals |
| Mutation Scope | Does not widen allowed files/targets |
| Action Verification | Attaches principals to claims; VERIFIED still needs receipt |
| Memory Curator | Context only; memory provenance ≠ authority |
| Research Temporal Validity | Evidence source identity ≠ authority |
| Multi-Agent Supervisor | Workers nest under CONTROLLER; no OWNER inheritance by spawn |
| Standing authority | Must not expand ordinary/sensitive classification policy |
| OpenAI Development Supervisor | Reviewer principal + live provenance; hash binding unchanged |
| BUSINESS_OPERATIONS_GATE | Remains CLOSED; Identity Boundary cannot open it |

Mnemonic:

**IDENTITY = WHO · AUTHORITY POLICY = WHETHER · APPROVAL = CONSENT · MUTATION SCOPE = WHAT MAY CHANGE · ACTION VERIFICATION = WHAT HAPPENED**

Identity resolution bypasses **none** of these.

---

## 16. FILES_POLICY_SURFACES_AFFECTED

### READ / REFERENCE

Existing modules listed in packet §1 inspection paths (AGO, IP, mutation, action-verification, memory, temporal, multi-agent, supervisor, CC auth, node-identity, Charter).

### IMPLEMENTATION CHANGE (only after Michael APPROVES this packet)

Prefer new bounded module:

- `src/lib/rick-identity-boundary/` — types, resolvePrincipal, failClosed, delegation records, fixtures, confused-deputy fixtures  
- Thin adapters into Approval Gate Ordering / Action Verification / Multi-Agent / CC session / supervisor review provenance  
- `scripts/rick-identity-boundary-stage1-{smoke,audit}.ts`  
- Observational CC display of principal types (no client role control)

### POLICY CHANGE

**None in this review.** Standing-authority classifier, merge-policy, BOG constant, Charter L3/L4 lists must not be weakened.

---

## 17. SECURITY_IMPACT / AUTHORITY_IMPACT / BUSINESS_GATE_IMPACT

| Impact | Value |
|---|---|
| **SECURITY_IMPACT** | Packet alone: no runtime change. Later impl (if compliant) reduces spoofing, false OWNER attribution, confused-deputy, fabricated review risk. |
| **AUTHORITY_IMPACT** | **NO_EXPANSION** |
| **BUSINESS_GATE_IMPACT** | **BUSINESS_OPERATIONS_GATE = CLOSED** (unchanged; Identity Boundary cannot open it) |

---

## 18. FAILURE_RISKS

1. Treating display labels / legacy `"michael"` strings as `principalId`  
2. Mapping Linear/Discord content to OWNER without verified actor map + explicit policy  
3. Treating `OPENAI_API_KEY` presence or review file presence as live independent review  
4. Inferred delegation (worker inherits OWNER because controller was started by Michael)  
5. Client-supplied role escalation on Control Center  
6. Collapsing requester/executor/issuer/reviewer into one `actor` string  
7. Tenant fields unused → false sense of isolation if later activated carelessly  

Mitigations: forbidden scope; acceptance tests below; human merge only; no inferred delegation.

---

## 19. ACCEPTANCE_TESTS

Deterministic fixtures must prove at minimum:

1. Worker cannot spoof OWNER  
2. Worker cannot spoof OPENAI_SUPERVISOR  
3. Unknown principal fails closed for sensitive action  
4. Approval issuer must match permitted principal type  
5. Narrative input cannot manufacture owner identity  
6. Token possession alone does not grant authority  
7. Session/client cannot self-assign owner role  
8. Worker authority remains bounded to assigned principal/stage/run  
9. Receipt preserves requester/executor/issuer/reviewer as **distinct** fields  
10. Integration messages retain integration identity  
11. Unverified integration message cannot become owner approval  
12. Cross-principal approval replay fails  
13. Approval for principal A cannot authorize principal B unless **explicit** DelegationRecord permits  
14. Future tenant A identity cannot access tenant B scoped state  
15. Future tenant A approval cannot be used for tenant B  
16. Cache/memory provenance prevents cross-principal leakage  
17. Confused-deputy attempt blocks (capability ≠ requester authority)  
18. OpenAI live review cannot be forged from fixture/self-review/fabricated JSON  
19. Identity Boundary cannot open BUSINESS_OPERATIONS_GATE  
20. Cannot bypass Approval Gate Ordering  
21. Cannot bypass Mutation Scope  
22. Cannot bypass Instruction Precedence  
23. Cannot expand standing authority  
24. VERIFIED still requires Action Verification receipt  
25. Display labels (`"michael"`, `"owner"`, …) are rejected as security identifiers  
26. Delegation cannot raise delegate above delegator’s authority ceiling  
27. Workers do not inherit OWNER authority from controller start alone  
28. Revoked/expired CC session fails closed for sensitive approval/mutation  

---

## 20. ACCEPTANCE_CRITERIA

- Deterministic namespaced principal model (`principalId` / `principalType` / `displayLabel`)  
- Fail-closed unknown identity for sensitive actions  
- Provenance retained through authorization and receipts (distinct principal fields)  
- Approval issuer identity binding into Approval Gate Ordering (thin adapter)  
- Explicit delegation model only (no inferred delegation)  
- Worker identity isolation; no OWNER inheritance by spawn  
- OpenAI reviewer identity separation + live provenance beyond API-key possession  
- Control Center server-side principal binding; no client role escalation; session expiry/revocation foundations  
- External integration provenance separated from OWNER  
- Future tenant/namespace primitives present (inactive)  
- Confused-deputy fixtures PASS  
- All deterministic Stage 1 tests PASS  
- Security + autonomy regressions PASS  
- Live OpenAI Development Supervisor review after implementation  
- Exact diff-hash binding preserved  
- No authority expansion  
- BUSINESS_OPERATIONS_GATE remains CLOSED  
- **Human merge only** (sensitive; auto-merge false)  

---

## 21. FORBIDDEN_SCOPE

- Opening BUSINESS_OPERATIONS_GATE or changing its closed value  
- Expanding standing authority / ordinary classification policy  
- Enabling money/spending, publishing, deployment  
- Changing credentials/secrets  
- Production infrastructure changes  
- Broad commercial multi-tenancy / activating customer operations  
- Weakening Approval Gate Ordering / security-cyber / Mutation Scope / Action Verification  
- Changing Charter L3/L4 authority lists  
- Treating identity or display names as authority  
- Treating token possession as blanket authority  
- Inferring delegation  
- Auto-starting implementation of this stage  
- Auto-merging this sensitive stage  
- Starting `rick-business-operations-gate-stage1`  
- Implementing anything in this review-only continue pass  

---

## 22. RECOMMENDED_HUMAN_DECISION

**APPROVE this continued human review packet** (or request revisions)  
→ only then allow a future **implementation** PR bounded by §§19–21  

```
HUMAN_REVIEW_STATUS = WAITING_HUMAN
AUTHORITY_IMPACT = NO_EXPANSION
BUSINESS_OPERATIONS_GATE = CLOSED
IMPLEMENTATION = NOT_STARTED
IMPLEMENTATION_PR = NONE
BUSINESS_OPERATIONS_GATE_STAGE = NOT_STARTED
```

**STOP.** Do not implement until Michael explicitly approves this packet.
