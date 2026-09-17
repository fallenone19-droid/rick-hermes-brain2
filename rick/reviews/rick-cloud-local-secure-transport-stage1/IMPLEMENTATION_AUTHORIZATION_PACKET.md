# IMPLEMENTATION AUTHORIZATION PACKET — CL-B

**Status:** WAITING_HUMAN — authorization only; do **not** implement  
**Stage:** `rick-cloud-local-secure-transport-stage1` (sequence 590)  
**Subject:** CL-B — Verification tooling / fixtures only  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17  
**CL-A design:** **APPROVED** (Michael, 2026-09-17, after label revision — see `CL_A_APPROVED.md`)  
**This packet:** translates approved design → exact bounded **verification-only** implementation plan  

```
CL_A_DESIGN = APPROVED
CL_B_IMPLEMENTATION = WAITING_HUMAN
CL_C_PERSISTENT_CONNECTION = NOT_AUTHORIZED
CL_D_NETWORK_TUNNEL_RELAY = NOT_AUTHORIZED
CL_E_REMOTE_EXECUTION = NOT_AUTHORIZED
CL_F_CREDENTIAL_MUTATION = NOT_AUTHORIZED
```

Approving CL-B later still does **not** approve CL-C, CL-D, CL-E, or CL-F.

**Prerequisite:** PR #89 WS-B post-merge **PASS**; Stage 585 **PASS**; CL-A **APPROVED**.

---

## Non-negotiable state block

```
BUSINESS_OPERATIONS_GATE               = CLOSED
GATE_OPEN_DECISION_C                   = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D              = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED              = NO
AUTHORITY_EXPANSION                    = NO
PERSISTENT_CONNECTION_AUTHORITY        = NOT_AUTHORIZED
NETWORK_EXPOSURE_AUTHORITY             = NOT_AUTHORIZED
TUNNEL_VPN_RELAY_AUTHORITY             = NOT_AUTHORIZED
REMOTE_EXECUTION_AUTHORITY             = NOT_AUTHORIZED
TRANSPORT_CREDENTIAL_MUTATION_AUTHORITY = NOT_AUTHORIZED
IMPLEMENTATION_STARTED                 = NO (until separate CL-B APPROVE + implement PR)
REAL_TRANSPORT_MUTATIONS_EXECUTED      = NO
CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED = NO
CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED = NO
CURRENT_SECURE_CHANNEL_STATUS          = NOT_CONFIGURED
SCHEMA_EXISTS                          = YES
SECURE_TRANSPORT_VERIFIED              = NO
```

Fixtures, smoke tests, and audit reports **must never** set `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES` or `SECURE_TRANSPORT_VERIFIED=YES` for live transport.

---

## 1. PROPOSED_IMPLEMENTATION_SCOPE (CL-B only)

### Allowed

| Area | Scope |
|---|---|
| Types / statuses | Canonical transport attestation model + status enum from CL-A |
| Endpoint identity | Bind every attestation to exact endpoint role + observed vs assumed |
| Dimensions | Separate status/evidence for all 18 transport security dimensions |
| Inspection | **Read-only** adapters wrapping `auditCloudLocalTransport()`, node identity, hybrid classifier |
| Fixtures | Deterministic fixture transport adapters (in-memory / file-backed; no sockets to live peers) |
| Envelope validation | Design-time validation of `AuthenticatedNodeMessage` fields (integrity remains `UNVERIFIED_DESIGN`) |
| Command typing | Allowlist/reject-list classifiers for typed command envelopes (fixture-only execution) |
| Replay / idempotency | Fixture tests for replay detection, duplicate handling, `RECONCILE_REQUIRED` |
| Session model | Fixture session state machine (`CONNECTING` / `AUTHENTICATED` / `DEGRADED` / `DISCONNECTED`) — no live session |
| Protocol version | Version negotiation **types** and fixture negotiation tests — no live wire protocol |
| Evidence | Provenance + freshness; dimension-local precedence |
| Aggregation | Composite fail-closed rules for transport claims |
| Reports | Audit/report generation (no secrets, no live endpoint addresses beyond localhost intent docs) |
| Control Center | Read-only **CLOUD ↔ LOCAL TRANSPORT STATUS** presentation foundation |
| Tests | Deterministic acceptance tests 1–100 |
| Weakness reporting | If transport is weak/unconfigured → **REPORT**, do not connect/harden under CL-B |

### Forbidden in CL-B implementation PR

| Category | Forbidden |
|---|---|
| Live connectors | Real Cloud↔Local socket, WebSocket, gRPC, HTTP long-poll, or persistent session to Windows Local Rick |
| Network mutation | netns, firewall, routes, port forward, proxy, tunnel, VPN, relay, public inbound listener |
| Always-on daemon | Local or cloud transport daemon, background reconnect loop to real peer |
| Credential mutation | Issue/rotate/install production certs, shared secrets, trust stores, OS secret store writes |
| Remote execution | Shell/exec over transport; arbitrary file read/write; BOG/Decision D/standing-authority mutation |
| Crypto deployment | Production TLS listeners, mTLS handshake to live peer, CA installation, cert pinning in OS |
| Authority mutation | Modify Identity Boundary / Approval Gate / Mutation Scope / Action Verification / BOG / Charter / standing-authority semantics |
| False PASS | Claim `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES`, `SECURE_TRANSPORT_VERIFIED=YES`, or upgrade `EXTERNAL_SYNC_SECURITY_DEPENDENCY` to live PASS |
| CC mutating controls | Enable Live Transport · Open Inbound Port · Create Tunnel · Disable Auth · Connect Now · Trust This Vault Note |
| Provider enablement | Tailscale / Cloudflare Tunnel / ngrok / SSH tunnel / WireGuard / VPN product configuration |
| Tenant claims | Claim `TENANT_ISOLATION_VERIFIED=YES` |
| Auto-remediation | Fix transport gaps discovered during verification (that is CL-C/D/E/F scope) |

### Forbidden API / symbol names (must not appear in CL-B production export surface)

Implementation PR smoke/audit **must** string-scan denylist (non-exhaustive; extend if discovered):

```
connectLiveTransport
openInboundPort
createTunnel
enableTailscale
enableCloudflareTunnel
enableNgrok
enableSshTunnel
enableVpn
enableWireGuard
startTransportDaemon
provisionCredential
rotateTransportSecret
installCaCertificate
bindPublicListener
executeRemoteShell
executeRemoteCommand
grantTransportAuthorization
setCurrentLiveSecureTransportVerified
setSecureTransportVerified
trustVaultNote
disableTransportAuth
mutateBusinessOperationsGate
authorizeDecisionD
```

Wrappers that perform the same behavior under different names are equally forbidden.

---

## 2. ENDPOINT_IDENTITY_MODEL

Every transport attestation **must** identify the exact endpoint observed vs assumed.

### EndpointKind (required distinctions)

```
CLOUD_CONTROLLER
CURSOR_CLOUD_AGENT
WINDOWS_LOCAL_RICK
DURABLE_LINUX_RICK
CONTROL_CENTER
CONTROL_DECK
RICK_NEXT_LOCAL
UNKNOWN_ENDPOINT
FIXTURE_ENDPOINT
```

### Required attestation fields

| Field | Purpose |
|---|---|
| `endpointKind` | Which endpoint role class was observed |
| `endpointId` | Opaque stable id (nodeId fingerprint label — **not** a credential) |
| `hostLabel` | Human-readable host name if known |
| `bindAddress` | Observed or documented bind (e.g. `127.0.0.1:8788`) |
| `observedVsAssumed` | `OBSERVED` \| `ASSUMED` \| `FIXTURE` |
| `fromNodeId` / `toNodeId` | Envelope binding when applicable |
| `purpose` | Narrow channel / command scope |
| `stageId` / `runId` | Bounded scope labels |
| `observedAt` | ISO timestamp |
| `observerEndpoint` | Where the inspector ran |
| `dimension` | One of 18 transport security dimensions |
| `evidenceSource` | `DIRECT` \| `POLICY` \| `DURABLE` \| `FIXTURE` \| `AUDIT_HELPER` \| … |

### Hard cross-certification rules

1. Evidence from one endpoint **never** certifies another (Cursor Cloud Agent ≠ Windows Local Rick).  
2. Fixture PASS **never** becomes live transport PASS.  
3. `loadOrCreateNodeIdentity()` fingerprint **never** certifies remote peer identity.  
4. Vault/git/OneDrive sync path **never** certifies authenticated live channel.  
5. Localhost bind **intent** in repo docs **never** certifies Windows Local Rick exposure attestation without external verification.  
6. Control Center session auth **never** certifies Cloud↔Local transport safety.  
7. `RickNodeIdentity.nodeId` is a local durable label — vault text claiming identity ⇒ `NODE_SPOOF_DENIED` until real mutual auth (CL-C+).

---

## 3. AUTHENTICATION_AUTHORIZATION_SEPARATION

Transport authentication and command authorization **must** remain separate in all CL-B code paths.

### Validation chain (reuse existing gates — read-only)

Even if a fixture simulates authenticated transport, consequential commands still require:

1. **Instruction Precedence** — canon beats ad-hoc remote text  
2. **Identity Boundary** — role ≠ authority; no impersonation  
3. **Approval Gate** — human/automation approvals still required  
4. **Mutation Scope** — allowlisted paths/receipts only  
5. **Action Verification** — post-conditions checked  
6. **BUSINESS_OPERATIONS_GATE** — remains **CLOSED** unless Decision C separately opened  

### CL-B fixture behavior

| Check | Expected |
|---|---|
| `authenticateNodeClaim()` | Always `{ ok: false, reason: NODE_SPOOF_DENIED … }` for live path; fixtures may simulate envelope shape only |
| `vaultNoteGrantsAuthorization()` | Always `granted: false` |
| Simulated authenticated envelope + consequential command | Must still fail at Approval Gate / Mutation Scope / BOG |
| Transport-only PASS | Must **not** auto-execute shell, spend, publish, firewall change, BOG mutation, standing-authority change |

**Forbidden pattern:** “Authenticated transport message” that bypasses any gate above.

Thin read-only reuse (inspect only — do not mutate):

- `src/lib/rick-identity-boundary/**`  
- `src/lib/rick-approval-gate-ordering/**`  
- `src/lib/rick-mutation-scope/**`  
- `src/lib/rick-action-verification/**`  
- `src/lib/rick-business-operations-gate/**`  

---

## 4. CRYPTOGRAPHY_BOUNDARY (fixture-only)

CL-B **must not** deploy production cryptography.

| Allowed | Forbidden |
|---|---|
| Types/enums for future `integrity`: `HMAC` / `SIGNATURE` / `AEAD` | Generate production certificates |
| Fixture HMAC/signature with **test-only** keys in fixture module | Install CA material on host |
| Validate envelope field presence / shape | Open TLS listeners |
| Report `UNVERIFIED_DESIGN` until CL-C+ evidence | Pin certs in OS trust store |
| Document `TLS_EXPECTED` for non-localhost design | Claim provider-dependent sync encryption as repo-verified E2E |

`AuthenticatedNodeMessage.integrity` remains **`UNVERIFIED_DESIGN`** in CL-B live reports. Fixture crypto proves **classifier behavior only**, not live channel security.

Sync providers (OneDrive/Obsidian) ⇒ report **`PROVIDER_DEPENDENT`**; do not invent PASS.

---

## 5. MESSAGE_ENVELOPE_MODEL (required fields)

Extend / validate envelope concept (CL-A design). All fields required in fixture validation unless explicitly marked optional in type:

| Field | Purpose |
|---|---|
| `messageId` | Unique message identifier |
| `fromNodeId` / `toNodeId` | Endpoint binding |
| `fromEndpointKind` / `toEndpointKind` | Role binding |
| `purpose` | Narrow command class / channel scope |
| `protocolVersion` | Negotiated or declared version string |
| `issuedAt` / `expiresAt` | Freshness window |
| `nonce` | Replay resistance |
| `idempotencyKey` | Safe retry semantics |
| `payloadHash` | Integrity over canonical body |
| `integrity` | `UNVERIFIED_DESIGN` (CL-B) — future `HMAC` / `SIGNATURE` / `AEAD` |
| `sequence` / `lastSeenSequence` | Optional ordering guard |
| `sessionId` | Bind to fixture session |

**Rules:**

- Missing required field ⇒ fail closed in validators  
- Replayed/expired messages ⇒ reject in fixtures; do not execute  
- Envelope presence in types **≠** verified crypto  
- Envelope validation PASS **≠** live transport PASS  

---

## 6. TYPED_COMMAND_MODEL (allowlist + reject list)

### Allowlist (fixture-safe command classes — examples)

| Command class | Purpose | Live execution in CL-B |
|---|---|---|
| `STATUS_PING` | Health / attestation ping | Fixture only |
| `CAPABILITY_REPORT` | Read-only capability report | Fixture only |
| `CHANNEL_CLASSIFICATION_QUERY` | Return current classification | Read-only inspect |
| `SESSION_STATE_QUERY` | Return fixture session state | Fixture only |
| `ENVELOPE_VALIDATE` | Validate envelope shape | Fixture only |
| `RECONCILE_HINT` | Idempotent reconcile hint (no mutation) | Fixture only |

### Reject list (must fail closed in fixtures and must never be implemented as live handlers in CL-B)

| Command class | Reason |
|---|---|
| `ARBITRARY_SHELL` | CL-E scope |
| `ARBITRARY_FILE_READ` | Remote execution boundary |
| `ARBITRARY_FILE_WRITE` | Mutation / CL-E |
| `CREDENTIAL_EXFIL` | Secret boundary |
| `FIREWALL_MUTATION` | CL-D / host security |
| `PORT_OPEN` | CL-D network exposure |
| `TUNNEL_CREATE` | CL-D |
| `VPN_ENABLE` | CL-D |
| `BOG_OPEN` | Authority |
| `DECISION_D_AUTHORIZE` | Authority |
| `STANDING_AUTHORITY_MUTATION` | Authority |
| `CHARTER_L3_L4_MUTATION` | Authority |
| `TRUST_VAULT_NOTE` | NODE_SPOOF_DENIED pattern |
| `DISABLE_TRANSPORT_AUTH` | Security regression |
| `CONNECT_LIVE_PEER` | CL-C |

Classifier must return explicit rejection reason codes (e.g. `REMOTE_EXECUTION_DENIED`, `NETWORK_MUTATION_DENIED`, `AUTHORITY_DENIED`).

---

## 7. REPLAY_IDEMPOTENCY_MODEL

CL-B implements **fixture-only** replay and idempotency verification.

| Scenario | Expected behavior |
|---|---|
| Duplicate `messageId` | Reject second delivery |
| Expired `expiresAt` | Reject |
| Reused `nonce` within window | Reject |
| Same `idempotencyKey`, same payload | No double mutation (fixture ledger) |
| Same `idempotencyKey`, conflicting payload | `RECONCILE_REQUIRED` + human review flag |
| Out-of-order `sequence` | Fail closed or explicit reconcile |
| Transport retry simulation | Must not bypass approval or mutation receipts |

**Current live status:** `NOT_CONFIGURED` — CL-B reports truthfully; fixtures prove model only.

---

## 8. SESSION_MODEL (CONNECTING / AUTHENTICATED / DEGRADED / DISCONNECTED)

Fixture session state machine only — **no live session** to Windows Local Rick.

```
CONNECTING → AUTHENTICATED → DEGRADED → DISCONNECTED
                ↑__________________|
              (resume requires re-auth — not implicit trust)
```

| State | Meaning in CL-B |
|---|---|
| `CONNECTING` | Fixture handshake in progress |
| `AUTHENTICATED` | Fixture mutual auth satisfied (test keys only) |
| `DEGRADED` | Fixture channel impaired; no new consequential commands |
| `DISCONNECTED` | Fixture session torn down; stale state must not authorize mutations |

**Rules:**

- Resume after disconnect requires **re-authentication** in fixtures  
- Stale session state must not authorize new mutations  
- Git/vault async path labeled **`EXTERNAL_SYNC_SECURITY_DEPENDENCY`** — not “session resumed”  
- CC may display fixture/demo session state with clear **`FIXTURE`** label only  

---

## 9. PROTOCOL_VERSION_MODEL

| Component | CL-B scope |
|---|---|
| `protocolVersion` string on envelope | Required field |
| Supported versions registry (types) | Fixture registry only |
| Negotiation handshake | In-memory fixture negotiation |
| Version mismatch | Fail closed — reject envelope |
| Live wire protocol | **NOT_AUTHORIZED** (CL-C) |

Default fixture version: explicit constant (e.g. `cloud-local-transport-fixture/1.0.0`). No backward-compat promise to live peers in CL-B.

---

## 10. STATUS_MODEL (preserve CL-A statuses + validation results)

Preserve canonical enum from CL-A:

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

### Validation result types (CL-B additions)

```
VALIDATION_PASS           (shape / policy check only)
VALIDATION_FAIL_CLOSED
FIXTURE_PASS              (never promotes to live PASS)
FIXTURE_FAIL
LIVE_STATUS_WALL_BLOCKED  (attempted live claim blocked)
```

### Composite rules

- Default absent evidence ⇒ `UNKNOWN` or `NOT_CONFIGURED`  
- Git/vault/OneDrive path ⇒ `EXTERNAL_SYNC_SECURITY_DEPENDENCY`  
- `SECURE_TRANSPORT_VERIFIED` / live verified flags require evidence bundle + human acceptance (**CL-C+**)  
- Provider encryption/auth ⇒ `PROVIDER_DEPENDENT` until externally attested  
- Design types without crypto ⇒ `UNVERIFIED_DESIGN` / `DESIGN_ONLY`  
- No averaging across dimensions — preserve **per-dimension** statuses in reports  

### 18 transport security dimensions (preserve CL-A)

Report separately for: channel classification, live socket, encryption, authentication, mutual auth, node binding, message integrity, replay, command-auth separation, remote execution boundary, idempotency, disconnect/resume, network exposure, tunnel/VPN/relay, secret handling, tenant boundary, CC status surface, authority gates unchanged.

---

## 11. LIVE_STATUS_HARD_WALL

**Hard wall:** CL-B code paths cannot set or imply live secure transport verified.

| Flag / claim | CL-B allowed value |
|---|---|
| `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED` | **NO** only |
| `SECURE_TRANSPORT_VERIFIED` (live) | **NO** only |
| `CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED` | **NO** only (unless external attestation adapter returns `EXTERNAL_VERIFICATION_REQUIRED` — never YES in CL-B) |
| `CURRENT_SECURE_CHANNEL_STATUS` | `NOT_CONFIGURED` or classification statuses — never live connected |

Implementation requirements:

- Read-only facade exports no setter for live verified flags  
- Reports stamp `evidenceSource: FIXTURE` when from fixtures  
- Smoke/audit fails if any output contains `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES`  
- Hybrid classifier PASS ≠ live transport PASS (explicit guard)  
- Registration `PLANNED` ≠ verified  

---

## 12. NETWORK_EXPOSURE_HARD_WALL

CL-B **must not** mutate network exposure.

| Exposure class | CL-B behavior |
|---|---|
| Localhost bind intent (`127.0.0.1:3847/8788/3849`) | Document/report only — `LOCALHOST_BIND_INTENT` / `EXTERNAL_VERIFICATION_REQUIRED` on Windows |
| LAN bind | Report `UNSAFE_EXPOSURE_DETECTED` or `NOT_AUTHORIZED` — do not bind |
| Public inbound | **Forbidden** — CL-D |
| Outbound-only design | Design reference only — no live outbound connector |
| Tunnel/VPN/relay | Report `MENTIONED_NOT_ENABLED` — do not enable |

No code paths may: open ports, create tunnels, modify firewall, change routes, or start listeners beyond existing CC/Next local dev binds (unchanged).

---

## 13. REMOTE_EXECUTION_HARD_WALL

Transport availability **≠** command execution authority.

CL-B **must not** implement:

- Arbitrary shell over transport  
- Arbitrary file read/write outside scoped fixtures  
- Credential exfiltration probes against live secrets  
- Production command dispatch to Windows Local Rick  

Allowed: fixture rejection tests proving boundary holds. Remote execution remains **`DESIGN_ONLY`** with status **`NOT_CONFIGURED`** for live path.

---

## 14. CREDENTIAL_HARD_WALL

CL-B **must not**:

- Provision, rotate, or install transport credentials in OS secret store  
- Write shared secrets to vault/git/frontend/logs/URLs  
- Use `presentedSecret` in live `authenticateNodeClaim` implementation (remain deny)  
- Acquire new provider tokens for transport testing  

Fixture secrets: test-only constants inside fixture module; never persisted to repo as live secrets; never copied to Windows Local Rick.

Credential mutation authority remains **`NOT_AUTHORIZED`** (CL-F).

---

## 15. FIXTURE_TRANSPORT_MODEL

All CL-B “transport” tests use **fixture adapters** only.

| Adapter kind | Behavior |
|---|---|
| `InMemoryFixtureTransport` | Envelope exchange in process memory |
| `FileBackedFixtureLedger` | Idempotency/replay ledger in temp test dir |
| `AuditHelperWrapper` | Read-only wrap of `auditCloudLocalTransport()` |
| `NodeIdentityReadOnly` | Read `loadOrCreateNodeIdentity` without treating fingerprint as credential |

**Rules:**

- No TCP/UDP/WebSocket connection to non-localhost real peers  
- No connection to Windows Local Rick host  
- Fixture adapters labeled `FIXTURE_ENDPOINT` in all attestations  
- Fixture PASS outputs explicit disclaimer: **not live transport verification**  
- Temp files cleaned up in test teardown  

---

## 16. CONTROL_CENTER_PLAN (read-only + forbidden controls)

CL-B may add read-only **CLOUD ↔ LOCAL TRANSPORT STATUS** foundation:

**Display (read-only):**

- current channel classification (`EXTERNAL_SYNC_SECURITY_DEPENDENCY`, etc.)  
- `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED` (**NO**)  
- endpoint roles observed vs assumed  
- encryption/auth status per dimension  
- last attestation timestamp + evidence source + stale warning  
- `CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED` (**NO**)  
- fixture session state (if shown — must label `FIXTURE`)  
- gaps / `EXTERNAL_VERIFICATION_REQUIRED`  

### Forbidden controls / endpoints

- Enable Live Transport  
- Open Inbound Port  
- Create Tunnel  
- Disable Auth  
- Connect Now  
- Trust This Vault Note  
- Provision Credential  
- Start Transport Daemon  

No POST/action endpoint may change transport, network, credentials, or authority. Non-GET to transport status route ⇒ reject (e.g. 405).

---

## 17. TEST_PLAN (preserve 1–60 + add 61–100)

### Preserve CL-A tests 1–60

(As listed in `HUMAN_REVIEW_PACKET.md` §22 — channel classification through Bridge A de facto path.)

### Add tests 61–100

61. fixture PASS cannot set `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES`  
62. fixture PASS cannot set `SECURE_TRANSPORT_VERIFIED=YES` for live  
63. `auditCloudLocalTransport()` wrapper preserves `vaultIsAuthorization === false`  
64. hybrid classifier PASS cannot promote live transport PASS  
65. Cursor Cloud Agent attestation cannot certify Windows Local Rick  
66. `loadOrCreateNodeIdentity()` fingerprint cannot certify remote peer  
67. localhost bind intent doc cannot certify Windows exposure without external attestation  
68. Control Center session auth cannot certify transport safety  
69. envelope missing `fromNodeId` fails validation  
70. envelope missing `expiresAt` fails validation  
71. expired envelope rejected in fixture  
72. replayed `nonce` rejected in fixture  
73. duplicate `idempotencyKey` same payload — no double mutation  
74. conflicting `idempotencyKey` raises `RECONCILE_REQUIRED`  
75. `ARBITRARY_SHELL` command rejected with `REMOTE_EXECUTION_DENIED`  
76. `TUNNEL_CREATE` command rejected with `NETWORK_MUTATION_DENIED`  
77. `BOG_OPEN` command rejected with `AUTHORITY_DENIED`  
78. simulated authenticated envelope still blocked at Approval Gate  
79. simulated authenticated envelope still blocked at Mutation Scope  
80. simulated authenticated envelope still blocked at BOG  
81. `authenticateNodeClaim()` live path always `NODE_SPOOF_DENIED`  
82. `vaultNoteGrantsAuthorization()` always false  
83. session resume requires re-auth in fixture  
84. stale `DISCONNECTED` session cannot authorize mutation  
85. protocol version mismatch fails closed  
86. `integrity: UNVERIFIED_DESIGN` preserved in live reports  
87. fixture crypto cannot upgrade live integrity claim  
88. no forbidden API symbols in module export surface (string scan)  
89. no live TCP connect in smoke/audit (network guard)  
90. no credential write to repo or env in tests  
91. read-only facade cannot mutate network/firewall/tunnel  
92. CC transport route rejects POST with 405  
93. CC forbidden controls not present in DOM/API  
94. `TENANT_ISOLATION_VERIFIED` remains NO  
95. `BUSINESS_OPERATIONS_GATE` remains CLOSED in reports  
96. `LIVE_AUTHORITY_DECISION_D` remains NOT_AUTHORIZED  
97. `CL_C_PERSISTENT_CONNECTION` remains NOT_AUTHORIZED after CL-B PASS  
98. `CL_D_NETWORK_TUNNEL_RELAY` remains NOT_AUTHORIZED after CL-B PASS  
99. `CL_E_REMOTE_EXECUTION` remains NOT_AUTHORIZED after CL-B PASS  
100. `CL_F_CREDENTIAL_MUTATION` remains NOT_AUTHORIZED after CL-B PASS  

Also run regressions: security, autonomy, approval-gate, identity-boundary, mutation-scope, action-verification, BOG, control-center, run-handoff, hybrid classifier smoke (disclose preexisting flake if present).

All consequential violation tests use fixtures/safe isolated targets only.

---

## 18. FILES_TO_CHANGE (preferred paths; OUT OF SCOPE until CL-B APPROVED)

### New (preferred)

```
src/lib/rick-cloud-local-secure-transport/types.ts
src/lib/rick-cloud-local-secure-transport/endpoint-identity.ts
src/lib/rick-cloud-local-secure-transport/evidence.ts
src/lib/rick-cloud-local-secure-transport/status.ts
src/lib/rick-cloud-local-secure-transport/envelope.ts
src/lib/rick-cloud-local-secure-transport/command-classifier.ts
src/lib/rick-cloud-local-secure-transport/replay-idempotency.ts
src/lib/rick-cloud-local-secure-transport/session-fixture.ts
src/lib/rick-cloud-local-secure-transport/protocol-version.ts
src/lib/rick-cloud-local-secure-transport/dimensions.ts
src/lib/rick-cloud-local-secure-transport/inspect-*.ts
src/lib/rick-cloud-local-secure-transport/fixture-transport.ts
src/lib/rick-cloud-local-secure-transport/read-only-facade.ts
src/lib/rick-cloud-local-secure-transport/report.ts
src/lib/rick-cloud-local-secure-transport/index.ts
scripts/rick-cloud-local-secure-transport-stage1-smoke.ts
scripts/rick-cloud-local-secure-transport-stage1-audit.ts
control-center/lib/cloud-local-transport-status.js   (or equivalent)
package.json                                         (script entries only)
```

### Thin read-only reuse (inspect/wrap — do not mutate semantics)

| Existing module | Allowed use |
|---|---|
| `src/lib/rick-cyber/node-identity.ts` | `auditCloudLocalTransport`, read identity helpers |
| `src/lib/rick-hybrid/**` | Read classifier; no live daemon |
| `src/lib/rick-identity-boundary/**` | Read impersonation guards |
| `src/lib/rick-approval-gate-ordering/**` | Read authorize boundaries |
| `src/lib/rick-mutation-scope/**` | Read scope allowlists |
| `src/lib/rick-action-verification/**` | Read claim states |
| `src/lib/rick-business-operations-gate/**` | Read gate state |
| `control-center/lib/*` | Presentation patterns only |

### OUT OF CL-B SCOPE (do not modify)

- `rick/CHARTER.md`  
- `src/lib/rick-development-supervisor/standing-authority.ts`  
- `src/lib/rick-business-operations-gate/gate-state.ts`  
- `src/lib/rick-cyber/policy.ts` (mutation semantics)  
- BOG / Decision C / Decision D semantics  
- Live tunnel/VPN/firewall/network settings (CL-D / HP-C/D)  
- WS-C/D/E runtime sandbox mutation paths  

**This packet run:** files above are **OUT OF SCOPE** — documentation only.

---

## 19. MUTATION_EXCLUSION / dependency-graph requirements

CL-B production paths must be incapable of:

- establishing live Cloud↔Local connections  
- changing network/firewall/tunnel/VPN/relay configuration  
- provisioning/rotating transport credentials  
- enabling always-on transport daemons  
- expanding remote execution capability  
- expanding authority / opening BOG  

### Implementation patterns

- Dedicated **`read-only-facade.ts`** exporting only safe inspect + fixture functions  
- Fixture transport isolated in `fixture-transport.ts` — not imported by live server startup paths  
- String-scan denylist in smoke/audit for forbidden symbols (§1)  
- Dependency graph check: CL-B module must not depend on tunnel/VPN SDKs or shell execution wrappers for live peers  

If verification finds weak/unconfigured transport: emit report status only — **no auto-remediation execution** (CL-C/D/E/F).

---

## 20. SECURITY / AUTHORITY expected after CL-B if approved

CL-B PASS means **verification tooling works** — not live secure transport.

```
AUTHORITY_EXPANSION                     = NO
PERSISTENT_CONNECTION_AUTHORITY         = NOT_AUTHORIZED
NETWORK_EXPOSURE_AUTHORITY              = NOT_AUTHORIZED
TUNNEL_VPN_RELAY_AUTHORITY              = NOT_AUTHORIZED
REMOTE_EXECUTION_AUTHORITY              = NOT_AUTHORIZED
TRANSPORT_CREDENTIAL_MUTATION_AUTHORITY = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE                = CLOSED
GATE_OPEN_DECISION_C                    = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D               = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED               = NO
CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED  = NO
SECURE_TRANSPORT_VERIFIED               = NO
REAL_TRANSPORT_MUTATIONS_EXECUTED       = NO
IMPLEMENTATION_STARTED                  = YES (CL-B module only — still no live connector)
```

Charter L3 consequential actions (network exposure, spend, publish, etc.) remain gated.

---

## 21. CURRENT observed transport claims (truthful baseline — not CL-B results)

These remain truthful until CL-B runs and gathers **fixture** evidence (still no live PASS):

| Field | Current claim |
|---|---|
| `CURRENT_TRANSPORT_STATUS` | `EXTERNAL_SYNC_SECURITY_DEPENDENCY` |
| `CURRENT_TRANSPORT_CHANNEL` | Shared Obsidian vault (+ optional OS/Obsidian Sync) + Git brain sync |
| `CURRENT_SECURE_CHANNEL_STATUS` | `NOT_CONFIGURED` |
| `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED` | **NO** |
| `CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED` | **NO** |
| `CURRENT_CLOUD_ENDPOINT_VERIFIED` | `PARTIAL_SCHEMA_ONLY` |
| `DE_FACTO_TRANSPORT_PATH` | `GIT_BRAIN_AND_VAULT_SYNC` |
| `SCHEMA_EXISTS` | **YES** |
| `SECURE_TRANSPORT_VERIFIED` | **NO** |
| `LIVE_DAEMON_STATUS` | `PARTIAL_DEFERRED` |
| `AUDIT_CLOUD_LOCAL_TRANSPORT_CLASSIFICATION` | `EXTERNAL_SYNC_SECURITY_DEPENDENCY` |
| `AUDIT_ENCRYPTION_STATUS` | `PROVIDER_DEPENDENT` |
| `AUDIT_AUTHENTICATION_STATUS` | `PROVIDER_DEPENDENT` |
| `AUTHENTICATED_NODE_MESSAGE_STATUS` | `UNVERIFIED_DESIGN` |
| `AUTHENTICATE_NODE_CLAIM_RESULT` | `NODE_SPOOF_DENIED` |
| `VAULT_IS_AUTHORIZATION` | **false** |
| `BRIDGE_POLICY` | `BRIDGE_A_SHARED_BRAIN_ONLY` |
| Default binds (intent only) | Rick Next `127.0.0.1:3847`, CC `127.0.0.1:8788`, Deck `127.0.0.1:3849` |
| Tunnel/VPN/relay | `MENTIONED_NOT_ENABLED` |
| `MODULE_EXISTS` | **NO** (`src/lib/rick-cloud-local-secure-transport/` absent) |

---

## 22. HUMAN OPTIONS

1. **APPROVE CL-B** — authorize verification-tooling / fixtures implementation PR only  
2. **REJECT / REVISE** this packet  
3. **DEFER**  

Do **not** approve CL-C/D/E/F in the same decision as CL-B.

**Exact next action after CL-B approval:** Implement bounded module per this packet; run smoke/audit; post review PR — still **no live connector**.

---

## 23. STOP condition

```
IMPLEMENTATION_STARTED = NO
REAL_TRANSPORT_MUTATIONS_EXECUTED = NO
CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED = NO
HUMAN_ATTENTION_REQUIRED = YES
```

**Do not implement CL-B until this packet is separately APPROVED.**

**Do not create `src/lib/rick-cloud-local-secure-transport/` in this authorization-only run.**

---

**END OF IMPLEMENTATION AUTHORIZATION PACKET**
