# Skill: book-edit
Item type `book-edit` (improving a manuscript or a book's text, for Michael's books or for a client). It sits beside `book-create`. Output: an edited manuscript with a change report, done at exactly the level asked: developmental, line editing, copyediting or proofreading. Each level has its own checklist and its own limits; an editor who does more than the level allows has done the job wrong.

## Steps that produce an A
1. **Agree the level in writing before touching the text:** developmental (structure, argument, pacing, what is missing), line editing (clarity, rhythm, tone, word choice), copyediting (grammar, spelling, punctuation, consistency, facts to check) or proofreading (typos and layout errors in the final text only).
2. **Make the style sheet first:** spelling variant, serial comma, numbers, capitalisation, hyphenation, names and terms; for a book with a house style keep it in a Vale rules file so it can be checked by a tool.
3. **Developmental pass:** read the whole manuscript, then write a report (not edits): the promise of the book, whether each chapter serves it, gaps, repetition, the order, the opening and the ending, with page or chapter references and a suggested fix for each point.
4. **Line edit:** change sentences for clarity and rhythm while keeping the author's voice; every change is tracked (before and after) and has a reason code (clarity, wordiness, passive, repetition, tone).
5. **Copyedit:** fix grammar, spelling, punctuation and consistency against the style sheet; list every fact, date, name and quotation that must be checked, with the source to check; never change meaning silently.
6. **Proofread:** only errors that are definitely wrong (typos, doubled words, broken numbering, wrong page references, layout slips); no rewriting at all.
7. **Run the tools, then read:** Vale with the style sheet, a spelling and grammar check (Harper), and proselint for clichés; then read the result with your own eyes. A tool finds candidates; the editor decides.
8. **Deliver a change report:** counts by type, the ten most important changes, open questions for the author, and the facts still to verify. The tracked changes can be accepted or rejected one by one.
9. **Never invent:** no new facts, quotations or references; a gap is a question to the author, not a sentence you add. Do not copy text from other books to fill it.
10. **Draft only:** the edited file goes back to the author for approval; nothing is published or sent.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Read the reference library first:** `RickVault/07 Knowledge/References/books.md` (links and short notes only; official sources before blogs). Copy code or assets only with an allowed license, recorded in the asset library first.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (the page in a browser, the PDF pages, the video frames, the running app) and look at at least 3 pieces of it; verify from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test or check fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
