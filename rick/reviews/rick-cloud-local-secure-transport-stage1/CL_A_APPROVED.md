# CL-A APPROVED — Cloud↔Local Secure Transport Design

**Decision:** APPROVED  
**Decided by:** Michael (human)  
**Stage:** `rick-cloud-local-secure-transport-stage1` (sequence 590)  
**Subject:** CL-A — Cloud↔Local secure transport verification **design**  
**Recorded:** 2026-09-17  
**Revision basis:** Label revision PASS (`CL_A_REVISION_STATUS`, `CL_DECISION_LABEL_AUDIT`) — canonical CL-A..F mapping corrected before approval  

```
CL_A_DESIGN = APPROVED
CL_B_IMPLEMENTATION = WAITING_HUMAN  → next: IMPLEMENTATION_AUTHORIZATION_PACKET.md
CL_C_PERSISTENT_CONNECTION = NOT_AUTHORIZED
CL_D_NETWORK_TUNNEL_RELAY = NOT_AUTHORIZED
CL_E_REMOTE_EXECUTION = NOT_AUTHORIZED
CL_F_CREDENTIAL_MUTATION = NOT_AUTHORIZED
```

This approval covers **design only** (`HUMAN_REVIEW_PACKET.md`).

It does **not** authorize Stage 590 implementation, live Cloud↔Local connection, tunnel/VPN/relay enablement, always-on transport daemons, production remote execution, credential provisioning/rotation, BOG opening, or Decision D.

---

## Non-negotiable state block (post CL-A approval)

```
BUSINESS_OPERATIONS_GATE               = CLOSED
GATE_OPEN_DECISION_C                   = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D              = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED              = NO
AUTHORITY_EXPANSION                    = NO
IMPLEMENTATION_STARTED                 = NO
REAL_TRANSPORT_MUTATIONS_EXECUTED      = NO
CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED = NO
CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED = NO
CURRENT_SECURE_CHANNEL_STATUS          = NOT_CONFIGURED
SCHEMA_EXISTS                          = YES
SECURE_TRANSPORT_VERIFIED              = NO
```

---

## Canonical CL-A..F mapping (do not bundle)

| ID | Meaning | Status after CL-A |
|---|---|---|
| **CL-A** | Approve Cloud↔Local secure transport **design** (verification model, status enums, endpoint roles, envelope design, hard walls) | **APPROVED** |
| **CL-B** | Authorize **read-only verification tooling / fixtures** (`src/lib/rick-cloud-local-secure-transport/`) | **WAITING_HUMAN** via `IMPLEMENTATION_AUTHORIZATION_PACKET.md` |
| **CL-C** | Authorize **real persistent Local↔Cloud connection** (incl. always-on local transport process required for that link) | **NOT_AUTHORIZED** |
| **CL-D** | Authorize **network exposure / tunnel / VPN / relay** infrastructure (incl. public inbound exposure) | **NOT_AUTHORIZED** |
| **CL-E** | Authorize **production remote-execution capability** over transport | **NOT_AUTHORIZED** |
| **CL-F** | Authorize **credential provisioning / rotation** that changes real access | **NOT_AUTHORIZED** |

**Mapping corrections locked by label revision (2026-09-17):**

- Always-on **transport** process → **CL-C** (not CL-E)  
- LAN / public inbound / tunnel / VPN / relay → **CL-D** (not CL-F)  
- Production remote execution → **CL-E** only  
- Credential provisioning/rotation → **CL-F** only  

Approving CL-A does **not** approve CL-B/C/D/E/F. Approving CL-B later still does **not** approve CL-C/D/E/F.

---

## What CL-A locks

- Truthful status model (`EXTERNAL_SYNC_SECURITY_DEPENDENCY`, `NOT_CONFIGURED`, `SECURE_TRANSPORT_VERIFIED`, etc.)  
- `SCHEMA_EXISTS` ≠ `SECURE_TRANSPORT_VERIFIED` distinction  
- Endpoint / host identity model (`CLOUD_CONTROLLER`, `WINDOWS_LOCAL_RICK`, …)  
- Transport authentication vs command authorization separation  
- Message envelope / replay / idempotency **design** (still `UNVERIFIED_DESIGN` until CL-B fixtures)  
- Architecture options A–E comparison (no live deployment authorization)  
- Bridge A de facto path labeled honestly (Git brain + vault sync)  
- Fail-closed hard walls for live status, network exposure, remote execution, credentials  
- Control Center read-only status **plan** (no mutating controls)  

---

## What CL-A explicitly does not authorize

- Creating `src/lib/rick-cloud-local-secure-transport/`  
- Establishing live Cloud↔Local socket/session  
- Enabling Tailscale / Cloudflare Tunnel / ngrok / SSH tunnel / WireGuard / VPN  
- Opening public inbound ports for Rick/Hermes/Ollama  
- Starting an always-on transport daemon  
- Mutating credentials or issuing production certificates  
- Claiming `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES`  
- Treating vault/git sync as secure live transport PASS  
- Opening `BUSINESS_OPERATIONS_GATE` or authorizing Decision D  

---

## Next action

Review **`IMPLEMENTATION_AUTHORIZATION_PACKET.md`** for CL-B (verification tooling / fixtures only).

**Status:** CL-B = **WAITING_HUMAN** — authorization packet ready; **do not implement** until CL-B is separately APPROVED.
