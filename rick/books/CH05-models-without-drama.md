# Ch 5 — Models without drama (training brief)

**Book:** Production-agent book  
**Status:** Training brief — full formula 1–9  
**Drafting order:** Position 5 — Part II, install order (second)

---

## Working title

Models without drama

## Goal

Reader wires one daily-driver model, keeps keys out of chat and git, and can diagnose a silent agent with one table.

## Must include

1. Provider basics in plain terms: local (Ollama), hosted (Ollama Cloud), OpenAI-compatible endpoints — and what "routing" means (one-line tie to Ch 3)  
2. Auth without drama: the key lives in config; never pasted in chat, never committed — `***` placeholders in every manuscript example  
3. The diagnostic table: **401 vs 402** — auth failed vs billing/limit; the one distinction that saves an afternoon  
4. Daily-driver pick: quality, latency, cost, context — choose in 15 minutes and stop; no benchmark rabbit holes  
5. Swap, don't marry: models are a dial per job, not a religion  

## Must not

- Benchmark wars or model-fanboy content  
- Local-model install guide — point at it, don't teach it  
- Live-shaped keys anywhere — `***` placeholders only  
- Model-theory deep dives (bible: "not this book")  

## Tone

Direct, dry, diagnostic. The chapter reads like a checklist, not a debate.

## Length target

2,000–3,000 words (Claude draft).

## Open / close

- **Open:** "Your agent goes silent mid-task. No error on screen, no crash, nothing. You assume the stack is broken and start reinstalling things. It was a 402. You spent an hour on a billing problem with a screwdriver."  
- **Close:** One model wired, one fallback known. **CTA:** reader sends one test task and watches which model answers. Bridge to Ch 6 — "The brain runs. Now make it remember: the git brain."

## Brain handoff

| Piece | Who |
|-------|-----|
| This brief | Rick / Cursor |
| Long prose | **Claude** |
| Continuity vs spine | Rick |
| Vault copy into RickVault | **Michael only** (Copy-Item) — agents stay read-only |
| Publish | Michael L3 |

## Continuity links

- Depends on **Ch 4** — runtime installed first  
- Feeds **Ch 6** (git brain) — "no secrets in git" is the bridge rule  
- Supports **Ch 3** (three brains) — routing made concrete  
- Forward to **Ch 12** — pasted keys and billing locks get their full autopsy there  

## Discord paste (cold / no-tools)

```text
CH05 — Models without drama
Goal — One daily-driver wired; keys safe; silent agent diagnosed with one table
Must include — provider basics; auth safety (*** only); 401 vs 402 table; 15-minute daily-driver pick; swap-don't-marry
Must not — benchmark wars; local install guide; live-shaped keys; model theory
Open — silent agent, was a 402, screwdriver for a billing problem
Close — test task; bridge to Ch 6 git brain
Handoff — Claude long prose; Michael vault Copy-Item; L3 publish
Fill formula 1–9. No tools. No fake metrics.
```