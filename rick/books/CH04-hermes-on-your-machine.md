# Ch 4 — Hermes on your machine (training brief)

**Book:** Production-agent book  
**Status:** Training brief — full formula 1–9  
**Drafting order:** Position 5 — Part II, install order (first)

---

## Working title

Hermes on your machine

## Goal

Reader has a chat agent answering on their Windows PC — and knows exactly which folder that agent's home really lives in.

## Must include

1. Install reality: agent home is `%LOCALAPPDATA%\hermes` — **not** `~/.hermes`; the wrong-folder trap starts here (tease Ch 12)  
2. AppData vs dotfile mental model: why Linux-tutorial paths mislead on Windows — one folder diagram, a week of confusion prevented  
3. First run: profile and `config.yaml` — where settings live; keys go in config, **never** in chat or git (`***` placeholders in every manuscript example)  
4. Sanity check: what "installed" actually means — agent answers in chat, home folder found, config present  
5. Keep the promise: this is the weekend book — reader must succeed inside one sitting  

## Must not

- Model/auth setup (Ch 5)  
- Git brain / pull-sync (Ch 6)  
- SOUL.md deep dive (Ch 2 + Appendix C)  
- OS-war commentary — Windows-first with one line for other platforms, no essays  

## Tone

Direct, dry, hands-on. Fastest path to a green light; no tangents.

## Length target

2,500–3,500 words (Claude draft) — how-to chapter, commands need room.

## Open / close

- **Open:** "The installer finishes and nothing visibly happens. No window, no dock icon, no fanfare. That's not a bug — and it's exactly where most people decide agents are hype."  
- **Close:** Agent answers its first message. **CTA:** reader sends one line and gets a real reply. Bridge to Ch 5 — "It talks. Next question: on what? Models, without the drama."

## Brain handoff

| Piece | Who |
|-------|-----|
| This brief | Rick / Cursor |
| Long prose | **Claude** |
| Continuity vs spine | Rick |
| Vault copy into RickVault | **Michael only** (Copy-Item) — agents stay read-only |
| Publish | Michael L3 |

## Continuity links

- Depends on **Ch 2** — the agent has a name before it has a runtime  
- Feeds **Ch 5** (models) — runtime first, brains second  
- Feeds **Ch 6** (git brain) — this home folder is what the brain syncs into  
- Forward to **Ch 12** — wrong-folder failure mode gets its full autopsy there  
- **Appendix A** — the Windows command card is born here  

## Discord paste (cold / no-tools)

```text
CH04 — Hermes on your machine
Goal — Agent answering on the PC; reader knows the real home folder
Must include — %LOCALAPPDATA%\hermes reality; AppData vs dotfile model; config.yaml + key safety; sanity check; weekend pace
Must not — models (Ch 5); git brain (Ch 6); SOUL deep dive; OS wars
Open — installer finishes, nothing visibly happens
Close — first real reply; bridge to Ch 5 models
Handoff — Claude long prose; Michael vault Copy-Item; L3 publish
Fill formula 1–9. No tools. No fake metrics.
```