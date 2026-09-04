# Ch 12 — Failure modes (training brief)

**Book:** Production-agent book  
**Status:** Training brief  
**Drafting order:** Optional ship-fast — after Ch 3 + Ch 6, **before Ch 8** (B11 variant)  

---

## Working title

Failure modes

## Goal

Reader recognizes the ways a production agent dies in week one — and has a fix card for each — so they rage-quit less and recover faster.

---

## Must include

1. **Wrong Hermes folder** — `AppData\hermes` vs `~\.hermes`; syncing the empty house  
2. **Wrong / stale repo path** — Desktop bootstrap mirror vs real WSL clone (`rick-hermes-brain2`)  
3. **Pasted keys** — keys in chat, notes, git, or manuscript; use env/auth only; placeholders `***`  
4. **Personality overlays** — “helpful assistant” / cosplay SOUL that fights the charter  
5. **Billing / entitlement locks** — 401 vs 402; model picker cloud vs local confusion  
6. **Edit-live-Hermes fork** — changing derived home instead of git → next sync overwrites  
7. **Authority slip** — agent ships/spends without L3; capability ≠ authority  

Each failure: **symptom → cause → fix** (short). No fake income war stories.

## Must not

- 40-page model-theory appendix  
- Full re-install tutorial (point at Ch 4 / Appendix A)  
- Live-shaped fake API keys in examples  
- Invented dollar losses  

## Tone

Post-mortem energy — calm, clinical, a little scarred. Dry humor OK; fear-mongering not. Setup errors → habits, not blame-the-tool.

## Length target

2,500–3,500 words (Claude draft). Seven modes ≈ 300–400 words each + open/close.

## Open / close

- **Open:** “Yesterday it was brilliant. Today it's blank — different folder, no key, beige voice, and you're pretty sure it just posted something you never approved. Nothing broke. You just didn't know where the bodies were buried.”  
- **Close CTA:** Run the failure checklist top to bottom *now* on the live setup. Bridge to **Ch 11** (weekly loop habits kill forks/drift/silence). Soft bridge to **Ch 8** if it ships first (book lane is where these scars came from).

## Brain handoff

| Piece | Who |
|-------|-----|
| This brief | Rick / Cursor |
| Long prose | **Claude** |
| Continuity vs spine | Rick |
| Vault Copy-Item | **Michael only** — Rick does **not** package into RickVault |
| Publish | Michael L3 — not negotiable in this chapter |

**B7/CH12 correction:** agents never write the vault.

## Continuity links

- Depends on Ch 4–6 (runtime + models + git brain) for the scars to make sense  
- Echoes Ch 2 (identity) — personality overlays  
- Echoes Ch 5 (models) — 401/402 / wrong picker  
- Feeds Ch 11 (weekly loop) — prevention habit  
- Series: Book 1 closes here; doesn’t invent Book 2 TOC  

## Failure table (seed for Claude)

| Failure | Symptom | Fix direction |
|---------|---------|---------------|
| Wrong Hermes home | Sync “works,” agent still blank | Confirm `%LOCALAPPDATA%\hermes` |
| Stale Desktop repo | Missing chapters/skills | Use WSL `rick-hermes-brain2` + UNC |
| Pasted key | Key in git/chat/manuscript | Rotate; env only; `***` in docs |
| Overlay SOUL | Wrong voice / soft authority | Restore SOUL from git; charter wins |
| 401 / 402 | Auth or entitlement | Fix key vs billing; don’t confuse |
| Live-edit fork | “Improvements” vanish after sync | Edit git brain only → pull-sync |
| L3 slip | Published/spent unsupervised | Fail closed; Michael OK each time |

## Discord paste (cold / no-tools)

```text
CH12 — Failure modes
Goal — Recognize week-one agent deaths; symptom→cause→fix for each
Must include — wrong Hermes folder; stale Desktop repo; pasted keys; personality overlays; 401 vs 402; edit-live fork; L3 slip
Must not — math appendix; live-shaped fake keys; fake dollar losses
Open — brilliant yesterday / blank today
Close — run failure checklist; bridge to Ch 11 / Ch 8
Handoff — Claude long prose; Michael vault; L3 publish
Fill formula 1–9. No tools. No fake metrics.
```
