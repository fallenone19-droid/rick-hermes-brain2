# Rick skill packs

A pack is what a worker must have in front of it before it builds one TYPE of thing, so it does not start blank and does not invent its own quality bar.

```
skills/
  index.json              item type -> its pack, status, and how to recognise the type
  <type>/SKILL.md         the steps that produce an A
  <type>/RUBRIC.md        short, checkable lines; each is MUST (needed for B) or A (needed for A)
  <type>/examples/gold/   the best real output so far, with why it is (or is not yet) an A
  <type>/examples/bad/    Rick's real misses, with the exact reason each failed
```

Grades from the rubric: **B** = every MUST line passes with evidence. **A** = every line passes AND the work matches the gold example. Raising the bar from B to A later is a switch in `index.json` (`passMark`), not a rewrite.

Rules (Skill Packs Plan, 2026-10-17):
1. **No pack, no job.** A job whose item type has no pack here stops and asks Michael or Claude Code for a rubric first. It never invents its own bar in the same run.
2. The Inspector scores EVERY rubric line (pass, or the exact miss). The worker never grades itself.
3. Below the bar: do not ship, write the miss to memory, requeue ONCE with the note. Second fail: stop, keep the skill update, tell Michael.
4. The third time the same miss appears it becomes a RUBRIC line and a bad example here.

Status of the packs is in `index.json`. `activity-book` is the first (reviewed by Michael); `loop-fix` and `security-fix` are the core machinery manuals, in draft, and are written first because loop and security work runs on Claude and must start from the hidden rules. The remaining packs follow.
