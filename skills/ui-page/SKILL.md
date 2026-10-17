# Skill: ui-page
Item type `ui-page` (Command Center pages, phone-app screens, cards for Michael). Output: a page that shows real data in plain English and works on a phone.

## Steps
1. **Plain English for Michael,** no jargon, no raw ids; every card says what it means and what he should do. A plain-English card for each approval is mandatory.
2. **Real data, real states:** build the data function, test it, then the page. Show an EMPTY state and an ERROR state; look at both.
3. **Look at it:** render the page (desktop and phone width) and view the screenshots; nothing overlaps, cuts off or needs sideways scrolling; tap targets are big.
4. **Control Center rules:** CSP is `style-src 'self'`: no inline style, no `style=""`, no external fonts; CSS is a served file; draw bars as SVG; license rule for any UI library (MIT/Apache/BSD/ISC only). New files must live where the canonical sync ships them (`control-center/lib`, `public`, `server.js`).
5. **A click does what it says** and a test drives the real route; nothing the page shows is hard-coded.
6. **Never weaken an approval:** a page that approves or denies goes through the real gate path and records the session actor.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
