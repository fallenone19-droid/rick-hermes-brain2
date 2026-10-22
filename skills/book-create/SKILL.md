# Skill: book-create
Item type `book-create` (a book Michael may sell: an activity or puzzle book, a short guide, a journal, a children's book; text or images made by Rick). It sits beside `activity-book` (read it too; it holds the puzzle-specific rules). Output: a print-ready interior PDF and cover, and the checks that prove they meet KDP's rules. Nothing is published.

## Steps that produce an A
1. **Name the reader, the promise and the price** before any page: who buys this, what it does for them, what comparable books sell for, and the cost to make (profit per sale after KDP's print cost and share).
2. **Outline first:** the structure on one page (sections, page counts, what each page does). Read three top books in the niche and write what they do that this one must match or beat.
3. **Real content:** write or generate every page for real; no placeholder text or filler. AI-written text and images are allowed only with the disclosure KDP requires; record which parts were AI-made. Facts are checked against a source.
4. **Lay out the interior in Typst (or another allowed tool) from plain files:** one trim size chosen from KDP's list, margins and gutter from KDP's table for the page count, bleed only where images touch the edge, fonts with an allowed license and embedded, consistent headings and page numbers, no widows or orphans on the first page of a section.
5. **Make the cover to the cover calculator's numbers:** front, spine and back at the right size for the page count and paper; barcode area clear; the cover looks right as a small thumbnail.
6. **Run the preflight yourself:** a script reads the PDF and prints the trim size, page count (even, within KDP's limits), fonts and whether each is embedded, image resolution (300 dpi for print) and the measured margins; every number is compared with KDP's rule and a FAIL stops the job.
7. **Open the real PDF and read it:** look at the first page, a middle page, the last page and one image page at full size; check page order, numbers, cut-off text and image quality.
8. **Metadata and rules:** title, subtitle, series, keywords, categories, description and the AI-content answers, each written from what the book really is; nothing copied from another book; trademarks checked; no claim that cannot be backed.
9. **License ledger:** every font, image, icon and template used is recorded with its license (MIT, Apache, BSD, ISC, CC0, OFL for fonts); no GPL, non-commercial or unknown license.
10. **Draft only:** nothing is uploaded to KDP, no ISBN is bought, no account is used; the PR says where Michael's approval is needed.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Read the reference library first:** `RickVault/07 Knowledge/References/books.md` (links and short notes only; official sources before blogs). Copy code or assets only with an allowed license, recorded in the asset library first.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (the page in a browser, the PDF pages, the video frames, the running app) and look at at least 3 pieces of it; verify from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test or check fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
