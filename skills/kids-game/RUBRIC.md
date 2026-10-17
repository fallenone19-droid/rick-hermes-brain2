Scored line by line by the Inspector: **pass with evidence** or the **exact miss**. **B** = every MUST. **A** = every line and it matches the gold example. An automatic FAIL from `inspection-rubric.md` (placeholder content, a test that cannot fail, a bar below the buyer's, unrelated files) caps at D.
- MUST 1. All the games the task names play to a win state.
- MUST 2. A test runs the game logic (pairs, slide solvability, memory flow); not only a forbidden-string scan.
- MUST 3. The parent gate is tested both ways (blocks, then unlocks) and the paid or unlock path is exercised by the default test.
- MUST 4. No ads and no data collection: a check rejects ads and network calls including the real bypasses; a mutation (switch ads on) fails a test.
- MUST 5. COMPLIANCE, MONETIZATION and ADS_POLICY docs exist and say what the code really does (no overstating).
- MUST 6. Offline and reskinnable as claimed; only the task's files changed.
- A 7. Profit per sale shown (price, store fee).
- A 8. A child tester or an accessibility pass is recorded.
