# Hermes + Obsidian Integration Blueprint

Give a Hermes agent a reliable external knowledge, memory, and working-context system.

**Purpose:** Integrate Hermes with Obsidian for continuity, grounding, research, planning, project awareness, and long-term usefulness.

Not merely: “Let the agent read Markdown files.”

Obsidian = **external knowledge environment**. Hermes = **the agent**.

---

## PHASE 0 — DEFINE WHY OBSIDIAN EXISTS

> **The agent will use Obsidian to ____________________________.**

Possible: long-term project knowledge, research/evidence, decisions, procedures, human model, project state, historical context, operational docs, lessons learned, curated knowledge base.

---

## PHASE 1 — ARCHITECTURE

| Layer | Role |
|-------|------|
| Model | Reasoning |
| Hermes Agent | Identity, mission, behavior, tools, authority, orchestration |
| Hermes Memory | Compact persistent agent memory |
| Obsidian | Structured external knowledge and durable context |
| Live systems (git, calendar, APIs) | Current operational truth |

Complement; do not duplicate everything.

---

## PHASE 2 — WHAT BELONGS WHERE

- **SOUL** — identity, mission, philosophy, authority (compact, stable)
- **Hermes memory** — frequent prefs, current objective, recurring rules
- **Obsidian** — projects, research, decisions, procedures, history, plans
- **Live systems** — git/calendar/finance when truth may have changed

---

## PHASE 3 — VAULT ARCHITECTURE (starter)

```text
Agent Vault/
├── 00 Agent/          Identity, Mission, Doctrine, Authority, Capabilities
├── 01 Human/          User Model, Preferences, Goals, Working Style
├── 02 Current State/  Current Objective, Active Projects, Open Decisions, Waiting On
├── 03 Projects/
├── 04 Research/
├── 05 Decisions/
├── 06 Procedures/
├── 07 Knowledge/
├── 08 Ideas/
├── 09 History/
└── 10 Archive/
```

---

## PHASE 4 — CANONICAL DOCUMENTS

One authoritative home for: Identity, Authority Registry, User Model, Current Objective, Active Projects.

When notes conflict: canonical wins unless newer direct evidence supersedes.

---

## PHASE 5 — KNOWLEDGE HIERARCHY

1. Constitutional / authoritative  
2. Canonical operational state  
3. Supporting knowledge  
4. Historical records  
5. Ideas / speculation  

Never treat Tier 5 as approved plan.

---

## PHASE 6 — DOCUMENT TYPES

Project Status, Decision Record, Research Note, Procedure, Idea Note, Historical Record.

---

## PHASE 7 — METADATA (minimal)

`type`, `project`, `status`, `updated`, `authority`, `owner`, `confidence`, `tags`

---

## PHASE 8 — READ ACCESS FIRST

List, search, read, follow links, retrieve project context, identify canonical docs. No write until retrieval is solid.

---

## PHASE 9–14 — RETRIEVAL TESTS, ATTRIBUTION, CONFLICTS, TEMPORAL AWARENESS, PROJECT CONTINUITY, STATUS PROTOCOL

Teach: retrieve evidence; cite origin when important; investigate contradictions; distinguish “was true” vs “is true”; reconstruct project state at session start.

### Project status template

```text
# Current State
# Completed
# In Progress
# Blocked
# Decisions
# Risks
# Next Actions
# Last Verified
```

---

## Rick-specific note

Obsidian comes **after** Rick’s charter + authority model are written. Vault path TBD on Michael’s Windows machine.
