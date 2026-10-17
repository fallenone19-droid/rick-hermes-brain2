# Skill: kids-game
Item type `kids-game` (the reskinnable offline kids puzzle template and games built on it). Output: playable games (match, slide, memory, shape sort), a parent gate, compliance and monetization docs. No ads, no data collection by default. Draft only; app-store publishing is a RED gate.

## Steps
1. **Compliance is enforced, not described:** no ads and no network calls by default, and the enforcement works against the real bypasses (protocol-relative `//host`, images, scripts, WebSocket, sendBeacon), not only `fetch`.
2. **Gameplay is tested:** match pairs, the sliding puzzle stays solvable (parity), memory flow, a win state; run by a test, not only a manual video.
3. **The parent gate works as a gate:** a test shows a child path is blocked and the gate answer unlocks; the unlock path is exercised by default.
4. **Ads policy has a real check,** not a regex that `ADS_ENABLED=!0` slips past.
5. **Age-appropriate:** big targets, no reading needed for the youngest, no dark patterns.
6. **Money:** price or one-time unlock, store fee, profit per sale; honest about mock unlock.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
