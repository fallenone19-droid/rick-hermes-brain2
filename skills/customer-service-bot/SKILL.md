# Skill: customer-service-bot
Item type `customer-service-bot` (income-local-cs-core). Output: a small widget a local business can embed (FAQ answers, a contact/booking form, escalation to a human), its configuration, a preview a client can open, and a quality gate. Draft only.

## Steps
1. **Usable by a client:** a preview page someone can open and try; not only a library plus JSON.
2. **Safety first:** emergencies and urgent words escalate to a human or a phone number (gas smell, carbon monoxide, flooding, chest pain for the trade at hand); the escalation list is per trade and tested.
3. **Wrong answers are worse than no answer:** an FAQ match that is not confident says "I will pass this to the team"; test the near-miss questions.
4. **The widget is tested as behaviour:** escalation fires, required form fields are enforced, messages are not stored beyond the stated policy.
5. **The quality gate reads content** (answers are non-empty and trade-correct, escalation words present, form fields valid) and FAILS a bad configuration; a test feeds it one.
6. No unsupported "AI" claim: keyword matching is described as what it is.
7. Price and profit: monthly care price versus build and support time.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
