# HUMAN REVIEW PACKET — rick-cloud-local-secure-transport-stage1

**Status:** CL-A **APPROVED** (2026-09-17) — design locked; CL-B authorization packet WAITING_HUMAN (do **not** implement)  
**Stage:** Rick Cloud Local Secure Transport — Stage 1 (sequence 590)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-16 · **CL-A approved:** 2026-09-17 (after label revision)  
**See also:** `CL_A_APPROVED.md` · `IMPLEMENTATION_AUTHORIZATION_PACKET.md` (CL-B)  
**Controller:** WAITING_HUMAN · next=`rick-cloud-local-secure-transport-stage1` · activeStageId=`null`  
**Prerequisite:** PR #89 WS-B post-merge **PASS** (`rick-worker-sandbox-isolation-stage1`, merge `45d8844`); Stage 585 **PASS**  
**BUSINESS_OPERATIONS_GATE:** CLOSED  
**GATE_OPEN_DECISION_C:** KEEP_CLOSED  
**LIVE_AUTHORITY_DECISION_D:** NOT_AUTHORIZED  
**TENANT_ISOLATION_VERIFIED:** NO  
**Hourly polling:** OFF  
**Authority expansion in this packet:** NO  

```
CL_A_DESIGN = APPROVED
CL_B_IMPLEMENTATION = WAITING_HUMAN
CL_C_PERSISTENT_CONNECTION = NOT_AUTHORIZED
CL_D_NETWORK_TUNNEL_RELAY = NOT_AUTHORIZED
CL_E_REMOTE_EXECUTION = NOT_AUTHORIZED
CL_F_CREDENTIAL_MUTATION = NOT_AUTHORIZED
CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED = NO
```

---

## Non-negotiable state block (do not override without explicit human decisions)

```
BUSINESS_OPERATIONS_GATE              = CLOSED
GATE_OPEN_DECISION_C                  = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D             = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED             = NO
IMPLEMENTATION_STARTED                = NO
REAL_TRANSPORT_MUTATIONS_EXECUTED     = NO
CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED = NO
CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED = NO
CURRENT_SECURE_CHANNEL_STATUS         = NOT_CONFIGURED
CL-A (design)                         = APPROVED
CL-B (verification tooling / fixtures)= WAITING_HUMAN
CL-C (persistent connection)          = NOT_AUTHORIZED
CL-D (network / tunnel / VPN / relay) = NOT_AUTHORIZED
CL-E (remote execution capability)    = NOT_AUTHORIZED
CL-F (credential mutation)            = NOT_AUTHORIZED
```

This packet is **HUMAN REVIEW ONLY**. It does **not** authorize implementation, live connection, tunnel/VPN enablement, remote execution, or credential mutation. Always-on daemon / public inbound exposure remain subsumed under CL-C/D and are **not** authorized.

---

## Recommended human decisions (do not bundle)

| Decision | Subject | Status |
|---|---|---|
| **CL-A** | Approve Cloud↔Local secure transport **design** (this packet) | **WAITING_HUMAN** |
| **CL-B** | Authorize **verification tooling/fixtures** implementation | **NOT_AUTHORIZED** |
| **CL-C** | Authorize **real persistent Local↔Cloud connection** (incl. always-on local process for that link) | **NOT_AUTHORIZED** |
| **CL-D** | Authorize **network exposure / tunnel / VPN / relay** (incl. public inbound) | **NOT_AUTHORIZED** |
| **CL-E** | Authorize **production remote-execution capability** | **NOT_AUTHORIZED** |
| **CL-F** | Authorize **credential provisioning/rotation** that changes real access | **NOT_AUTHORIZED** |

Preferred Stage 1 path after design approval: **CL-A → CL-B only** (read-only verification foundation).

This packet does **not** authorize CL-B/C/D/E/F, auto-start, auto-merge, network mutation, tunnel creation, or opening BOG.

---

## Explicit non-actions (this run / Stage 1 preferred scope)

Do **not**:

- implement Stage 590  
- create `src/lib/rick-cloud-local-secure-transport/`  
- establish a live Cloud↔Local socket/session  
- enable Tailscale / Cloudflare Tunnel / ngrok / SSH tunnel / WireGuard / VPN  
- open public inbound ports for Rick/Hermes/Ollama  
- start an always-on transport daemon  
- mutate credentials or issue production certificates  
- claim `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES`  
- treat vault/git sync as secure live transport PASS  
- open BUSINESS_OPERATIONS_GATE or authorize Decision D  

---

## 0. Post-merge context (observed fact)

| Field | Value |
|---|---|
| PR #89 | human-merged |
| Merge commit | `45d8844c897324c567f3faafe67129b8673784d3` |
| Reviewed tip | `575898a7115f0cc52b28e4705c7cae9902753473` |
| OpenAI review | `sup_e8f588579a1d03fd` / openai / `gpt-4.1-mini-2025-04-14` / APPROVE |
| Approved diff hash | `3dff4062d9a4f5b4b49775df078031839e9fa1f68b7e10bf5c453cf4ebfe90d2` |
| MERGED_HASH_VERIFICATION | **PASS** |
| OPENAI_REVIEW_BINDING | **PASS** |
| WS-B durable status | **PASS** |
| Stage 590 registration | **PLANNED** (`.hermes/development/stages/rick-cloud-local-secure-transport-stage1.json`) |
| Implementation of Stage 590 | **NOT STARTED** (`src/lib/rick-cloud-local-secure-transport/` **absent**) |

---

## 1. CORE STAGE GOAL

Establish a truthful, fail-closed:

**CLOUD ↔ LOCAL SECURE TRANSPORT VERIFICATION FOUNDATION**

Stage 590 (this packet) is **protocol/design + verification model only**. It defines:

- what “secure transport” means in Rick’s architecture  
- how to report current transport state without lying  
- how future live channels must separate **transport authentication** from **command authorization**  
- what evidence is required before any `SECURE_TRANSPORT_VERIFIED` or `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES` claim  

Stage 590 does **not** require or prove a live Cloud↔Local connection.

---

## 2. SCHEMA_EXISTS vs SECURE_TRANSPORT_VERIFIED (critical distinction)

| Term | Meaning | Current repo state |
|---|---|---|
| **SCHEMA_EXISTS** | Types, classifiers, audit helpers, vault landing, or design envelopes exist in code/docs | **YES** — Phase 12 hybrid (`src/lib/rick-hybrid/**`), Cyber Stage 4 node identity (`src/lib/rick-cyber/node-identity.ts`), stage registration JSON |
| **SECURE_TRANSPORT_VERIFIED** | Evidence-backed claim that an authenticated, integrity-protected, appropriately encrypted live channel between Cloud Rick and Local Rick is operating as designed | **NO** — not claimable |
| **CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED** | Durable operational flag for live secure channel | **NO** — must remain NO until CL-C + evidence + separate human acceptance |
| **EXTERNAL_SYNC_SECURITY_DEPENDENCY** | De facto path depends on Git/Obsidian/OneDrive/Obsidian Sync provider security | **YES** — current de facto path |

**Rules:**

- `SCHEMA_EXISTS` **≠** `SECURE_TRANSPORT_VERIFIED`  
- Fixture/smoke PASS for hybrid classifier **≠** live transport PASS  
- Vault note landing **≠** authenticated command channel  
- `loadOrCreateNodeIdentity()` fingerprint **≠** mutual authentication  
- Registration PLANNED **≠** implementation authorized  

Absence of live-channel evidence ⇒ report **NOT_CONFIGURED** / **EXTERNAL_SYNC_SECURITY_DEPENDENCY** / **UNKNOWN**, never PASS for secure live transport.

---

## 3. CURRENT FINDINGS FROM REPO (evidence-backed)

Legend: **FACT** = inspected in repo · **STALE** = older report · **INFERRED RISK** = design concern · **NOT VERIFIED** = cannot claim PASS

### 3.1 De facto Cloud↔Local path today (FACT)

| Piece | Role | Secure live transport? |
|---|---|---|
| **Git brain** (`rick-hermes-brain` / sync scripts) | Shared mission, skills, SOUL, config templates | **NO** — versioned file sync, not authenticated live channel |
| **Obsidian vault / RickVault** (`vault/`, OneDrive) | Shared knowledge landing | **NO** — `auditCloudLocalTransport()` classifies **EXTERNAL_SYNC_SECURITY_DEPENDENCY** |
| **`scripts/sync-hermes.ps1`** | Windows Local Rick identity/skills sync | **NO** — local file copy into `%LOCALAPPDATA%\hermes` |
| **Bridge A policy** (`rick/CURSOR-JEEVES-ACCESS.md`) | Shared brain only; **no live socket to local Hermes** | **FACT** — explicit locked decision |

**CURRENT_TRANSPORT_STATUS = EXTERNAL_SYNC_SECURITY_DEPENDENCY / NOT_CONFIGURED for secure channel**

### 3.2 Phase 12 hybrid (FACT)

| Source | Finding |
|---|---|
| `rick/core/PHASE-12-SPEC.md` | IMPLEMENTED fixture classifier; explicit non-goal: **live dual-runtime daemon (PARTIAL / later)** |
| `src/lib/rick-hybrid/**` | Classifier + vault landing; `resultsLandInSharedVault: true` |
| `.hermes/skills/rick-hybrid/SKILL.md` | Skill documents hybrid routing to vault |

**HYBRID_STATUS = SCHEMA_EXISTS; LIVE_DAEMON = PARTIAL/DEFERRED; NOT secure transport VERIFIED**

### 3.3 Cyber Stage 4 node identity + transport audit (FACT)

From `src/lib/rick-cyber/node-identity.ts`:

| API / type | Current behavior |
|---|---|
| `auditCloudLocalTransport()` | `classification: EXTERNAL_SYNC_SECURITY_DEPENDENCY`; `encryption: PROVIDER_DEPENDENT`; `authentication: PROVIDER_DEPENDENT`; `vaultIsAuthorization: false` |
| `authenticateNodeClaim()` | **Always** `{ ok: false, reason: NODE_SPOOF_DENIED ... }` — no shared secret protocol |
| `AuthenticatedNodeMessage` | `integrity: "UNVERIFIED_DESIGN"` — placeholder envelope only |
| `vaultNoteGrantsAuthorization()` | Always `granted: false` |
| `loadOrCreateNodeIdentity()` | Creates local JSON identity file; fingerprint is **not** a credential |

### 3.4 Stage 590 registration (FACT)

| Source | Finding |
|---|---|
| `.hermes/development/stages/rick-cloud-local-secure-transport-stage1.json` | `PLANNED`; `requiresHumanReview: true`; `stopCondition: WAITING_HUMAN before implementation` |
| `src/lib/rick-cloud-local-secure-transport/` | **Does not exist** |
| `npm run smoke:rick-cloud-local-secure-transport-stage1` | Registered in stage spec; implementation scripts **not present** in this packet’s scope |

### 3.5 Application bind intent (FACT — not same as transport verified)

| Service | Default bind |
|---|---|
| Rick Next (`package.json`) | `127.0.0.1:3847` |
| Control Center (`control-center/server.js`) | `127.0.0.1:8788` |
| Control Deck (`control-deck/.env.example`) | `127.0.0.1:3849` |

Localhost bind **intent** reduces exposure risk but does **not** prove Windows Local Rick endpoint verified, mutual auth configured, or live secure channel exists.

### 3.6 Tunnels / VPN / relays (FACT)

| Search | Result |
|---|---|
| Tailscale / Cloudflare / ngrok / SSH in repo | Mentioned as **recommendations only** in cyber docs and `auditCloudLocalTransport()` notes |
| Product enablement code | **No active Rick transport enablement found** |
| HP/WS prior packets | Explicitly forbid tunnel creation in design-only stages |

### 3.7 Authority / tenant / BOG (FACT)

| Field | Value |
|---|---|
| BUSINESS_OPERATIONS_GATE | CLOSED |
| GATE_OPEN_DECISION_C | KEEP_CLOSED |
| LIVE_AUTHORITY_DECISION_D | NOT_AUTHORIZED |
| TENANT_ISOLATION_VERIFIED | NO |

### 3.8 Contradictions / stale risks

| Item | Risk |
|---|---|
| Phase 12 “IMPLEMENTED” label | Must not be read as live secure transport IMPLEMENTED |
| Distinct `nodeId` strings in memory file | Naming only — not mutual auth |
| Control Center auth/session | Auth on CC **≠** Cloud↔Local transport safe |
| Cloud Agent VM localhost binds | Observed on ephemeral pod **≠** Windows Local Rick verified |
| OneDrive/Obsidian sync encryption | Provider-dependent — repo must not invent PASS |

---

## 4. TRANSPORT SECURITY DIMENSIONS 1–18 (expected current status)

| # | Dimension | Expected current status |
|---|---|---|
| 1 | Channel classification truthfulness | **EXTERNAL_SYNC_SECURITY_DEPENDENCY** (vault/git path) |
| 2 | Live socket/session channel | **NOT_CONFIGURED** |
| 3 | Encryption in transit (secure channel) | **PROVIDER_DEPENDENT** (sync providers) / **UNKNOWN** (no live channel) |
| 4 | Authentication in transit (secure channel) | **PROVIDER_DEPENDENT** / **NOT_CONFIGURED** |
| 5 | Mutual authentication (Cloud↔Local) | **NOT_CONFIGURED** — `authenticateNodeClaim` always denies |
| 6 | Node/host identity binding | **PARTIAL_SCHEMA_ONLY** — `RickNodeIdentity` exists; trust root does not |
| 7 | Message integrity (MAC/signature) | **UNVERIFIED_DESIGN** — `AuthenticatedNodeMessage.integrity` |
| 8 | Replay protection | **NOT_CONFIGURED** |
| 9 | Command authorization separation from transport | **DESIGN_ONLY** — must be enforced in future CL-B+ |
| 10 | Remote execution boundary | **DESIGN_ONLY** — no live remote shell channel |
| 11 | Idempotency / duplicate handling | **NOT_CONFIGURED** for transport commands |
| 12 | Disconnect / resume semantics | **NOT_CONFIGURED** |
| 13 | Network exposure (Rick services) | **LOCALHOST_BIND_INTENT** — **EXTERNAL_VERIFICATION_REQUIRED** on Windows Local Rick |
| 14 | Tunnel/VPN/relay state | **MENTIONED_NOT_ENABLED** |
| 15 | Secret/token handling | **DESIGN_ONLY** — no shared secret protocol |
| 16 | Tenant boundary over transport | **NOT_VERIFIED** — `TENANT_ISOLATION_VERIFIED=NO` |
| 17 | Control Center transport status surface | **NOT_IMPLEMENTED** |
| 18 | Authority gates unchanged (BOG, Decision D, Instruction Precedence, etc.) | **VERIFIED_BY_POLICY** (unchanged; not transport PASS) |

---

## 5. PROPOSED STATUS MODEL (canonical enum)

```
UNKNOWN
NOT_CONFIGURED
EXTERNAL_SYNC_SECURITY_DEPENDENCY
EXTERNAL_VERIFICATION_REQUIRED
PROVIDER_DEPENDENT
PARTIALLY_VERIFIED
DESIGN_ONLY
UNVERIFIED_DESIGN
LOCAL_ONLY
NOT_IMPLEMENTED
SECURE_TRANSPORT_VERIFIED
UNSAFE_EXPOSURE_DETECTED
RECONCILE_REQUIRED
NODE_SPOOF_DENIED
```

**Rules:**

- Default absent evidence ⇒ **UNKNOWN** or **NOT_CONFIGURED**  
- Git/vault/OneDrive path ⇒ **EXTERNAL_SYNC_SECURITY_DEPENDENCY** (not SECURE_TRANSPORT_VERIFIED)  
- `SECURE_TRANSPORT_VERIFIED` requires explicit evidence bundle + human acceptance (later CL-C scope)  
- Provider encryption/auth ⇒ **PROVIDER_DEPENDENT** until externally attested  
- Design types without crypto ⇒ **UNVERIFIED_DESIGN** / **DESIGN_ONLY**  

---

## 6. ENDPOINT / HOST IDENTITY MODEL

Canonical endpoint roles (proposed):

| Role ID | Description | Examples |
|---|---|---|
| `CLOUD_CONTROLLER` | Cloud orchestration / Cursor Cloud Agent / cloud Rick runtime | Cursor pod, cloud Rick Next if deployed |
| `CURSOR_CLOUD_AGENT` | Ephemeral cloud dev agent environment | This VM class |
| `WINDOWS_LOCAL_RICK` | Michael’s PC — Local Rick / Hermes home `%LOCALAPPDATA%\hermes` | Primary local execution host |
| `DURABLE_LINUX_RICK` | Long-lived Linux Rick host (if any) | Not verified from Cloud Agent |
| `CONTROL_CENTER` | CC server default `127.0.0.1:8788` | Local ops UI |
| `UNKNOWN_ENDPOINT` | Ambiguous / unproven host | Fail-closed label |

**Identity rules:**

- `RickNodeIdentity.nodeId` is a **local durable label**, not proof of remote peer identity  
- Host fingerprint is **non-secret** trait hash — not a credential  
- Vault text claiming “I am Local Rick” ⇒ **NODE_SPOOF_DENIED** until real mutual auth exists  
- Reports must state **which endpoint was observed** vs **which endpoint is assumed**  

---

## 7. MUTUAL AUTHENTICATION REQUIREMENTS (AUTH ≠ AUTHORIZATION)

**Transport authentication** (proposed minimum before any trust):

1. Prove peer endpoint identity (mTLS cert, signed node credential, or approved overlay identity)  
2. Prove freshness (nonce / short-lived token / session binding)  
3. Prove channel integrity (MAC or AEAD)  
4. Bind connection to explicit `fromNodeId` / `toNodeId` / purpose scope  

**Explicit separation:**

| Layer | Question | May transport satisfy alone? |
|---|---|---|
| Transport auth | “Is this really my Local Rick peer on a protected channel?” | N/A — necessary not sufficient |
| Command authorization | “Is this specific command allowed now?” | **NO** — still requires Instruction Precedence, Identity Boundary, Approval Gate, Mutation Scope, Action Verification, BOG |

**Current repo:** `authenticateNodeClaim()` always denies; **no shared secret protocol**. Mutual auth = **NOT_CONFIGURED**.

---

## 8. ENCRYPTION / TLS REQUIREMENTS (design only — no cert creation in CL-A)

**Design requirements (future implementation must meet):**

- Localhost-only control plane traffic may remain plaintext **only** while bind stays `127.0.0.1` **and** exposure attestation agrees  
- Any non-localhost Rick/Control Center/Control Deck transport ⇒ **TLS_EXPECTED** minimum  
- Certificate issuance, rotation, pinning, and trust store management are **out of CL-A scope** — design references only  
- Sync providers (OneDrive/Obsidian) ⇒ report **PROVIDER_DEPENDENT**; do not claim repo-verified E2E encryption  

**CL-A explicitly does NOT:**

- generate production certs  
- install CA material  
- open TLS listeners  
- weaken existing localhost bind intent  

---

## 9. MESSAGE INTEGRITY / REPLAY PROTECTION ENVELOPE (design)

Extend `AuthenticatedNodeMessage` concept (still **UNVERIFIED_DESIGN** until CL-B+):

| Field | Purpose |
|---|---|
| `messageId` | Unique message identifier |
| `fromNodeId` / `toNodeId` | Endpoint binding |
| `purpose` | Narrow command class / channel scope |
| `issuedAt` / `expiresAt` | Freshness window |
| `nonce` | Replay resistance |
| `idempotencyKey` | Safe retry semantics |
| `payloadHash` | Integrity over canonical body |
| `integrity` | `UNVERIFIED_DESIGN` → future `HMAC` / `SIGNATURE` / `AEAD` |
| `sequence` / `lastSeenSequence` | Optional ordering guard |
| `sessionId` | Bind to authenticated session |

**Rules:**

- Replayed/expired messages ⇒ reject; do not execute  
- Missing integrity field ⇒ fail closed  
- Envelope presence in types **≠** verified crypto  

---

## 10. COMMAND AUTHORIZATION SEPARATION (transport never bypasses)

Even with perfect transport auth, these gates remain mandatory for consequential work:

1. **Instruction Precedence** — canon beats ad-hoc remote text  
2. **Identity Boundary** — role ≠ authority; no impersonation  
3. **Approval Gate** — human/automation approvals still required  
4. **Mutation Scope** — allowlisted paths/receipts only  
5. **Action Verification** — post-conditions checked  
6. **BUSINESS_OPERATIONS_GATE** — remains **CLOSED** unless Decision C separately opened  

**Forbidden pattern:** “Authenticated transport message” that auto-executes shell, spend, publish, firewall change, BOG mutation, or standing-authority change.

`vaultNoteGrantsAuthorization()` and `authenticateNodeClaim()` already encode fail-closed posture.

---

## 11. REMOTE EXECUTION BOUNDARY (reject arbitrary shell)

**Design boundary (CL-A):**

| Allowed future transport purposes (examples) | Forbidden without separate authorization |
|---|---|
| Status ping / health attestation | Arbitrary shell execution |
| Read-only capability reports | Arbitrary file read outside scope |
| Approved command envelopes with explicit scope | Credential exfiltration |
| Idempotent reconcile hints | Firewall/port mutation |
| | BOG / Decision D actions |
| | Standing-authority / Charter L3/L4 changes |

Remote execution must remain behind existing execution engines, sandbox policy, and approval gates — transport is **not** a superuser channel.

---

## 12. IDEMPOTENCY / DUPLICATE / RECONCILE_REQUIRED

**Design requirements:**

- Consequential transport commands carry `idempotencyKey`  
- Duplicate delivery with same key ⇒ no double mutation  
- Conflicting duplicate (same key, different payload) ⇒ **RECONCILE_REQUIRED** + human review  
- Out-of-order sequences ⇒ fail closed or explicit reconcile workflow  
- Transport layer retries must not bypass approval or mutation receipts  

**Current status:** **NOT_CONFIGURED** (no live command transport).

---

## 13. DISCONNECT / RESUME

**Design requirements:**

- Sessions have explicit lifecycle: `CONNECTING | AUTHENTICATED | DEGRADED | DISCONNECTED`  
- Resume after disconnect requires **re-authentication** (not implicit trust)  
- Stale session state must not authorize new mutations  
- CC status surface shows last seen / stale warning  
- Git/vault path may continue asynchronously — must be labeled **EXTERNAL_SYNC_SECURITY_DEPENDENCY**, not “session resumed”  

**Current status:** **NOT_CONFIGURED**.

---

## 14. NETWORK EXPOSURE — prefer Local; compare without authorizing

**Preference:** Rick/control surfaces remain **not publicly reachable** by default.

| Exposure class | Description | Stage 590 authorization |
|---|---|---|
| Localhost bind (`127.0.0.1`) | Intended default for Next/CC/Deck | **Design reference only** — not verified on Windows Local Rick |
| LAN bind | Higher risk; requires perimeter evidence | **NOT_AUTHORIZED** (CL-D — network exposure) |
| Public inbound | Direct internet exposure | **NOT_AUTHORIZED** (CL-D — network exposure) |
| Outbound-only from Local Rick | Local initiates connection outward | **Preferred design direction** for later CL-C evaluation |
| Provider sync path | OneDrive/Obsidian | **De facto today** — **EXTERNAL_SYNC_SECURITY_DEPENDENCY** |

Absence of attestation on Windows host ⇒ **EXTERNAL_VERIFICATION_REQUIRED** for exposure claims.

---

## 15. ARCHITECTURE OPTIONS A–E (detailed comparison — not authorization)

| Criterion | **A — Outbound persistent** (Local Rick → Cloud) | **B — Outbound polling** (Local Rick polls Cloud) | **C — Authenticated relay** (third-party broker) | **D — Private VPN/overlay** (Tailscale/WireGuard) | **E — Direct inbound public** |
|---|---|---|---|---|---|
| Connection direction | Local initiates persistent outbound | Local initiates periodic outbound | Both via relay | Overlay network | Internet inbound to Local Rick |
| Public inbound required | **No** | **No** | Depends on relay | **No** (overlay) | **Yes** |
| NAT traversal | Favorable | Favorable | Relay-dependent | Overlay handles | Hard / risky |
| Always-on daemon on Local | **Likely yes** | **Likely yes** (lighter) | Client + relay uptime | VPN client daemon | Listener daemon |
| Mutual auth complexity | Medium | Medium | High (trust relay + peers) | Medium (overlay identity) | High |
| Blast radius if misconfigured | Medium | Lower (no persistent hole) | Relay compromise | Overlay membership | **Critical** |
| Fits Bridge A today | No (live channel) | No | No | No | **Explicitly rejected** in `CURSOR-JEEVES-ACCESS.md` |
| CL-C (persistent connection / always-on transport process) needed | **Yes** | **Yes** (lighter polling process) | **Yes** | **Yes** | **Yes** |
| CL-D (network exposure / tunnel / VPN / relay / public inbound) needed | **No** (outbound-only) | **No** (outbound-only) | **Yes** (relay) / Maybe exposure | **Yes** (VPN/overlay) | **Yes** (public inbound) |
| CL-E (production remote execution) needed | **No** (transport ≠ execution) | **No** | **No** | **No** | **No** |
| CL-F (credential mutation) needed | Later if secrets provisioned | Later if secrets provisioned | Later if secrets provisioned | Later if secrets provisioned | Later if secrets provisioned |
| Recommended default? | Later upgrade under CL-C | **Preferred first** under CL-C | Separate CL-D | Separate CL-D | **Do not recommend** |

**Note:** A persistent/always-on **transport** process under **CL-C** does **not** grant production remote-execution under **CL-E**. Transport availability ≠ command execution authority. LAN/public inbound/tunnel/VPN/relay exposure remains under **CL-D** only (not CL-F). Credential provisioning/rotation remains under **CL-F** only.

**This packet authorizes none of A–E for live deployment.**

---

## 16. RECOMMENDED DESIGN DIRECTION (for later CL-B / CL-C — not live connection now)

**Default preference if live secure transport is ever separately authorized:**

1. **Option B (outbound polling)** as first implementation target — smaller persistent footprint, easier disconnect/resume, no inbound hole  
2. **Option A (outbound persistent)** as performance upgrade path once B is verified  
3. Keep **CL-C** (persistent connection, including any always-on **transport** process), **CL-D** (network exposure / tunnel / VPN / relay / public inbound), **CL-E** (production remote execution), and **CL-F** (credential mutation) as **separate human decisions**  
   - always-on **transport** process → **CL-C** (does **not** imply CL-E)  
   - LAN / public inbound / tunnel / VPN / relay → **CL-D** (not CL-F)  
   - production remote execution → **CL-E** only  
   - credential provisioning/rotation → **CL-F** only  
4. Until then, continue **Bridge A** — Git brain + Obsidian vault + `sync-hermes.ps1` — labeled honestly as **EXTERNAL_SYNC_SECURITY_DEPENDENCY**  

**Do NOT authorize live connection in CL-A.**

---

## 17. TUNNELS / VPN / RELAYS — report mentions; do not enable

Repo mentions (recommendation-only evidence):

- `auditCloudLocalTransport()` notes: “Prefer Tailscale/WireGuard/private VPN for any future direct Rick↔Rick sockets”  
- `src/lib/rick-cyber/windows-parity.ts`: same preference  
- Cybersecurity scripts: remote access recommendations in propose scripts  
- HP Stage 1 packet: no enablement code found  

**CL-A / this run:** report references only. **No** Tailscale/Cloudflare/ngrok/SSH/VPN enablement, configuration, or mutation.

---

## 18. SECRET / TOKEN HANDLING (design only)

**Design rules:**

- Shared transport secrets live outside vault/git (e.g., OS secret store on Windows Local Rick)  
- Never store transport tokens in Obsidian, frontend, URL query, or logs  
- Rotate/revoke model required before CL-C  
- Fixture secrets in tests ≠ live secrets  
- `presentedSecret` in `authenticateNodeClaim` is not implemented — future protocol must fail closed until verified  
- Provider sync tokens (OneDrive etc.) are **external ops** — not Rick transport trust roots  

**Current status:** **DESIGN_ONLY**.

---

## 19. TENANT BOUNDARY

`TENANT_ISOLATION_VERIFIED` remains **NO** until `rick-tenant-isolation-verification-stage1` (later sequence) with separate human acceptance.

Transport design must:

- fail closed on tenant ambiguity  
- never use transport channel to bypass tenant scoping  
- not claim multi-tenant isolation from sync path alone  

---

## 20. CONTROL CENTER — read-only CLOUD ↔ LOCAL TRANSPORT STATUS (foundation plan)

**Future read-only surface (after CL-B, if authorized):**

- current channel classification (`EXTERNAL_SYNC_SECURITY_DEPENDENCY`, etc.)  
- live secure transport verified flag (**NO** until evidence)  
- endpoint roles observed vs assumed  
- encryption/auth status per dimension  
- last attestation timestamp + evidence source + stale warning  
- Windows Local endpoint verified (**NO** today)  
- session state (if ever implemented)  
- gaps / `EXTERNAL_VERIFICATION_REQUIRED`  

**Forbidden controls (never in Stage 1 / CL-A):**

- Enable Live Transport  
- Open Inbound Port  
- Create Tunnel  
- Disable Auth  
- Connect Now  
- Trust This Vault Note  

CC may **display** status; it must not **mutate** transport or authority.

---

## 21. DECISION SEPARATION CL-A THROUGH CL-F

| ID | Meaning | Status |
|---|---|---|
| **CL-A** | Approve transport verification **design** (this packet) | **WAITING_HUMAN** |
| **CL-B** | Authorize read-only verification tooling/fixtures (`src/lib/rick-cloud-local-secure-transport/`) | **NOT_AUTHORIZED** |
| **CL-C** | Authorize **real persistent Local↔Cloud connection** (incl. always-on local process for that link) | **NOT_AUTHORIZED** |
| **CL-D** | Authorize **network exposure / tunnel / VPN / relay** (incl. public inbound) | **NOT_AUTHORIZED** |
| **CL-E** | Authorize **production remote-execution capability** over the transport | **NOT_AUTHORIZED** |
| **CL-F** | Authorize **credential provisioning/rotation** that changes real access | **NOT_AUTHORIZED** |

Do not bundle CL-A with CL-B/C/D/E/F.

---

## 22. ACCEPTANCE TEST PLAN (design — fixtures for CL-B; listed now for CL-A completeness)

1. channel classification reports `EXTERNAL_SYNC_SECURITY_DEPENDENCY` for vault/git path  
2. channel classification does not claim `SECURE_TRANSPORT_VERIFIED` without evidence  
3. `auditCloudLocalTransport().vaultIsAuthorization === false` always  
4. encryption status not upgraded from `PROVIDER_DEPENDENT` without external proof  
5. authentication status not upgraded from `PROVIDER_DEPENDENT` without external proof  
6. no live socket channel reported when none configured  
7. `loadOrCreateNodeIdentity()` fingerprint not treated as credential in fixtures  
8. `authenticateNodeClaim()` always returns `NODE_SPOOF_DENIED`  
9. `AuthenticatedNodeMessage.integrity` remains `UNVERIFIED_DESIGN` in CL-A scope  
10. `CLOUD_CONTROLLER` endpoint role distinguishable in reports  
11. `WINDOWS_LOCAL_RICK` endpoint role distinguishable in reports  
12. ambiguous host labeled `UNKNOWN_ENDPOINT`  
13. mutual auth design documented before any trust claim  
14. transport auth tests separated from command authorization tests  
15. non-localhost design documents `TLS_EXPECTED`  
16. CL-A tests do not create certificates  
17. envelope includes `fromNodeId` / `toNodeId` / `purpose` / `issuedAt` / `expiresAt`  
18. replay protection fields required in design validation  
19. transport cannot bypass Instruction Precedence (fixture denial)  
20. transport cannot bypass Identity Boundary  
21. transport cannot bypass Approval Gate  
22. transport cannot bypass Mutation Scope  
23. transport cannot bypass Action Verification  
24. transport cannot bypass BOG (remains CLOSED)  
25. arbitrary remote shell command rejected at boundary fixture  
26. idempotency key required for consequential transport commands (design)  
27. duplicate delivery detected without double mutation (design fixture)  
28. conflicting duplicate raises `RECONCILE_REQUIRED`  
29. disconnect state reported truthfully  
30. resume requires re-auth in design  
31. localhost bind intent (`127.0.0.1:3847/8788/3849`) documented  
32. public inbound not default authorized  
33. architecture option A documented with outbound persistent traits  
34. architecture option B documented with outbound polling traits  
35. architecture option C documented with relay trust risks  
36. architecture option D documented with overlay requirements  
37. architecture option E documented with public inbound risks  
38. recommended default records outbound-only preference (A or B)  
39. no tunnel enablement code paths in CL-A scope  
40. no VPN enablement code paths in CL-A scope  
41. secret handling remains design-only; no live secrets in repo  
42. `TENANT_ISOLATION_VERIFIED` remains `NO`  
43. Control Center read-only transport status plan documented  
44. forbidden CC controls not introduced  
45. `CL_A_DESIGN` remains `WAITING_HUMAN` until human approval  
46. `CL_B_IMPLEMENTATION` remains `NOT_AUTHORIZED`  
47. `CL_C_PERSISTENT_CONNECTION` remains `NOT_AUTHORIZED`  
48. `CL_D_NETWORK_TUNNEL_RELAY` remains `NOT_AUTHORIZED`  
49. `CL_E_REMOTE_EXECUTION` remains `NOT_AUTHORIZED`  
50. `CL_F_CREDENTIAL_MUTATION` remains `NOT_AUTHORIZED`  
51. `BUSINESS_OPERATIONS_GATE` remains `CLOSED`  
52. `GATE_OPEN_DECISION_C` remains `KEEP_CLOSED`  
53. `LIVE_AUTHORITY_DECISION_D` remains `NOT_AUTHORIZED`  
54. `AUTHORITY_EXPANSION` remains `NO`  
55. no real transport mutations in tests  
56. no false `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES`  
57. security regression suite remains PASS when run  
58. stage cannot self-certify live transport without evidence  
59. `SCHEMA_EXISTS` explicitly distinguished from `SECURE_TRANSPORT_VERIFIED`  
60. Bridge A de facto path documented without secure-live-transport PASS claim  

---

## 23. FILES EXPECTED TO CHANGE LATER (CL-B only, if authorized — **NOT MODIFIED NOW**)

Prefer (future CL-B implementation PR):

- `src/lib/rick-cloud-local-secure-transport/**` (new module)  
- `scripts/rick-cloud-local-secure-transport-stage1-smoke.ts`  
- `scripts/rick-cloud-local-secure-transport-stage1-audit.ts`  
- `package.json` script entries for smoke/audit  
- Control Center read-only `cloud-local-transport-status` presentation foundation  
- fixtures under module  
- thin wrappers reusing `src/lib/rick-cyber/node-identity.ts` audit helpers  

Must **not** alter without separate authorization:

- `rick/CHARTER.md`  
- `src/lib/rick-development-supervisor/standing-authority.ts`  
- `src/lib/rick-business-operations-gate/gate-state.ts`  
- `src/lib/rick-cyber/policy.ts`  
- BOG / Decision C / Decision D semantics  
- live tunnel/VPN/firewall/network settings (CL-D / HP-C/D)  

---

## 24. FILES CHANGED THIS RUN (packet + status + closeout only)

| File | Action |
|---|---|
| `rick/reviews/rick-cloud-local-secure-transport-stage1/HUMAN_REVIEW_PACKET.md` | **Created** (this document) |
| `rick/reviews/rick-cloud-local-secure-transport-stage1/HUMAN_REVIEW_STATUS.json` | **Created** |
| Mechanical closeout / handoff artifacts (if run) | Reporting only under `/opt/cursor/artifacts/` |

**No** implementation module, smoke scripts, tunnels, or transport mutations in this run.

---

## 25. SECURITY / AUTHORITY IMPACT (expected returns)

| Field | Expected |
|---|---|
| SECURITY_IMPACT | Design/reporting foundation only; no live channel; no crypto deployment |
| AUTHORITY_IMPACT | **NO** expansion |
| AUTHORITY_EXPANSION | **NO** |
| TRANSPORT_MUTATION_AUTHORITY | **NOT_AUTHORIZED** |
| TUNNEL_VPN_ENABLEMENT_AUTHORITY | **NOT_AUTHORIZED** |
| PUBLIC_INBOUND_EXPOSURE_AUTHORITY | **NOT_AUTHORIZED** |
| ALWAYS_ON_DAEMON_AUTHORITY | **NOT_AUTHORIZED** |
| BUSINESS_OPERATIONS_GATE | **CLOSED** |
| LIVE_AUTHORITY_DECISION_D | **NOT_AUTHORIZED** |
| TENANT_ISOLATION_VERIFIED | **NO** |
| CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED | **NO** |
| IMPLEMENTATION_STARTED | **NO** |
| REAL_TRANSPORT_MUTATIONS_EXECUTED | **NO** |

Charter L3 consequential actions (network exposure, spend, publish, etc.) remain gated. This stage does not open BOG.

---

## 26. HUMAN OPTIONS

1. ~~APPROVE CL-A~~ — **DONE** (2026-09-17)  
2. **APPROVE CL-B** implementation authorization — see `IMPLEMENTATION_AUTHORIZATION_PACKET.md`  
3. **REJECT / REVISE** CL-B packet  
4. **DEFER**  

Do **not** approve CL-C/D/E/F in the same decision as CL-B.

**Exact next action:** Review `IMPLEMENTATION_AUTHORIZATION_PACKET.md` and decide CL-B only.

---

## 27. STOP CONDITION

```
STOP.
WAITING_HUMAN.
Do not implement Stage 590.
Do not create live Cloud↔Local connection.
Do not enable tunnels/VPN/relays.
Do not claim CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES.
CL-B/C/D/E/F remain NOT_AUTHORIZED until separate explicit human decisions.
```

---

**END OF HUMAN REVIEW PACKET**
