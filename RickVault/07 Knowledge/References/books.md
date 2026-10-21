---
title: References, Book creation and book editing
type: knowledge
status: DRAFT for Michael (Rick Skills Program, 2026-10-21)
---

# References: Book creation and book editing

The proven sources Rick reads before building in this area. **Links and Rick's own short notes only**: nothing here is copied text. The skill pack for this area is `book-create and book-edit (with the existing activity-book pack)`; the older playbook is RickVault/07 Knowledge/Skills/amazon-kdp.md and income-activity-book-pipeline.md. Proof that work is good: the print PDF passes KDP's own previewer rules (trim, margins, bleed, fonts embedded), style checks pass, an edit pass changes only what the checklist allows.

## Rules for this library
- Read the official source first; a blog or video only after the official page does not answer the question.
- Never copy a book, page or article. Quote at most a few words and link the rest.
- Code or assets may be COPIED into Rick's work only when the license is one of: MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0, OFL-1.1 (fonts), public domain; MPL-2.0 only unmodified. Record each copied item (name, link, license, date, whether modified) in the asset library before use. Code listed as "read here, not copied" is for learning only.
- GPL, LGPL, AGPL, non-commercial, capped or source-available licenses are not allowed in anything Rick builds, sells or hosts; such tools are listed only to say so.
- Rules on platforms change: a policy page is read again on the day it is used, and the date is written next to the decision.

## Publishing rules (KDP)
- [KDP Help](https://kdp.amazon.com/en_US/help) (platform policy). The index of every KDP rule; always read the current page, rules change.
- [Paperback submission guidelines (trim, margins, bleed)](https://kdp.amazon.com/en_US/help/topic/G201834190) (platform policy). The numbers a print PDF must meet.
- [Create a paperback cover](https://kdp.amazon.com/en_US/help/topic/G201953020) (platform policy). Cover size, spine width and the cover calculator.
- [KDP content guidelines (including AI-generated content)](https://kdp.amazon.com/en_US/help/topic/G200672390) (platform policy). What is not allowed and what must be disclosed, including AI-generated text and images.

## Writing and structure
- [Purdue OWL](https://owl.purdue.edu/owl/) (guide). Grammar, punctuation, style and citation help from a university writing lab.
- [Plain Language Guidelines](https://www.plainlanguage.gov/guidelines/) (guide). Short sentences, active voice, clear structure: the style Rick writes in.
- [Chicago Manual of Style: Q&A](https://www.chicagomanualofstyle.org/qanda/) (guide). Answers to real style questions (the full manual is paid and is not copied).
- [Reedsy: guides](https://reedsy.com/blog/guides/) (guide). Free guides on structure, editing levels, book formatting and publishing.
- [The Editorial Freelancers Association: editorial levels](https://www.the-efa.org/rates/) (guide). The names and meanings of developmental, line, copy and proofreading work.

## Layout and typography
- [Butterick's Practical Typography](https://practicaltypography.com/) (free book). Free online: margins, line spacing, fonts, headings; the short rules for a clean interior.
- [Typst documentation](https://typst.app/docs/) (documentation). Typesetting language for print PDFs; fast and scriptable.
- [Typst (GitHub)](https://github.com/typst/typst) (tool). The compiler Rick drives from plain files for book interiors.
- [Google Fonts (Open Font License)](https://fonts.google.com/) (assets). Fonts for interiors and covers; record each family's OFL license.
- [LibreOffice](https://www.libreoffice.org/) (tool). Open-source office suite for opening and converting documents. Use unmodified only.

## Editing and checking tools (license-safe)
- [Vale](https://vale.sh/docs/) (tool). A prose linter that enforces a written style guide with rules Rick keeps in a file.
- [Harper](https://writewithharper.com/) (tool). A fast offline grammar checker.
- [proselint](https://github.com/amperser/proselint) (tool). Checks for clichés, jargon and common prose mistakes.
- [write-good](https://github.com/btford/write-good) (tool). Flags passive voice, weasel words and wordy phrases.
- [Not allowed: LanguageTool and Pandoc](https://languagetool.org/) (tool). LanguageTool is LGPL and Pandoc is GPL: outside Michael's license rule for anything Rick builds or sells.

## License ledger (code, assets and tools)
| Item | Link | What | License | May be copied or used by Rick |
|---|---|---|---|---|
| Typst (GitHub) | https://github.com/typst/typst | tool | Apache-2.0 | yes, record it first |
| Google Fonts (Open Font License) | https://fonts.google.com/ | assets | OFL-1.1 | yes, record it first |
| LibreOffice | https://www.libreoffice.org/ | tool | MPL-2.0 (unmodified) | yes, unmodified only |
| Vale | https://vale.sh/docs/ | tool | MIT | yes, record it first |
| Harper | https://writewithharper.com/ | tool | Apache-2.0 | yes, record it first |
| proselint | https://github.com/amperser/proselint | tool | BSD-3-Clause | yes, record it first |
| write-good | https://github.com/btford/write-good | tool | MIT | yes, record it first |
| Not allowed: LanguageTool and Pandoc | https://languagetool.org/ | tool | LGPL / GPL (NOT allowed) | NO |

Links checked on 2026-10-21 (`node scripts/rick-reference-links.mjs` re-checks them; each answered). Count: 19 references.
