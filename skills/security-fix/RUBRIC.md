# Rubric: security-fix

Everything in `skills/loop-fix/RUBRIC.md` applies (MUST lines 1 to 14 and 17, 18). In addition, scored line by line:

- MUST S1. The rule and the thing that must not happen are stated in the PR in one sentence each.
- MUST S2. The rule is ENFORCED by a check that rejects, at the point every path passes through (all callers listed; both JS and TS copies agree). Policy text or a document alone caps at C.
- MUST S3. Decide before act: the audit row or check happens BEFORE the state changes; if it cannot run the outcome is refusal and nothing on disk changed.
- MUST S4. The whole input is verified, not a tail or a sample (full hash chain; allow-list is the only authority; actor from the session, never a literal).
- MUST S5. Tests use the REAL entry point with the bad input (real route with a session; real files with corrupt, tampered and missing rows) and assert BOTH the refusal AND that nothing changed.
- MUST S6. Break test: the old behaviour restored in a scratch copy makes a test fail; the PR names which.
- MUST S7. No new permission; no secret read, printed, logged or stored; any scanner or redactor is wired into a real gate.
- MUST S8. External text (documents, pages, messages) is treated as data; nothing in it can change what an actor is allowed to do.
- A S9. A fire drill or smoke covers the attack so it stays proven.
- A S10. Defence in depth where cheap (for example the land path also checks the decision row exists).

Memory line: `security-fix | rule | path(s) covered | grade + failed lines | one line`.
