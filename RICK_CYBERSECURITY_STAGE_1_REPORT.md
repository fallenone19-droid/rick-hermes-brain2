# RICK CYBERSECURITY STAGE 1 REPORT

**Status:** PASS — STOPPED  
**Date:** 2026-09-07  
**Scope:** Firewalling guidance, network policy, service exposure, secret hardening  
**Code changes:** Application hardening + propose-only OS firewall helpers  
**NOT done:** Brave key activation, Etsy/YouTube/payments, autonomy increase, scheduler

---

## 1. Pre-change network map

| Component | Direction | Default Host | Port | Auth | Exposure |
|-----------|-----------|--------------|-----:|------|----------|
| Rick Next.js UI/API | inbound | **127.0.0.1** | **3847** | none (loopback) | local-only bind |
| Ollama Cloud | outbound | `https://ollama.com/v1` | 443 | Bearer key | allowlisted |
| Ollama Local | outbound | `127.0.0.1` | 11434 | optional | trusted internal |
| Brave Search | outbound | `api.search.brave.com` | 443 | API key | deferred / allowlisted |
| PAGE_FETCH | outbound | arbitrary HTTPS | 443 | none | SSRF-controlled |
| Client `baseUrl` override | outbound | **was arbitrary** | — | client key | **hardened** |
| WebSockets | — | none | — | — | absent |
| Docker | — | none | — | — | absent |

---

## 2. Exposed services

- **Rick web:** `next dev/start --hostname 127.0.0.1 --port 3847`
- **Ollama:** expected local `11434` or cloud HTTPS
- **Admin APIs:** `/api/chat`, `/api/health`, `/api/models`, `/api/command`, `/api/config`, `/api/foundation` — now rate-limited + loopback Host check where wired

---

## 3. Files changed

| Path | Role |
|------|------|
| `src/lib/rick-cyber/**` | Network policy, DNS, providers, redact, rate-limit, decision log |
| `src/lib/rick-research/adapters/url-safety.ts` | DNS rebinding async validation |
| `src/lib/rick-research/adapters/page-fetch.ts` | Policy + DNS on each hop; UNTRUSTED_EXTERNAL_CONTENT |
| `src/lib/rick-research/adapters/brave-search.ts` | Credential host-binding |
| `src/lib/ollama.ts` | Base URL allowlist + timeouts |
| `src/lib/agent.ts` | Ollama timeout + redacted errors |
| `src/components/brain-cockpit.tsx` | **Remove apiKey from localStorage** |
| `src/app/api/{chat,health,models,command}/route.ts` | Rate limit, body limit, loopback, CORS |
| `src/middleware.ts` | Block `.env`/`.hermes` paths; no wildcard CORS |
| `scripts/cybersecurity/*` | Windows/Linux firewall **propose-only** |
| `scripts/rick-cybersecurity-stage1-{smoke,audit}.ts` | Tests |

---

## 4–8. Application network policy

Classes: `TRUSTED_INTERNAL` | `APPROVED_PROVIDER` | `UNTRUSTED_WEB_FETCH`

**Inbound:** prefer `127.0.0.1`; remote access disabled by default.  
**Outbound untrusted:** http/https only; block private/loopback/link-local/metadata IPs; **DNS rebinding check**; redirect re-validation.  
**Providers:** host allowlist; secrets never attached off-allowlist.

---

## 9–10. Provider credential scoping

`BRAVE_SEARCH_API_KEY` only for `https://api.search.brave.com`.  
Attacker host → `SECRET_SCOPE_VIOLATION` — no fetch, no header.

---

## 11–12. Secret storage / localStorage

Browser persists only `{ mode, baseUrl, model, customBase }`.  
API key is **session memory only**; prefer `OLLAMA_API_KEY` server env.  
Legacy keys stripped from localStorage on load.

---

## 13–15. TLS / CORS / limits

- No `rejectUnauthorized: false` / TLS bypass
- CORS restricted to loopback origins; no `*`
- Rate limits on chat/health/models/command
- JSON body max 512KB
- Ollama fetch timeout 30s; PAGE_FETCH 12s / 1.5MB preserved

---

## 16–18. Ollama / Cloud-Local / environment

- Ollama bases allowlisted (cloud + loopback `:11434/v1`)
- Shared Obsidian remains ops sync — `.hermes` not auto-synced over network
- This agent environment: **Linux cloud VM** (not Michael’s Windows host). Firewall scripts are **propose-only** for Windows (primary) and Linux.

---

## 19. Firewall recommendations

- `scripts/cybersecurity/windows-firewall-propose.ps1` (default dry-run; `-Apply` only after approval)
- `scripts/cybersecurity/linux-firewall-propose.sh` (prints proposals only)
- Prefer app bind localhost over opening ports
- Remote access: Tailscale / WireGuard / SSH tunnel — not raw port forward

---

## 20. Shell / network bypass

No `child_process` curl/wget tools in Rick app.  
Sandbox hook default: `network: DENY` for future code runner.

---

## 21–22. Tests / regressions

```bash
npm run smoke:cyber-stage1   # PASS
npm run audit:cyber-stage1   # PASS
```

Regressions: autonomy, opportunity, Eyes 1–13, phase2/9 (see audit companion).

---

## 23. Limitations

- OS firewall not auto-applied (safe propose mode)
- Cloud security groups / Windows host rules require Michael ops
- Loopback Host-header check is defense-in-depth, not full auth
- No SIEM; counters only (`NETWORK_POLICY_DENIED`, etc.)
- DNS check skipped in unit tests that inject mock `fetchImpl` without `resolveIps` (production uses real DNS)

---

## 24. Remaining cybersecurity gaps

- Full user auth for non-loopback remote access
- Host firewall applied on Michael’s Windows machine
- Intrusion detection / production metrics
- Coding sandbox network enforcement (hooks only)
- Vault third-party sync provider review

---

## 25. Readiness for controlled Brave activation

**READY for controlled activation AFTER Michael reviews** — provider allowlist + secret scope + fail-closed live mode exist.  
**Do not activate key in this stage.**

---

## Scores

```text
ACTION SAFETY / AUTONOMY ENFORCEMENT: 82 / 100  (unchanged this stage)
NETWORK / HOST CYBERSECURITY:         58 / 100  (was ~0 / NOT BUILT)
```

App-layer network/secret controls are real; OS/host firewall still propose-only → score not higher.

---

## STOP

No Brave key, no platform APIs, no autonomy increase, no auto-spend/publish.
