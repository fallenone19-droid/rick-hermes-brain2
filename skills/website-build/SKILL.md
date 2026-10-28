# Skill: website-build
Item type `website-build` (Michael's main goal: websites and web apps; the SaaS niche and slice). It builds on `code-feature` (read it too). Output: a working site or app a person can open, with real content, and the proof that it works.

## Steps that produce an A
1. **Name the visitor and the one job of the page** (what a stranger should do in 10 seconds). Everything on the page serves it.
2. **Real content, real structure:** a hero with a plain promise, the sections the business needs (services or features, proof that is TRUE, pricing if known, contact), real copy not lorem ipsum, a clear call to action. No claim you cannot support.
3. **It works on a phone first:** 390 px wide: no sideways scroll, tap targets at least 44 px, text at least 16 px; then desktop.
4. **Basics a buyer would check:** page title and description, readable contrast, working links, a form that really submits (or is clearly disabled in a demo), no broken images, fast (no huge assets), HTTPS-ready, accessibility basics (labels, alt text, keyboard).
5. **For a SaaS slice:** the smallest flow that earns (sign up, one valuable action, pay); money and accounts stay behind RED gates: nothing real is charged, no account is created, no key is used until Michael approves.
6. **Test the real thing:** load the page in a browser at both widths and look at screenshots; drive the form and the main flow with a test; run a link and console-error check. The tool does this: `npm run site-check -- <site folder>` (one-time setup in `rick/toolkit/site-check/README.md`) prints `SITE_CHECK=A-ready|B-ready|FAIL` and writes `site-check.md` with the exact misses; attach that report and its screenshots to the PR.
7. **Profit thinking:** what the site or product sells for, what it costs to host and support, the margin; a Starter, Plus or Redesign package price from the vault (`websites.md` 2B) or marked provisional.

## What separates an A from a B (Rick Skills Program, 2026-10-21)
8. **Start from a design system, not from blank CSS:** a small set of tokens (colour, type scale, spacing, radius) in one file, a handful of reusable components (header, hero, section, card, form, footer) and a template per page type. Every page uses the tokens; no one-off colours or sizes. Start from the references in `RickVault/07 Knowledge/References/websites.md` (Material 3, Open Props, web.dev) and record each license.
9. **Measure, do not guess:** run Lighthouse (mobile and desktop) on every page type; the target is 90 or more in performance, accessibility, best practices and SEO, with the report saved in the PR. Fix the cause (image size, render-blocking script, missing label), do not tune around the score.
10. **Accessibility is checked by a tool and by hand:** axe-core finds no serious or critical issue; every control works with the keyboard alone; focus is visible; contrast meets WCAG 2.2 AA; every image has useful alt text or is marked decorative; headings are in order.
11. **Look at it against the design:** screenshots at 390, 768 and 1366 px next to the approved design or mockup (Playwright); differences are listed and either fixed or explained. A page that is right in the code and wrong on the screen is wrong.
12. **Search and sharing basics:** one h1, a real title and description, canonical link, structured data (schema.org) where it fits (local business, product, FAQ), Open Graph image, sitemap and robots.
13. **Speed budget:** total page weight under 1.5 MB for a normal page, images sized and in a modern format, fonts self-hosted and subset, no unused JavaScript; state the numbers.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Reference library: `RickVault/07 Knowledge/References/websites.md`. Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
