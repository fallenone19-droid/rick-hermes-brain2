# RICK SECURITY RECOVERY (Stage 3–4)

Break-glass procedures for Michael. No secrets in this document.

**Stage 4–5 additions:** alert queue (OPEN/ACK/RESOLVED), backup drill, sandbox work dir, cloud attestation, capability grants, approval file-lock TOCTOU, `FIREWALL_INSTALL_REQUIRED` plan, `npm run security:regression` (includes stage5).

---

## 0. Quick health

```bash
npm run smoke:cyber-stage4
npm run security:regression
# Tools: cyber_security_health / cyber_provider_gate
```

Alert queue (HIGH/CRITICAL): `.hermes/memory/rick-security-alert-queue.json`  
Last backup drill: `.hermes/memory/rick-backup-drill-last.json`  
Cloud SG attestation: `.hermes/memory/rick-cloud-firewall-attestation.json`

---

## 1. Disable Rick (app only)

```bash
# Stop Next.js / Rick UI (loopback :3847)
pkill -f "next dev" || true
pkill -f "next start" || true

# Confirm nothing listens on 3847
ss -tlnp | grep 3847 || echo "3847 clear"
```

Do **not** shut down the whole cloud VM networking unless ops requires it.

---

## 2. Rollback firewall

### If host firewall tools exist (ufw / nft / iptables / Windows Defender)

1. Locate generated scripts under `scripts/cybersecurity/generated/`
2. Prefer `*-rollback.sh` / `*-rollback.ps1` for the last plan id
3. Run **as admin** only after reviewing rules
4. Verify with:

```bash
# Linux
sudo ufw status verbose   # if ufw
sudo nft list ruleset     # if nftables
sudo iptables -L -n -v    # if iptables
ss -tlnp
```

### Rick-side rollback record

```text
cyber_firewall_rollback  (requires grant_tool_approval — ACCOUNT_CHANGE)
```

Rick records rollback; it does **not** silently mutate packet filters on cloud agents.

### Cloud security groups

If host has **no** ufw/nft/iptables (common on this Cursor cloud image):

```text
EXTERNAL_OPS_VERIFICATION_REQUIRED
```

Rollback / tighten inbound must be done in the cloud provider console (security group / NSG / VPC firewall). Host firewall alone is incomplete.

---

## 3. Restore configuration

Sensitive state lives under:

```text
.hermes/memory/
  rick-firewall-plans.json
  rick-firewall-expected.json
  rick-firewall-enforcement.json
  rick-security-lockdown.json
  rick-config-integrity.json
  rick-tool-approvals.json
  rick-security-events.json
  rick-network-decisions.json
```

Restore from a **local encrypted** backup if available. Never restore raw secrets into the shared Obsidian vault.

Exit lockdown:

```text
cyber_lockdown_exit  (approved_by=michael, ACCOUNT_CHANGE approval required)
```

Or delete / reset `rick-security-lockdown.json` to level `NORMAL` after review.

---

## 4. Rotate keys

Procedure (no live keys required for Stage 3):

1. **Revoke** old provider key at the provider console
2. **Create** new key
3. **Update** server-side secret only (`~/.hermes/.env` or host secret store) — never Obsidian / frontend / localStorage
4. **Verify** provider host allowlist still matches credential binding
5. **Invalidate** old sessions / restart Rick process
6. **Audit** security events for `PROVIDER_SECRET_SCOPE_VIOLATION` / activation denials

Brave remains **inactive** until Michael + ChatGPT explicitly approve post-Stage-3 live-data activation.

---

## 5. Inspect logs

```bash
# Security events (redacted; mode should be 0600)
less .hermes/memory/rick-security-events.json

# Network decisions
less .hermes/memory/rick-network-decisions.json

# Autonomy enforcement
less .hermes/memory/rick-autonomy-enforcement.json
```

Run health check:

```text
cyber_security_health
# or
npm run smoke:cyber-stage3
```

---

## 6. Lockdown (bounded)

Lockdown may:

- deny external tool execution
- deny provider egress
- deny consequential actions
- retain local read-only diagnostics

It must **not** auto-shut global host networking.

Enter only with Michael/system `approved_by` (not `model`) + autonomy approval.

---

## 7. Permission repair

```bash
chmod 700 .hermes .hermes/memory
chmod 600 .hermes/memory/rick-security-events.json \
          .hermes/memory/rick-tool-approvals.json \
          .hermes/memory/rick-firewall-*.json \
          .hermes/memory/rick-security-lockdown.json
```

---

## 8. Dedicated service user (migration plan — do not blind-switch)

1. Create user `rick` with access only to app dir, `.hermes`, vault projections, logs
2. Point systemd `User=rick` after compatibility test
3. Avoid unnecessary capabilities (`CAP_NET_ADMIN`, `CAP_SYS_ADMIN`, `CAP_SYS_PTRACE`)

---

## 9. Kill runaway sandbox workers

```bash
# Workers are short-lived unshare/prlimit children; SIGKILL via timeout is default.
pkill -f "unshare --user --map-root-user" || true
rm -rf .hermes/sandbox-work/tmp-* 2>/dev/null || true
```

Sandbox label is **PARTIAL_ISOLATION** — not a substitute for host firewall.

---

## 10. Re-run backup restore drill (isolated)

```bash
npx tsx -e 'import { runBackupRestoreDrill } from "./src/lib/rick-cyber/backup-restore.ts"; runBackupRestoreDrill().then(console.log)'
```

Does not overwrite live production stores — uses `.hermes/sandbox-work/backup-drill/`.

---

## 11. Incident playbooks

See `src/lib/rick-cyber/incident-playbooks.ts` and Stage 4 report:

- SECRET_LEAK · PUBLIC_SERVICE_EXPOSURE · FIREWALL_FAILURE  
- UNAUTHORIZED_CONFIG_CHANGE · SUSPICIOUS_PROVIDER_EGRESS · SANDBOX_ESCAPE_ATTEMPT  

---

## 12. Cloud perimeter attestation

If Michael verifies cloud console (no public 3847/11434):

```text
recordManualCloudAttestation({ provider, publicPorts: [], restrictedPorts: [3847, 11434] })
```

Until then: `EXTERNAL_OPS_VERIFICATION_REQUIRED`.

---

## 13. Windows Local Rick

Do **not** apply Ubuntu firewall changes to Windows from this cloud agent.  
Use Stage 2 Windows Defender scripts on the Windows host with approval.  
Sandbox options: Windows Sandbox / Hyper-V / WSL2 / Docker Desktop (see `windows-parity.ts`).

---

## Contact / review

After any break-glass action: Michael + ChatGPT review before re-enabling external providers.
See also `RICK_SECURITY_95_GAP_ANALYSIS.md`.
