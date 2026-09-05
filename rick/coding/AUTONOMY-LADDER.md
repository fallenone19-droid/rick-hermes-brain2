# Coding — autonomy ladder (Rick)

Goal: raise Rick from **directed executor** toward **bounded on-PC autonomy** — without stealing Cursor’s multi-file architecture job or Michael’s L3.

**Autonomy ≠ unsupervised product building.**  
It means: diagnose → propose smallest fix → wait for go → patch one file → verify honestly → stop.

---

## Levels

| Level | Name | Rick does | Still forbidden |
|-------|------|-----------|-----------------|
| **A0** | Directed | Patch exact file + change Michael named | Inventing the fix |
| **A1** | Propose | From symptom: name file, exact change, verify plan — **no edit until go** | Patching before go |
| **A2** | Diagnose | From failing output only: root cause + propose — then go → patch | Multi-file redesign |
| **A3** | Ticket | Vague-but-bounded ask → 3-line spec + one-file proposal → go → patch | Scope creep / product invent |
| **A4** | Self-verify | Runs verify himself; Michael spot-checks paste | Merge/push/secrets |
| **A5** | Two-file mechanical | Only if proposal names both files and Michael go lists both | Architecture / new modules |

**Proven so far:** A0–A5 (full ladder: directed → propose → diagnose → ticket → self-verify → two-file mechanical).  
**Next:** real bounded work under the same fences — not unsupervised architecture.

---

## Hard fences (never “autonomy”)

- Multi-file architecture / new modules → **Cursor**
- Merge, push policy, deploy, kill gateway, spend → **Michael L3**
- Secrets in chat → never
- Claude craft → only after Michael `go` / `send to Claude`
- Vault writes → Michael only

---

## A1 done-when (propose)

Rick’s reply must include:

1. **File** (one path)  
2. **What’s wrong** (one sentence)  
3. **Exact change** (what becomes what)  
4. **Verify command** + success signal  
5. **Wait** — no edit until Michael says `go`

Then after go: same patch loop as A0.

---

## Improvement loop

Failed autonomy incident → one note in `coding-training` skill + this ladder → commit → Michael pull-syncs.
