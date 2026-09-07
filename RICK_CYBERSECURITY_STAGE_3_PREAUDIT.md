# RICK CYBERSECURITY STAGE 3 — PREAUDIT

**Date:** 2026-09-07  
**Host inspected:** Cursor cloud agent VM (`cursor`)  
**Method:** Live commands only — no assumed values.

---

## OS / kernel

| Field | Value |
|-------|-------|
| OS | Ubuntu 24.04.4 LTS (Noble) |
| Kernel | Linux 6.12.94+ x86_64 |
| Init | **Not systemd** (`systemctl` → Host is down / offline) |
| Hostname | `cursor` |

---

## User / privilege

| Field | Value |
|-------|-------|
| User | `ubuntu` (uid=1000) |
| Groups | adm, sudo, dialout, … |
| Running as root? | **NO** |
| Passwordless sudo? | Not confirmed in this probe (`sudo -n` empty / fail) |
| Risk flag | Not `HIGH_RISK_RUNTIME_PRIVILEGE` for root — user-level OK |

---

## Network interfaces

| IF | Address | Notes |
|----|---------|-------|
| lo | 127.0.0.1 / ::1 | loopback |
| eth0 | **172.30.0.2/24** + fe80::… | Private VPC-like address |
| docker0 | 172.17.0.1 | Present; `/.dockerenv` **absent** |

**Public IP:** not visible from host interfaces alone.  
**Cloud security groups / VPC firewall:** **EXTERNAL_OPS_VERIFICATION_REQUIRED** (not inspectable from repo/agent).

---

## Listening ports (at preaudit time)

`ss -tlnp` returned **empty** in the capture window (Rick UI may not be running).  
Approved baseline remains:

| Service | Expected bind | Port |
|---------|---------------|-----:|
| Rick web | 127.0.0.1 | 3847 |
| Ollama | 127.0.0.1 | 11434 |

SSH `:22` — **not listening** on this host snapshot.

---

## Firewall tooling

| Tool | Present |
|------|---------|
| ufw | **NO** |
| nftables (`nft`) | **NO** |
| iptables | **NO** |
| firewalld | **NO** |

**Implication:** Host packet-filter **cannot** be REAL_ENFORCED on this agent image without installing packages or relying on cloud SG. Stage 3 must:

1. Implement real apply path when tools exist (Michael’s Ubuntu/Windows hosts)
2. Honestly report `FIREWALL_NOT_ENFORCED` / `PROPOSE_ONLY` / `UNKNOWN` here
3. Require `EXTERNAL_OPS_VERIFICATION_REQUIRED` for cloud perimeter

Do **not** install a new firewall stack in Stage 3 unless Michael orders it.

---

## Docker / reverse proxy / SSH

| Item | Finding |
|------|---------|
| Docker engine CLI | not in PATH |
| `/.dockerenv` | no |
| Reverse proxy | none detected in-process |
| SSH daemon listen | none on :22 |

Remote admin path for this cloud agent is **Cursor control plane**, not SSH — lockout checks must not invent SSH rules, but must abort if applying would block the **active admin path** when SSH is present.

---

## Proxy / TLS env

| Var | Value |
|-----|-------|
| HTTP(S)_PROXY / ALL_PROXY | unset |
| NODE_TLS_REJECT_UNAUTHORIZED | unset (good) |

---

## Sensitive file permissions (pre-hardening)

`.hermes/memory/*.json` generally **0644** (world-readable) — Stage 3 should tighten to **0600** where safe.  
Directories often **0755** — consider **0700** for `.hermes/memory`.

No `.env` / `.env.local` present in workspace root at inspect time.

---

## Direct network / process surfaces

**`fetch` call sites:** `agent.ts`, `ollama.ts` (server, allowlisted); browser cockpit → same-origin `/api/*` (SAFE).  
**`child_process`:** only `rick-cyber/host-env.ts` and `ports.ts` (`execFile` for inspect) — no curl/wget tools.

---

## Stage 2 carry-forward gaps this Stage 3 must address

1. Distinguish REAL_ENFORCED vs SIMULATED honestly  
2. Provider activation gate blocked when unhealthy  
3. Drift detection for ports + expected firewall posture  
4. Security health check + incident/lockdown modes  
5. File permission hardening  
6. Constrained runner / env filtering for future workers  
7. Recovery documentation  

---

*End preaudit. No host firewall packages mutated.*
