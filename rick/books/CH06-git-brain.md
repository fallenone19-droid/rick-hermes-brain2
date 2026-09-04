# Ch 6 — The git brain (training brief)

**Book:** Production-agent book  
**Status:** Training brief  
**Drafting order:** #2 (ship-fast)

---

## Goal

Reader treats a **git repo** as the agent’s source of truth and can run a pull → sync loop so Hermes matches the brain.

---

## Must include

1. Why chat memory is not enough  
2. Repo layout idea: SOUL, charter, skills, outlines, scorecards  
3. Windows reality: WSL clone + UNC path pattern (example-level, not only Michael’s paths)  
4. One-shot sync mental model: `git pull` then copy into Hermes home  
5. What **not** to put in git (API keys, secrets)  
6. Bridge to weekly loop (Ch 11)  

## Must not

- Hosting a public SaaS git tutorial encyclopedia  
- Forcing GitHub UI screenshots as the only workflow  
- Pasting real secrets  

## Tone / length

Procedural, dry. ~2,500–3,500 words.

## Open / close

- **Open:** Agent “remembers” a rule that contradicts the file on disk.  
- **Close CTA:** Clone or open the brain repo; run one sync; ask the agent a fact that only exists in a file.

## Brain handoff

Brief: Rick. Long prose: Claude. Publish: Michael L3.

## Discord paste

```text
CH06 — The git brain
Goal — Git repo = source of truth; pull then sync into Hermes
Must include — why chat memory fails; repo contents; WSL/UNC pattern; sync loop; no secrets in git
Handoff — Claude long prose; L3 publish
Fill Goal / Must include / CTA. No tools. No fake metrics.
```
