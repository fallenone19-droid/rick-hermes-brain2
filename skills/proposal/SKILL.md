# Skill: proposal
Item type `proposal` (per-prospect proposal, pricing test, outreach batch). Output: a proposal draft per prospect and an outreach batch for Michael's approval. **Rick never sends; Michael sends manually.** Real prospect details stay in the private folder.

## Steps
1. **Prices come from the vault** (`websites.md` 2B: Starter, Plus, Redesign, Care) and the proposal cites the section; a price not in the vault is labelled provisional.
2. **The proposal is about THEM:** their site's real problems (from the research), what the replacement fixes, the package, the price, what happens next. No generic template filler.
3. **The batch is approvable:** real recipient name, real sender identity and physical address, real opt-out line, the demo link; placeholders like "[Owner name, fill before send]" mean it is NOT ready and the batch says so.
4. **CAN-SPAM self-check reads the content,** not only that a field is non-empty: it must FAIL a placeholder sender or recipient. Test it with the placeholders.
5. **Do-not-contact list checked** (`local-business-do-not-contact.csv`) for every recipient.
6. **Profit thinking:** package price minus the cost to build and support; the pricing test shows what a founding discount does to the margin.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
