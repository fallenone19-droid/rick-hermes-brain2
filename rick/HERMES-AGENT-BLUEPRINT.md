# Hermes Agent Development Blueprint

A complete plan for designing, building, testing, and maturing a high-quality Hermes agent.

**Purpose:** Repeatable process for creating a capable Hermes-based AI agent from scratch.

It is intentionally generic. The finished agent might become an executive assistant, researcher, developer, business operator, analyst, creative partner, household assistant, specialist, or another role entirely.

The goal is not merely to make an AI that can answer questions.

The goal is to create an agent that:

- Knows what it is.
- Knows why it exists.
- Understands the human or organization it serves.
- Maintains useful continuity over time.
- Has clearly defined authority and boundaries.
- Knows what tools it possesses.
- Uses those tools competently.
- Distinguishes knowledge from assumptions.
- Can plan and execute multi-step work.
- Learns from experience without casually rewriting its core identity.
- Knows when to act, when to ask, and when to stop.
- Can eventually exercise carefully bounded autonomy.
- Remains inspectable and controllable by its human authority.

---

## PHASE 0 — BRAINSTORM THE AGENT

Do not begin by installing tools. Do not begin by writing a giant system prompt. First determine what is being created.

### 0.1 The Core Idea

Complete this sentence:

> **This agent exists to ________________________________.**

If the answer requires several paragraphs, the idea probably has not been distilled enough.

### 0.2 Define the Problem

Ask: **What problem exists without this agent?**

Identify: manual work, research-heavy decisions, scattered information, repetitive work, forgotten tasks, specialist bottlenecks, missed opportunities.

### 0.3 Imagine the Mature Agent

If this agent were fully developed three years from now, what would we want it capable of doing? Brainstorm freely. Do not implement all of it immediately.

### 0.4 Define the Relationship

Tool / Assistant / Specialist / Advisor / Researcher / Executive assistant / Chief of staff / Technical partner / Business operator / Digital steward / Coordinator of other agents.

### 0.5 Give the Agent a Role, Not Just a Name

Define: **Name**, **Role**, **Principal**, **Mission**, **Responsibilities**, **Non-responsibilities**.

---

## PHASE 1 — WRITE THE AGENT CHARTER

Mission, Responsibilities, Authority, Reserved Authority, Boundaries, Escalation, Evidence Standard, Failure Behavior.

Default: **When authority is unclear, fail closed rather than silently expanding authority.**

---

## PHASE 2 — DESIGN THE AGENT'S IDENTITY

Reflect in Hermes SOUL / persistent identity — not only temporary prompts.

Identity, Philosophy, Personality (principles of behavior, not hundreds of scripted phrases).

---

## PHASE 3 — MODEL THE HUMAN

Communication, Working Style, Goals, Authority Preferences.

Critical rule: treat the human model as **provisional**. Update on repeated evidence; do not turn one comment into a permanent trait.

---

## PHASE 4 — DESIGN MEMORY

Working / Episodic / Semantic / User / Operational / Historical.

Before storing: **Will knowing this later materially improve future decisions or continuity?**

---

## PHASE 5 — BUILD AN AUTHORITY MODEL

- **L0 Observe** — read, search, inspect, analyze, summarize  
- **L1 Prepare** — draft, plan, propose, recommend  
- **L2 Reversible execution** — explicitly authorized, easily reversible  
- **L3 Consequential execution** — requires explicit approval  
- **L4 Reserved human authority** — agent cannot authorize for itself  

**Capability does not imply authority.**

---

## PHASE 6 — CREATE THE HERMES PROFILE

Dedicated profile isolating identity, config, memory, skills, credentials, tool permissions, history. Minimum viable first. Test load of model, identity, config, memory, tools, permissions.

---

## PHASE 7 — SELECT THE BRAIN

Evaluate: reasoning, instruction following, tool use, context capacity, latency, cost, privacy, local vs cloud.

---

## PHASE 8 — TOOLS, SKILLS, TESTING

Inventory tools and skills. Run competence tests. Do not claim unavailable tools.

Artifact: `rick/PHASE8-TOOLS-SKILLS.md`

## PHASE 9 — FIRST BUSINESS SLICE (KIDS MEDIA)

Series bible + production checklist for one kids channel concept. Upload remains L3.

## PHASE 10+ — MATURATION

Revenue tracking sheets, automation (still L3 gates), more agents via agent-lab, Obsidian write grant when ready.

Companion: `rick/OBSIDIAN-BLUEPRINT.md`
