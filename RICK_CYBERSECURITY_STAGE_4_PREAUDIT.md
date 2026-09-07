# RICK CYBERSECURITY STAGE 4 — PREAUDIT

**Date:** 2026-09-07  
**Method:** Live host inspection (not assumed from Stage 3).  
**Host:** Cursor cloud agent pod (`cursor`)

---

## Host

| Field | Evidence |
|-------|----------|
| OS | Ubuntu 24.04.4 LTS (Noble) |
| Kernel | Linux 6.12.94+ x86_64 |
| Hostname | `cursor` |
| User | `ubuntu` uid=1000 gid=1000 |
| Effective caps | **CapEff=0** (no net_admin as process) |
| Passwordless sudo | **YES** (`sudo -n true` exit 0) |
| cgroup | `.../pod-...` → **container/pod-managed** host |
| `/.dockerenv` | absent |
| docker CLI / socket | **absent** |

---

## Firewall backend

| Tool | Present |
|------|---------|
| ufw | NO |
| nft | NO |
| iptables | NO |
| firewalld | NO |
| Windows Defender | N/A (Linux) |

**Stored enforcement state (live file):**

```json
{ "state": "FIREWALL_NOT_ENFORCED", "backend": "none" }
```

### Capability decision

```text
INSTALLATION_REQUIRED
```

**Also:**

```text
HOST_MANAGED_EXTERNALLY
```

**Evidence:**

1. No host firewall CLI binaries on PATH or `/sbin`.
2. Process lacks effective `CAP_NET_ADMIN` (CapEff=0).
3. Passwordless sudo could install packages, but Stage 4 forbids blind installs; installing/applying netfilter in an ephemeral Cursor pod risks locking the control plane and is **not durable** across rebuilds.
4. Pod networking implies cloud/provider perimeter exists outside this process → `EXTERNAL_OPS_VERIFICATION_REQUIRED`.

**Therefore:** This Stage 4 run will **not** claim `REAL_ENFORCED`. Path remains propose → approve → apply → verify with honest labels. Production Michael hosts may reach `REAL_ENFORCEMENT_AVAILABLE` when ufw/nft/iptables/Windows Defender exist + admin approval.

---

## Network interfaces

| IF | Address |
|----|---------|
| lo | 127.0.0.1 / ::1 |
| eth0 | 172.30.0.2/24 + link-local v6 |
| docker0 | 172.17.0.1 (idle) |

Public IP: not on host interfaces.  
Cloud metadata `169.254.169.254`: unreachable from this pod (curl fail) — still blocked by app policy.

---

## Cloud provider / security groups

Not inspectable via AWS/GCP/Azure metadata APIs from this agent.

```text
EXTERNAL_OPS_VERIFICATION_REQUIRED
source: UNKNOWN
status: UNKNOWN
```

---

## Rick / Ollama binding

| Service | Expected | Notes |
|---------|----------|-------|
| Rick UI | 127.0.0.1:3847 | package.json / next bind |
| Ollama | 127.0.0.1:11434 | policy |

Live listeners vary with process uptime; exposure scanner remains authoritative.

---

## Worker architecture (pre Stage 4)

Stage 3: constrained-runner **env filter only** (architecture).  
Available isolation tools:

| Tool | Available |
|------|-----------|
| `unshare` user+net+pid | **YES** (network DENY verified: curl DNS fail / ping unreachable) |
| `systemd-run --user` | NO (no user bus) |
| Docker | NO |
| bubblewrap | NO (package not in apt cache) |
| `prlimit` | YES |

Expected Stage 4 isolation label: **PARTIAL_ISOLATION** (real netns + logical FS/env/timeout — not container-grade).

---

## Cloud ↔ Local communication

| Channel | Finding |
|---------|---------|
| Shared Obsidian vault | Documented (`rick/OBSIDIAN-SETUP.md`); repo mirror `./vault` |
| Sync software | **EXTERNAL_SYNC_SECURITY_DEPENDENCY** (Obsidian Sync / OS sync / manual — outside repo) |
| Direct Rick↔Rick service | Not implemented |
| Transport encryption | Depends on external sync provider |
| Vault as authz | Must remain **DATA ONLY** (Stage 4 hard rule) |

---

## Backup / monitoring (pre)

| Item | State |
|------|-------|
| `.hermes/memory/*` | Local durable JSON stores |
| Security events | Persist to disk (Stage 3) |
| Alert sinks | Not yet (Stage 4) |
| Backup restore drill | Not yet (Stage 4) |

---

## Windows parity (Local Rick)

Not running on Windows in this session. Windows Defender plans from Stage 2 remain valid as **plans**. Do not mutate Michael’s Windows firewall from this cloud host.

---

## STOP constraints

No Brave · no platform APIs · no payments · no scheduler · no autonomy increase · no auto-spend/publish.
