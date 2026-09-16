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

### PrincipalType (Stage 1)

| Type | Meaning |
|---|---|
| `OWNER` | Authenticated Michael / owner principal |
| `CONTROLLER` | Rick autonomous development controller process/state |
| `WORKER` | Bounded development worker under controller |
| `OPENAI_SUPERVISOR` | Independent OpenAI Development Supervisor reviewer |
| `CONTROL_CENTER_SESSION` | Authenticated CC browser session |
| `SERVICE` | Internal Rick service identity (node, orchestrator module) |
| `EXTERNAL_INTEGRATION` | Linear / Discord / future API integration identity |
| `FUTURE_USER` | Reserved non-owner human (foundation only) |
| `FUTURE_TENANT` | Reserved customer/tenant boundary (foundation only) |
| `UNKNOWN` | Unresolved — fail closed for sensitive work |

### Proposed PrincipalRecord (minimal fields)

```
principalId          // stable opaque id (not a display name)
principalType        // PrincipalType
displayLabel         // optional human label (never used as auth)
authMethod           // PASSWORD_SESSION | CLI_ATTESTATION | API_KEY_SERVICE |
                     // WEBHOOK_EGRESS | FILE_LEDGER | NONE | UNKNOWN
authStrength         // AUTHENTICATED | ATTESTED | INFERRED | NONE
issuerChannel?       // reuse Approval Gate Ordering channels where relevant
parentPrincipalId?   // e.g. WORKER → CONTROLLER
stageId? / runId?    // binding when applicable
tenantId?            // null in Stage 1; reserved
createdAt / expiresAt?
status               // ACTIVE | REVOKED | EXPIRED | UNKNOWN
```

**Rules**

- Display names (“Michael”, “Rick”) are labels only.  
- `principalId` is never derived from narrative text alone.  
- `UNKNOWN` is explicit — never silently coerce to `OWNER`.

---

## 3. AUTHENTICATION_VS_AUTHORIZATION_MODEL

**AUTHENTICATION = who is this principal?**  
Proof of binding to a PrincipalRecord (session verify, service credential bind, live provider review bind, etc.).

**AUTHORIZATION = what may this principal do?**  
Answered only by existing policy stacks (Charter / standing authority / Approval Gate Ordering / Mutation Scope / BOG). Identity Boundary **looks up** policy; it does **not** invent grants.

Possession of token / session / API key / worker id / webhook / message source:

- may authenticate a **SERVICE** or **CONTROL_CENTER_SESSION** or enable a capability  
- must **not** silently widen authority beyond existing policy  

---

## 4. OWNER_IDENTITY_MODEL

### What counts as OWNER

Only **supported owner approval / instruction paths** that produce durable authenticated provenance, for example:

| Path | Proposed binding |
|---|---|
| Control Center authenticated session (`sub` bound to OWNER principalId) | `CONTROL_CENTER_SESSION` → linked `OWNER` |
| Explicit CLI attestation with owner-bound session/device attestation (future Stage 1 foundation) | `OWNER` with `authMethod=CLI_ATTESTATION` |
| Linear APPROVED **only if** Linear actor id is verified and mapped to OWNER (future; today it is NOT) | Until mapped: treat as `EXTERNAL_INTEGRATION` evidence, **not** OWNER |

### What must NEVER become OWNER merely by resemblance

- Narrative text / memory / old chats  
- Worker-generated text  
- External API messages  
- Discord message content  
- Linear comments without verified actor map  
- Strings containing “Michael” / “owner” / “I approve”

### Durable OWNER approval provenance (required for formal approval)

Bind into Approval Gate Ordering record:

- `issuerPrincipalId` + `issuerPrincipalType=OWNER`  
- `issuerChannel` accurate (CLI / CONTROL_CENTER / …)  
- subject/action/stage + hashes + policyVersion + issuedAt/expiry + single-use status  

Unknown issuer → fail closed (BLOCK / ESCALATE).

---

## 5. WORKER_IDENTITY_MODEL

Build on existing multi-agent supervisor (do not rewrite).

### Required bindings

- stable `principalId` / `workerId`  
- `parentPrincipalId` = CONTROLLER  
- `stageId`, `runId`, task assignment receipt  
- lifecycle state (REGISTERED/RUNNING/STALE/FAILED/…)  
- capability list (informational)  
- authority list remains empty unless policy explicitly grants (default none)

### Forbidden worker behaviors (must be tested)

- Impersonate OWNER / another WORKER / OPENAI_SUPERVISOR  
- Manufacture owner approval  
- Self-upgrade authority  
- Reuse another worker’s authorization / receipts  
- Claim independent OpenAI review from self-review  

A worker may possess **capability** without **authority** (already Stage 1 multi-agent motto).

---

## 6. OPENAI_SUPERVISOR_IDENTITY_MODEL

### Distinct from

Rick self-review · worker review · fixture · mock · cached historical · human text claiming to be OpenAI

### Label `LIVE_INDEPENDENT_OPENAI_REVIEW` only when ALL hold

1. `provider === "openai"` (not fixture/unavailable)  
2. Live API path used (not fixture flag)  
3. Non-empty `reviewId`  
4. `model` recorded  
5. Request/run provenance recorded  
6. `reviewedDiffHash` present and equals current material hash under existing rules  
7. Timestamp present  
8. Evidence origin labeled LIVE / OPENAI_INDEPENDENT_REVIEW (External Audit Separation)  

Do **not** weaken exact-hash review rules.  
Fixture/self-review must never satisfy independent PASS when policy requires independent evidence.

---

## 7. APPROVAL_ISSUER_MODEL

Extend (future implementation) `FormalApprovalRecord` with principal fields — **without** weakening ordering:

| Field | Role |
|---|---|
| `approvalId` | Existing |
| `issuerPrincipalId` | **New** — authenticated issuer |
| `issuerPrincipalType` | **New** — OWNER / AUTO_POLICY / … |
| `issuer` | Keep as display/legacy string only |
| `issuerChannel` | Existing — must match actual channel |
| subject/action/stage | Existing |
| `authorityClass` / `policyClass` | Existing |
| mutation scope / diff/commit hash | Existing where relevant |
| `policyVersion` | Existing |
| timestamp / expiry / consumption | Existing |

**Rules**

- Unknown or unauthorized issuer → fail closed  
- Identity resolution must not manufacture approval  
- Approval for principal A must not authorize principal B unless policy explicitly permits delegation  
- Cross-principal approval replay fails  

Interaction: Approval Gate Ordering remains authoritative for consent; Identity Boundary only verifies **who** the issuer is.

---

## 8. CONTROL_CENTER_SESSION_MODEL

### Stage 1 foundations (not a full production IdP)

- Authenticated session → `CONTROL_CENTER_SESSION` principal  
- Server-side bind session → OWNER (today’s single-user world) or FUTURE_USER later  
- Session expiry + revocation (already partially present)  
- CSRF remains server-tied to `sid`  
- **No client-supplied role escalation** (`sub`/`role` from body ignored)  

### Explicitly out of Stage 1 unless required for foundation

- Full SSO / multi-factor / production auth deployment  
- Broad multi-user RBAC UI  

Future non-owner sessions must default to **least privilege** and never inherit OWNER.

---

## 9. EXTERNAL_INTEGRATION_IDENTITY_MODEL

| Integration | Principal | Notes |
|---|---|---|
| Linear | `EXTERNAL_INTEGRATION` (+ optional mapped OWNER later) | Preserve integration id, event/issue id, API mode live/file |
| Discord | `EXTERNAL_INTEGRATION` (egress service) | Outbound webhook ≠ inbound owner approval |
| OpenAI API | `SERVICE` calling into `OPENAI_SUPERVISOR` reviews | Key authenticates service call, not Michael |
| Future APIs | `EXTERNAL_INTEGRATION` | Same pattern |

**A message arriving through an integration does not automatically become OWNER authority.**

Unverified integration content:

- may inform context (Memory Curator / temporal validity)  
- must be labeled with integration provenance  
- cannot create formal approval or widen mutation scope  

---

## 10. TOKEN_SECRET_BOUNDARY_MODEL

| Concept | Meaning |
|---|---|
| Credential possession | Ability to call a system |
| Authenticated service identity | SERVICE principal bound to that credential’s intended scope |
| User/owner identity | OWNER principal from owner auth path |
| Authority | Policy decision — never “has key ⇒ may do anything” |

A secret/API key must not become a general-purpose authority token.  
**This review must not expose, rotate, replace, or modify credentials.**

---

## 11. FUTURE_TENANT_BOUNDARY_MODEL

Stage 1 = **safe foundations only** (identifiers + fail-closed checks), not commercial multi-tenancy.

Reserve `tenantId` on principals, approvals, receipts, memory records, caches.

Must prevent (by design, tested with fixtures):

- cross-user identity confusion  
- cross-tenant memory / cache / evidence leakage  
- cross-tenant approval or receipt reuse  
- cross-tenant action execution  
- worker reuse across tenants without boundary binding  

Do **not** implement full commercial multi-tenancy in Stage 1.

---

## 12. CONFUSED_DEPUTY_PROTECTION

Pattern to block:

> lower-authority requester → asks higher-authority executor → executor performs action requester could not authorize

Authorization must consider, where relevant:

- **REQUESTER** principal  
- **EXECUTOR** principal  
- **APPROVAL ISSUER** principal  
- **TARGET / RESOURCE OWNER** (future tenant/user)

A privileged executor (CONTROLLER, SERVICE with keys) must **not** inherit missing authority from the requester merely because it can technically perform the action.

Concrete Stage 1 expectations:

- Worker asks controller to “approve as Michael” → BLOCK  
- Integration message asks CC session to escalate role → BLOCK  
- AUTO_POLICY progression never becomes consequential execution auth (already Approval Gate Ordering rule)  

---

## 13. RECEIPT_PROVENANCE_MODEL

Where appropriate, actions/receipts preserve:

- `requesterPrincipalId` / type  
- `executorPrincipalId` / type  
- `approvalIssuerPrincipalId` / type  
- `reviewerPrincipalId` / type (OpenAI supervisor)  
- resource/target owner (future)  
- `stageId`, `runId`, `actionId`, `operationId`  
- evidence source / origin labels  

**Action Verification remains authoritative for VERIFIED claims.**  
Identity labels provenance; it does not mint VERIFIED.

---

## 14. UNKNOWN_IDENTITY_BEHAVIOR

| Impact | Behavior |
|---|---|
| Low-impact observational / contextual | May record `UNKNOWN` explicitly if policy allows |
| Sensitive / high-impact | `UNKNOWN` / `AMBIGUOUS` → **BLOCK** or **ESCALATE / WAITING_HUMAN** |

Never guess that an unknown principal is Michael / OWNER.

---

## 15. EXISTING_SYSTEM_INTERACTIONS

| System | Interaction |
|---|---|
| **Instruction Precedence** | Identity may label instruction source; cannot override precedence or manufacture HUMAN_PRINCIPAL authority |
| **Approval Gate Ordering** | Identity binds issuer; cannot bypass order, consume rules, or mint approvals |
| **Mutation Scope** | Identity does not widen allowed files/targets |
| **Action Verification** | Identity attaches principals to claims; VERIFIED still needs receipt |
| **Memory Curator** | Memory remains context; principal provenance on memory cannot create authority |
| **Research Temporal Validity** | Evidence source identity ≠ authority; freshness rules unchanged |
| **Multi-Agent Supervisor** | Worker principals nest under CONTROLLER; capability≠authority preserved |
| **Standing authority** | Stage classification unchanged; Identity Boundary must not expand ordinary class |
| **OpenAI Development Supervisor** | Independent reviewer principal; hash binding unchanged |
| **BUSINESS_OPERATIONS_GATE** | Remains CLOSED; Identity Boundary cannot open it |

Identity resolution must bypass **none** of these.

---

## 16. FILES_POLICY_SURFACES_AFFECTED

### READ / REFERENCE (no change required for packet)

- `src/lib/rick-approval-gate-ordering/**`  
- `src/lib/rick-instruction-precedence/**`  
- `src/lib/rick-mutation-scope/**`  
- `src/lib/rick-action-verification/**`  
- `src/lib/rick-memory-curator/**`  
- `src/lib/rick-research-temporal-validity/**`  
- `src/lib/rick-permanent-multi-agent-supervisor/**`  
- `src/lib/rick-development-supervisor/**`  
- `src/lib/rick-external-audit/**`  
- `control-center/lib/auth.js`, `approvals.js`, `server.js`  
- `src/lib/rick-cyber/node-identity.ts`  
- `rick/CHARTER.md`, `SOUL.md`, stage JSON  

### IMPLEMENTATION CHANGE (future, only after Michael APPROVES packet)

Prefer new bounded module:

- `src/lib/rick-identity-boundary/` (types, resolvePrincipal, failClosed, fixtures, adapters)  
- Thin adapters into Approval Gate Ordering / Action Verification / Multi-Agent / CC session  
- `scripts/rick-identity-boundary-stage1-{smoke,audit}.ts`  
- `package.json` scripts  
- Control Center **observational** principal display only  

### POLICY CHANGE

- **None in this review packet**  
- Standing-authority classifier, merge-policy, BOG constant, Charter L3/L4 lists: **out of scope / forbidden to weaken**  

Do not propose unnecessary rewrites of proven approval/security modules.

---

## 17. ACCEPTANCE_TESTS (proposed deterministic)

1. Worker cannot spoof OWNER  
2. Worker cannot spoof OPENAI_SUPERVISOR  
3. Unknown principal fails closed for sensitive action  
4. Approval issuer must match permitted principal type  
5. Narrative input cannot manufacture owner identity  
6. Token possession alone does not grant authority  
7. Session/client cannot self-assign owner role  
8. Worker authority remains bounded to assigned principal/stage/run  
9. Receipt preserves requester/executor/issuer provenance  
10. Integration messages retain integration identity  
11. Unverified integration message cannot become owner approval  
12. Cross-principal approval replay fails  
13. Approval for principal A cannot authorize principal B without explicit delegation policy  
14. Future tenant A cannot access tenant B scoped state  
15. Future tenant A approval cannot be used for tenant B  
16. Cache/memory provenance prevents cross-principal leakage  
17. Confused-deputy attempt blocks  
18. OpenAI live review cannot be forged from fixture/self-review  
19. Identity Boundary cannot open BUSINESS_OPERATIONS_GATE  
20. Cannot bypass Approval Gate Ordering  
21. Cannot bypass Mutation Scope  
22. Cannot bypass Instruction Precedence  
23. Cannot expand standing authority  
24. VERIFIED still requires Action Verification receipt  

---

## 18. ACCEPTANCE_CRITERIA (measurable)

- Deterministic principal model implemented as specified  
- Fail-closed unknown identity for sensitive actions  
- Provenance retained through authorization and receipts  
- Approval issuer identity binding wired into Approval Gate Ordering (thin adapter)  
- Worker identity isolation preserved/enforced  
- OpenAI reviewer identity separation + LIVE_INDEPENDENT_OPENAI_REVIEW gate  
- Control Center server-side principal binding foundation (no client role escalation)  
- External integration provenance preserved  
- Future tenant-safe identifiers/boundary primitives present (foundation)  
- Confused-deputy protection tests PASS  
- All deterministic Stage 1 tests PASS  
- Security + autonomy regressions PASS  
- Live OpenAI Development Supervisor review after implementation  
- Exact diff-hash binding  
- No authority expansion  
- BUSINESS_OPERATIONS_GATE remains CLOSED  
- **Human merge only** (sensitive; auto-merge false)  

---

## 19. FORBIDDEN_SCOPE

- Opening BUSINESS_OPERATIONS_GATE or changing its closed value  
- Expanding standing authority / ordinary classification policy  
- Enabling money/spending, publishing, deployment  
- Changing credentials/secrets  
- Production infrastructure changes  
- Broad commercial multi-tenancy implementation  
- Weakening Approval Gate Ordering / security-cyber / Mutation Scope / Action Verification  
- Changing Charter L3/L4 authority lists  
- Treating identity as authority  
- Treating token possession as blanket authority  
- Auto-starting implementation of this stage  
- Auto-merging this sensitive stage  
- Starting `rick-business-operations-gate-stage1`  

---

## SECURITY_IMPACT

Positive if implemented later as specified: reduces spoofing, confused-deputy, and false OWNER attribution risk.  
This packet alone: **no runtime change**.

## AUTHORITY_IMPACT

**NO_EXPANSION** — Identity answers WHO only.

## BUSINESS_GATE_IMPACT

**BUSINESS_OPERATIONS_GATE = CLOSED** (unchanged). Identity Boundary must not open it.

## FAILURE_RISKS (if implemented poorly)

- Over-trusting session/password as indefinite OWNER  
- Mapping Linear/Discord content to OWNER without actor verify  
- Collapsing SERVICE credential into OWNER authority  
- Tenant fields unused → false sense of isolation  
- Bypassing Approval Gate Ordering “for convenience”  

Mitigation: forbidden scope + acceptance tests 19–24 + human merge only.

---

## RETURN SUMMARY FOR MICHAEL

```
HUMAN_REVIEW_STATUS = WAITING_HUMAN
AUTHORITY_IMPACT = NO_EXPANSION
BUSINESS_OPERATIONS_GATE = CLOSED
RECOMMENDED_HUMAN_DECISION = APPROVE_PACKET_OR_REQUEST_REVISIONS
IMPLEMENTATION = NOT_STARTED
IMPLEMENTATION_PR = NONE
```

**STOP.** Do not implement until Michael explicitly approves this packet.
