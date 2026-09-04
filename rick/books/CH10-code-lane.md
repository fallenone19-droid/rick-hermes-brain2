# Ch 10 — Code lane (training brief)

**Book:** Production-agent book  
**Status:** Training brief  
**Drafting order:** After Ch 8–9 (third conveyor: software)  

---

## Working title

Code lane

## Goal

Reader can ship a small working change with the right brain owning architecture vs on-PC verify — without asking Hermes to redesign the whole repo or merge without a human gate.

---

## Must include

1. Pipeline: **goal/constraints → Cursor implements (architecture/multi-file) → Hermes verifies on PC (run/status/small ops) → human review → merge/deploy gate (Michael)**  
2. Who owns what — Cursor: multi-file architecture, refactors, PowerShell scaffolding; Hermes: on-PC checks, logs, small directed patches when told; Claude: optional deep review/second opinion; Michael: merge to main, secrets, prod deploy  
3. Smallest working slice rule — prefer one verifiable change over a platform rewrite  
4. How this differs from book/YouTube lanes (code’s “publish” is merge/deploy, still human-gated)  
5. Training hard stop — briefs/specs end “Brief done. Training mode — waiting.” No volunteer force-push / secret paste / “I’ll deploy”  
6. Secrets never in git or chat — env only; placeholders `***`  
7. Git brain + PR/commit hygiene at a practical level (not a Git textbook)  

## Must not

- Full framework tutorial or 40-page CS appendix  
- Fake “shipped a unicorn in a weekend” metrics  
- Pasting live API keys in examples  
- Hermes pretending to be Cursor for multi-file architecture  
- Book/YouTube lane reprints  

## Tone

Operator’s manual — dry, constraint-first. Ship the slice.

## Length target

2,500–3,500 words (Claude draft).

## Open / close

- **Open:** “You asked the chat agent to ‘build the app.’ It wrote 800 lines into the void. That’s not a code lane — that’s a paste bin with confidence.”  
- **Close CTA:** Write one three-line goal+constraints note into the git brain for a tiny change. Stop. Take it to Cursor when ready. Bridge: Ch 11 weekly loop — one verified artifact counts whether it’s a chapter, a video, or a green status check.

## Brain handoff

| Piece | Who |
|-------|-----|
| This brief / three-line specs | Rick |
| Implementation (architecture / multi-file) | **Cursor** entirely |
| Second craft brain | **Claude** only after go, only when it earns the job |
| On-PC verify / execution truth | Hermes (Rick) — never self-dispatch |
| Vault | Michael Copy-Item only |
| Merge / deploy (code-lane publish button) | **Michael** |

## Continuity links

- **Ch 3** — strictest ownership test of the three lanes  
- **Ch 6** — repo truth; no live-clone edit  
- **Ch 8 / Ch 9** — third conveyor; same gates  
- **Ch 11** — verified slice = one shipped artifact  
- **Ch 12** — secrets + merge gate prevent pasted keys / L3 slip  
- **Appendix A** — verify / pull-sync commands  

**Teach-back:** PASS (2026-09-04). Closer held.

## Discord paste (cold / no-tools)

```text
CH10 — Code lane
Goal — Ship a small change with Cursor architecture + Hermes verify + human merge gate
Must include — pipeline; who owns what; smallest slice; code publish=merge/deploy; hard stop; secrets; light git hygiene
Must not — CS appendix; fake unicorn metrics; live keys; Hermes-as-Cursor; book/YT creep
Open — 800 lines into the void
Close — three-line goal+constraints in git; stop; bridge Ch 11
Handoff — Claude only after go; Cursor implements; Michael merge/deploy
Fill formula 1–9. No tools. No fake metrics.
End with: Brief done. Training mode — waiting.
```
