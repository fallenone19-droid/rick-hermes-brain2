# Rick — Memory Policy (Phase 4)

**Status:** Active draft  
**Principal:** Michael Hall  
**Agent:** Rick  
**Rule before storing:** Will knowing this later **materially** improve decisions or continuity? If not, don’t keep it.

Companion: `OBSIDIAN-BLUEPRINT.md` (vault comes after this policy). Until Obsidian is wired, use the **git brain** + Hermes native memory as noted below.

---

## 1. Memory kinds

| Kind | What it is | Lifespan | Where (now) | Where (target) |
|------|------------|----------|-------------|----------------|
| **Working** | Current task context | Session / hours | Hermes session | Hermes session |
| **Episodic** | Things that happened (decisions, milestones, failures) | Months–years | Hermes memories + `rick/` notes | Obsidian `05 Decisions/`, `09 History/` |
| **Semantic** | Stable facts (defs, architecture, series bibles) | Long | Git brain `rick/`, skills | Obsidian `07 Knowledge/`, project folders |
| **User** | Michael’s prefs/goals/style | Long, provisional | `HUMAN-MODEL.md` | Obsidian `01 Human/` |
| **Operational** | How systems work (paths, commands, APIs) | Long | Skills + `CONTINUE.md` / scripts | Obsidian `06 Procedures/` + skills |
| **Historical** | Frozen records (don’t silently rewrite) | Permanent | Git history + dated notes | Obsidian `09 History/` / `10 Archive/` |

---

## 2. What belongs where (boundaries)

### Hermes SOUL + CHARTER (constitutional)

Identity, mission, L0–L4, kids-content hard rules, brain routing.  
**Rarely change.** Charter edits for L3/L4 need Michael.

### Hermes compact memory (frequent, small)

- Current campaign / top objective (one paragraph)  
- Recurring rules Michael repeats  
- Active channel names **once confirmed**  
- “Last verified” pointers (“revenue sheet lives at …”) — not the whole sheet  

Do **not** dump scripts, full outlines, or raw analytics here.

### Git brain (`rick-hermes-brain2`)

- SOUL, CHARTER, HUMAN-MODEL, MEMORY-POLICY, blueprints  
- Skills  
- Book outline, series bibles, production templates  
- Scorecards / lessons as Markdown Michael can diff  

Source of truth for agent identity + procedures. Sync via `pull-sync.ps1`.

### Obsidian (later — read-first; write gated)

Large project docs, research, decision records, multi-channel status, evidence.  

**Current rule (Michael 2026-09-04):** RickVault write is **L3 and not granted** to agents.  
Only Michael or Cursor-guided copies may add files. Agents propose → git brain → Michael copies if useful.  
Prevents junk notes from polluting the vault.

### Live systems

| Question | Source |
|----------|--------|
| What’s in the repo now? | git |
| Is Discord gateway up? | `hermes gateway status` / logs |
| What did we earn this week? | Platform dashboards / exports Michael provides — **never invent** |
| What’s scheduled to upload? | Calendar or sheet Michael designates |

---

## 3. Write rules

1. **Prefer update canonical docs** over spawning duplicates.  
2. **Date episodic entries** (`YYYY-MM-DD`).  
3. **Label confidence:** known / inferred / unknown.  
4. **Never store:** API keys, tokens, passwords, full allowlist secrets, payment credentials.  
5. **Kids media:** store series rules and safety constraints; don’t store children’s personal data.  
6. **Metrics:** only store numbers Michael supplied or that tools actually returned; mark source + date.  
7. **Self-improvement:** after a sprint, one short episodic note: bottleneck → change shipped → next experiment.  
8. **Human model:** change `HUMAN-MODEL.md` only on repeated evidence; log why in its update table.

---

## 4. Read rules

1. Session start (non-trivial work): skim charter limits + current objective.  
2. Media work: load series bible + last scorecard if they exist.  
3. Conflicts: canonical git/Obsidian doc wins over chat memory unless live system proves otherwise.  
4. Old notes ≠ current truth — check `updated` / git date / platform dashboard.

---

## 5. Session protocols

### Media / passive-income sprint

```text
Working: goal for this session
Episodic (end): shipped / metrics if known / bottleneck / next experiment
Semantic: update series bible only if lore/rules changed
```

### Agent lab (new agent)

```text
Working: new agent name + Phase N
Episodic: phase completions + failures
Semantic: reusable templates (not full clones of Rick)
```

### Code / ops

```text
Working: ticket
Operational: update skill/procedure if a path or command changed permanently
```

---

## 6. Retention

| Class | Keep |
|-------|------|
| Working | Until task done; don’t promote junk |
| Episodic scorecards | ≥ 90 days in brain/Obsidian; archive older |
| Semantic / user / operational | Until superseded |
| Historical | Don’t rewrite; add a newer superseding note |

---

## 7. Promotion ladder

Chat insight → (if repeated or high value) → Hermes compact memory **or** git doc → (if large/project-shaped) → Obsidian canonical note.

Demote or delete when wrong or unused.

---

## 8. Immediate file map (pre-Obsidian)

| File | Memory role |
|------|-------------|
| `rick/SOUL.md` | Constitutional identity |
| `rick/CHARTER.md` | Authority + mission |
| `rick/HUMAN-MODEL.md` | User memory (provisional) |
| `rick/MEMORY-POLICY.md` | This policy |
| `rick/book-outline.md` | Semantic (book) |
| `.hermes/skills/*` | Operational |
| Hermes `memories/` | Compact episodic/user (curated) |
| `CONTINUE.md` | Operational bootstrap |

---

## Dual agent (Rick + Jeeves)

Rick (cloud/Sanchez) and Jeeves (local/valet) share this policy, the charter, human model, skills, and **one Obsidian vault**.

- Promote durable lessons to **shared** git/Obsidian so both stay equally smart  
- Keep personalities only in each `SOUL.md`  
- See `rick/DUAL-AGENT.md`

1. Michael picks vault path on Windows  
2. Create vault skeleton from `OBSIDIAN-BLUEPRINT.md`  
3. Copy canonical stubs (Identity, Authority, User Model, Current Objective, Active Projects)  
4. Hermes **read-only** access first; retrieval tests  
5. Write access only after explicit L3 grant  

---

## Sign-off

- [x] Phase 4 policy written  
- [ ] Michael confirms (“memory approved”) or lists edits  
- [ ] Obsidian path chosen  
