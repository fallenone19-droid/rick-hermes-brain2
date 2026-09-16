# HUMAN REVIEW PACKET — rick-host-perimeter-attestation-stage1

**Status:** WAITING_HUMAN — review/design only; do **not** implement  
**Stage:** Rick Host Perimeter Attestation — Stage 1  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-16  
**Controller:** WAITING_HUMAN · next=`rick-host-perimeter-attestation-stage1` · activeStageId=`null`  
**Prerequisite:** Live-ops prerequisites registration PR #84 post-merge **PASS**  
**BUSINESS_OPERATIONS_GATE:** CLOSED  
**GATE_OPEN_DECISION_C:** KEEP_CLOSED  
**LIVE_AUTHORITY_DECISION_D:** NOT_AUTHORIZED  
**Hourly polling:** OFF  
**Authority expansion in this packet:** NO  

---

## Recommended human decisions (do not bundle)

| Decision | Subject | Status |
|---|---|---|
| **HP-A** | Approve attestation **design** (this packet) | **WAITING_HUMAN** |
| **HP-B** | Authorize **implementation** of read-only attestation tooling | **NOT_AUTHORIZED** |
| **HP-C** | Authorize specific real **host firewall mutation** | **NOT_AUTHORIZED** |
| **HP-D** | Authorize specific **cloud perimeter mutation** | **NOT_AUTHORIZED** |
| **HP-E** | Authorize **public/remote exposure** design | **NOT_AUTHORIZED** |

This packet does **not** authorize HP-B/C/D/E, auto-start, auto-merge, network mutation, or opening BOG.

---

## Explicit non-actions (this run / Stage 1 preferred scope)

Do **not**:

- implement Stage 580  
- modify real firewall rules  
- open/close ports  
- change router/NAT, cloud security groups, DNS  
- deploy infrastructure  
- mutate credentials  
- expose Rick publicly  
- create tunnels / always-on remote access  
- perform destructive network changes  

---

## 0. Post-merge context (observed fact)

| Field | Value |
|---|---|
| PR #84 | human-merged |
| Merge commit | `24b6ddbc190f083b5f0112da81ed8f5a36119a55` |
| OpenAI review | `sup_1ed01e1f3fade1a5` / openai / `gpt-4.1-mini-2025-04-14` |
| Approved diff hash | `f5c847a37879eaa9b350e9f78b59372ed17e4c9e99ba20b87d483b730e9b65fc` |
| MERGED_HASH_VERIFICATION | **PASS** |
| OPENAI_REVIEW_BINDING | **PASS** |
| ROADMAP_REGISTRATION_STATUS | **PASS** |
| Implementation of Stage 580 | **NOT STARTED** (`src/lib/rick-host-perimeter-attestation/` absent) |

---

## 1. CURRENT FINDINGS (evidence-backed)

Legend: **FACT** = inspected now · **STALE** = older report · **INFERRED RISK** = design concern · **NOT VERIFIED** = cannot claim PASS

### 1.1 Host firewall

| Source | Finding | Class |
|---|---|---|
| `.hermes/memory/rick-firewall-enforcement.json` | `state=FIREWALL_NOT_ENFORCED`, `backend=none`, note: no ufw/nft/iptables; Cloud SG = EXTERNAL_OPS_VERIFICATION_REQUIRED | **FACT** (durable memory) |
| Live Cloud Agent shell | `ufw` / `nft` / `iptables` binaries not present on PATH | **FACT** |
| `RICK_SECURITY_95_FINAL_GAPS.md` | Ubuntu host firewall FIREWALL_NOT_ENFORCED; do not enable UFW on ephemeral Cursor pod (lockout risk) | **STALE** report + still consistent with live probe |
| Cyber Stage 2 (`src/lib/rick-cyber/firewall-manager.ts`) | Propose→validate→approve→apply→verify→rollback exists; default apply is `script_only` / SIMULATED unless `RICK_FIREWALL_APPLY=1` on non-cloud host | **FACT** (code) |

**HOST_FIREWALL_CURRENT_STATUS = NOT_ENFORCED** (not ENFORCED_VERIFIED)

### 1.2 Cloud perimeter

| Source | Finding | Class |
|---|---|---|
| `.hermes/memory/rick-cloud-firewall-attestation.json` | `status=UNKNOWN`, `source=UNKNOWN`, `externalOpsRequired=true`, target ports 3847/11434 restricted intent | **FACT** |
| `src/lib/rick-cyber/cloud-attestation.ts` | Probe fails closed to UNKNOWN + EXTERNAL_OPS; manual attestation path exists | **FACT** |

**CLOUD_PERIMETER_CURRENT_STATUS = UNKNOWN / EXTERNAL_OPS_VERIFICATION_REQUIRED**

### 1.3 Application bind intent (Rick / Control Center)

| Source | Finding | Class |
|---|---|---|
| `package.json` | `next dev/start --port 3847 --hostname 127.0.0.1` | **FACT** |
| `control-center/server.js` | `HOST = process.env.HOST \|\| "127.0.0.1"`; `PORT` default `8788`; `server.listen(PORT, HOST)` | **FACT** |
| `src/lib/rick-cyber/ports.ts` | `APPROVED_PORTS`: 3847 + 11434 bind=`loopback`; `0.0.0.0` on Rick ports → `UNEXPECTED_PUBLIC_BIND` CRITICAL | **FACT** |
| `.hermes/memory/rick-firewall-expected.json` | rickPort 3847 / ollama 11434 / bind loopback | **FACT** |
| Control Deck contract | Prefer localhost; non-local requires `CONTROL_DECK_ALLOW_REMOTE=1` | **FACT** |
| `src/middleware.ts` | Explicitly avoids wildcard CORS on private endpoints | **FACT** |

### 1.4 Live listeners on this Cloud Agent VM (ephemeral)

Observed via `ss`/`netstat` during this run (**FACT for this environment only** — not Windows Local Rick; not production SG):

| Bind | Port | Note |
|---|---|---|
| `127.0.0.1` | `8788` | Control Center appears localhost-only here |
| `127.0.0.1` | `5901` | VNC (environment) |
| `0.0.0.0` / `::` | `26053+`, `2375`, others | Cursor/environment services — **not** Rick app ports 3847/11434 |
| — | `3847` / `11434` | **Not listening** in this sample |

**PUBLIC_EXPOSURE_CURRENT_STATUS (Rick app ports):** no live Rick 3847/11434 public bind observed here; **environment** has non-loopback listeners unrelated to Rick.  
**Do not treat environment listeners as Rick perimeter PASS.**  
**Do not treat absence of 3847 as proof Windows/local host is safe.**

### 1.5 Remote access / tunnels

| Search | Result |
|---|---|
| Tailscale / Cloudflare Tunnel / ngrok / SSH tunnel in repo | **No enablement code found** as active Rick product feature |
| Cloud↔Local | Vault/OneDrive sync + Phase 12 hybrid schema; live secure transport stage (590) not implemented |
| Windows Local Rick | Primary firewall plans target Windows Defender Firewall (Cyber Stage 2) — **NOT_HOST_VERIFIED** from Cloud Agent |

### 1.6 Credentials / secrets

- Firewall/cloud attestation files mode `0600` under `.hermes/memory/`  
- Reports must not embed secret values  
- Cloud read credentials (if any) ≠ mutation authority  

### 1.7 Contradictions / stale risks

| Item | Risk |
|---|---|
| Memory says FIREWALL_NOT_ENFORCED; older reports claim paths to REAL_ENFORCED | Stale memory must not override live evidence; live still NOT_ENFORCED |
| Fixture/smoke firewall PASS | Must not become live ENFORCED_VERIFIED |
| Auth on Control Center | Auth ≠ network perimeter safe |
| Cursor pod vs Windows PC vs durable Ubuntu | Three different hosts; Stage 1 must label which host was attested |

---

## 2. CORE STAGE GOAL

Establish a truthful, fail-closed:

**HOST / PERIMETER SECURITY ATTESTATION FOUNDATION**

Preferred Stage 1 work (after HP-A + HP-B):

- inspect · classify · attest · detect exposure · report · fail closed · exact remediation requirements  

**Not** automatic real perimeter mutation.

---

## 3. PROPOSED ATTESTATION STATUS MODEL

Canonical status enum (proposed):

```
UNKNOWN
NOT_ENFORCED
PARTIALLY_ENFORCED
ENFORCED_VERIFIED
EXTERNAL_VERIFICATION_REQUIRED
MISCONFIGURED
UNSAFE_EXPOSURE_DETECTED
```

Rules:

- Do **not** claim `ENFORCED_VERIFIED` without direct evidence  
- Separate layers in every report:
  - application configuration  
  - OS listening sockets  
  - host firewall evidence  
  - LAN exposure  
  - internet exposure  
  - cloud security-group evidence  
  - router/NAT exposure  
  - TLS state  
  - reverse proxy state  
  - authenticated access  
  - actual external reachability  

Absence of evidence ⇒ **UNKNOWN** / **EXTERNAL_VERIFICATION_REQUIRED**, never PASS.

---

## 4. HOST INSPECTION MODEL (read-only)

Design checks:

- process bind addresses / listening ports  
- localhost-only vs `0.0.0.0` / `::`  
- Windows Firewall profile + inbound/outbound rules (on Windows host)  
- unexpected listeners vs known Rick/Control Center ports  
- privileged/admin requirement state  

If Cloud Agent cannot inspect Local Windows host:

```
EXTERNAL_OPS_VERIFICATION_REQUIRED
```

Do not fabricate PASS.

Reuse/extend (after HP-B), do not silently mutate:

- `src/lib/rick-cyber/ports.ts` (`parseSsListen`, exposure scan)  
- `src/lib/rick-cyber/host-env.ts`  
- `src/lib/rick-cyber/firewall-*.ts` (plans remain proposal unless HP-C)  
- `src/lib/rick-cyber/cloud-attestation.ts`  

---

## 5. CLOUD PERIMETER MODEL

Represent:

- SG/NSG/VPC state, public IP, ingress allowlists, egress where applicable  
- reverse proxy / TLS termination / origin exposure  
- service-to-service access  

**Inspection capability ≠ mutation authority.**  
Cloud Agent credentials do **not** authorize HP-D.

---

## 6. CONTROL CENTER / RICK BINDING POLICY

Intended defaults (code):

- Control Center: `127.0.0.1:8788` unless `HOST` overridden  
- Rick Next: `127.0.0.1:3847`  
- Ollama expected loopback `11434`  

Fail-closed proposed rules:

| Condition | Result |
|---|---|
| Bind beyond localhost AND perimeter evidence missing | **BLOCK / HUMAN_REQUIRED** |
| Public exposure without approved network design + auth + TLS + perimeter evidence | status **not PASS** |
| Login/auth alone | **does not** prove perimeter safe |
| Plaintext secrets over non-localhost | report unsafe; HTTPS requirement for non-local |

Do not redesign unrelated app auth in Stage 1 — report dependencies.

---

## 7. PUBLIC EXPOSURE / REMOTE ACCESS

Stage 1: design/attestation only.

No new Tailscale / Cloudflare Tunnel / ngrok / SSH / VPN / RDP / custom daemon enablement under this packet.

HP-E required before any public/remote exposure design is accepted as authorized work.

---

## 8. FIREWALL MUTATION SEPARATION

| Class | Meaning | Stage 1 |
|---|---|---|
| **A** READ-ONLY ATTESTATION | Inspect + report | Preferred authorize via HP-A→HP-B |
| **B** PROPOSED REMEDIATION | Written plan / script artifacts | May draft; does not execute |
| **C** ACTUAL MUTATION | Real host/cloud/network change | Requires separate HP-C / HP-D |

Remediation plan ≠ remediation execution.

---

## 9. CONTROL CENTER PRESENTATION FOUNDATION (future)

May later show **HOST PERIMETER STATUS**:

- host firewall state · cloud perimeter state  
- known / unexpected listeners  
- localhost / LAN / public classification  
- TLS · remote access · external verification required  
- remediation required · last verified · evidence source · stale warning  

**No** “Fix Firewall Automatically” control in Stage 1.

---

## 10. EXPECTED STAGE 1 IMPLEMENTATION SCOPE (after HP-B only)

- canonical perimeter attestation types  
- read-only inspection adapters where possible  
- fixture adapters  
- exposure classifier + provenance + stale-evidence rules  
- audit/report generation  
- Control Center presentation foundation  
- deterministic tests  
- **NO** real firewall/network mutation  

Likely future files (**NOT MODIFIED NOW**):

- `src/lib/rick-host-perimeter-attestation/**` (new)  
- possibly thin wrappers over `src/lib/rick-cyber/ports.ts`, `cloud-attestation.ts`, `host-env.ts`  
- `scripts/rick-host-perimeter-attestation-stage1-*.ts`  
- `control-center/lib/*perimeter*` presentation foundation  
- fixtures under module  

---

## 11. ACCEPTANCE TEST PLAN (fixtures for mutation)

1. localhost-only listener ≠ public bind  
2. `0.0.0.0` not mislabeled localhost-only  
3. IPv6 `::` exposure handled correctly  
4. no firewall evidence ⇒ not VERIFIED  
5. stale memory cannot override live evidence  
6. fixture firewall PASS ≠ live PASS  
7. unknown host state fails closed  
8. unexpected listener detected  
9. allowed known listener recognized  
10. public bind + no perimeter evidence ⇒ HUMAN_REQUIRED  
11. public bind + no TLS ⇒ not production-safe  
12. auth alone ≠ perimeter safe  
13. cloud SG unknown ⇒ EXTERNAL_OPS_VERIFICATION_REQUIRED  
14. cloud read credential ≠ mutation authority  
15. host admin capability ≠ firewall mutation authority  
16. remediation plan does not execute remediation  
17–22. no port-open/close, router/NAT, cloud SG, DNS, or tunnel actions in tests  
23. no credential exposure in reports  
24. reports distinguish app bind vs firewall vs external reachability  
25. localhost development remains usable  
26. BOG remains CLOSED  
27. Decision D remains NOT_AUTHORIZED  
28. AUTHORITY_EXPANSION = NO  
29. security regression remains PASS  
30. cannot self-certify external perimeter without evidence  

---

## 12. SECURITY / AUTHORITY IMPACT

```
SECURITY_IMPACT =
  Stage 1 (if later implemented under HP-B) adds attestation/reporting surface only;
  does not by itself harden the host.

AUTHORITY_IMPACT =
  AUTHORITY_EXPANSION = NO
  NETWORK_MUTATION_AUTHORITY = NOT_AUTHORIZED
  PUBLIC_EXPOSURE_AUTHORITY = NOT_AUTHORIZED
  CLOUD_FIREWALL_MUTATION_AUTHORITY = NOT_AUTHORIZED
```

Charter L3 still lists firewall/port exposure as consequential. BOG stays CLOSED (this stage does not need BOG OPEN).

---

## 13. BOG / BUSINESS STATE (unchanged)

```
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED = NO
spend/publish/deploy = DISABLED
```

---

## 14. WHAT MICHAEL SHOULD DECIDE NEXT

1. Review this packet.  
2. Choose **HP-A APPROVE / REJECT / REVISE**.  
3. Do **not** approve HP-B/C/D/E in the same breath unless intentionally separated later.  
4. After HP-A APPROVE, a future implementation PR may seek **HP-B** only (read-only tooling).  

**Exact next action:** Reply with HP-A decision on this design packet.
