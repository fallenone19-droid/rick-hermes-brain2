---
title: References, Website design and build
type: knowledge
status: DRAFT for Michael (Rick Skills Program, 2026-10-21)
---

# References: Website design and build

The proven sources Rick reads before building in this area. **Links and Rick's own short notes only**: nothing here is copied text. The skill pack for this area is `website-build`; the older playbook is RickVault/07 Knowledge/Skills/websites.md and local-business.md. Proof that work is good: Lighthouse 90+ on performance, accessibility, best practices and SEO; phone and desktop screenshots match the design.

## Rules for this library
- Read the official source first; a blog or video only after the official page does not answer the question.
- Never copy a book, page or article. Quote at most a few words and link the rest.
- Code or assets may be COPIED into Rick's work only when the license is one of: MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0, OFL-1.1 (fonts), public domain; MPL-2.0 only unmodified. Record each copied item (name, link, license, date, whether modified) in the asset library before use. Code listed as "read here, not copied" is for learning only.
- GPL, LGPL, AGPL, non-commercial, capped or source-available licenses are not allowed in anything Rick builds, sells or hosts; such tools are listed only to say so.
- Rules on platforms change: a policy page is read again on the day it is used, and the date is written next to the decision.

## Core web platform
- [MDN: Learn web development](https://developer.mozilla.org/en-US/docs/Learn_web_development) (documentation). Structured path through HTML, CSS and JavaScript from the source of truth for browsers.
- [MDN: HTML reference](https://developer.mozilla.org/en-US/docs/Web/HTML) (documentation). Every element and attribute with browser support.
- [MDN: CSS reference](https://developer.mozilla.org/en-US/docs/Web/CSS) (documentation). Layout (grid, flexbox), custom properties, container queries.
- [HTML Living Standard](https://html.spec.whatwg.org/) (documentation). The specification itself; look here when MDN is unclear.
- [web.dev Learn](https://web.dev/learn) (guide). Google's free courses: HTML, CSS, responsive design, forms, accessibility, performance.

## Performance, search and quality
- [Core Web Vitals](https://web.dev/articles/vitals) (guide). LCP, INP and CLS: what they measure and the thresholds that count as good.
- [Lighthouse overview](https://developer.chrome.com/docs/lighthouse/overview) (documentation). What each Lighthouse score measures and how to improve it.
- [Google Search Essentials](https://developers.google.com/search/docs/essentials) (platform policy). What a site needs to be found and not penalised.
- [Google: SEO starter guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) (guide). Titles, descriptions, headings, links, structured data in plain steps.
- [schema.org: getting started](https://schema.org/docs/gs.html) (documentation). Structured data for a local business, product or FAQ.
- [The Open Graph protocol](https://ogp.me/) (documentation). The tags that make a shared link look right.

## Accessibility
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (platform policy). The standard; Rick's target is level AA.
- [How to Meet WCAG (Quick Reference)](https://www.w3.org/WAI/WCAG22/quickref/) (guide). The same standard as a filterable checklist.
- [WAI-ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/) (guide). How to build menus, dialogs, tabs and forms that work with a keyboard and a screen reader.
- [WebAIM: contrast checker](https://webaim.org/resources/contrastchecker/) (tool). Quick contrast check for a colour pair (a web page, link only).

## Design
- [Material Design 3](https://m3.material.io/) (guide). A complete, accessible design system: type, colour, spacing, components.
- [Nielsen Norman Group: articles](https://www.nngroup.com/articles/) (guide). Evidence-based usability findings (forms, navigation, trust, mobile).
- [Google Fonts: knowledge](https://fonts.google.com/knowledge) (guide). Choosing and pairing type, readable sizes and line length.
- [Butterick's Practical Typography](https://practicaltypography.com/) (free book). Free online: the short rules that make text look professional.
- [Open Props](https://open-props.style/) (code to read). CSS custom properties (colour, spacing, shadows) to start a design system from.
- [Google Fonts (Open Font License)](https://fonts.google.com/) (assets). Fonts are free to use in products; record the family and its OFL license per site.

## Build tools and templates (license-safe)
- [Eleventy (11ty)](https://www.11ty.dev/docs/) (tool). A simple static site generator: Rick can drive it from plain files.
- [Astro](https://docs.astro.build/) (tool). Static-first framework with islands for the few interactive parts.
- [Tailwind CSS](https://tailwindcss.com/docs) (tool). Utility CSS; useful for consistent spacing and sizes.
- [axe-core](https://github.com/dequelabs/axe-core) (tool). Automatic accessibility checks in tests. Use unmodified only.
- [Lighthouse (GitHub)](https://github.com/GoogleChrome/lighthouse) (tool). The scoring tool itself; run it from the command line in checks.
- [Playwright](https://playwright.dev/docs/intro) (tool). Phone and desktop screenshots and click-through tests.

## License ledger (code, assets and tools)
| Item | Link | What | License | May be copied or used by Rick |
|---|---|---|---|---|
| WebAIM: contrast checker | https://webaim.org/resources/contrastchecker/ | tool | Link only (no code used) | yes, record it first |
| Open Props | https://open-props.style/ | code to read | MIT | read here; copy only with the license recorded |
| Google Fonts (Open Font License) | https://fonts.google.com/ | assets | OFL-1.1 | yes, record it first |
| Eleventy (11ty) | https://www.11ty.dev/docs/ | tool | MIT | yes, record it first |
| Astro | https://docs.astro.build/ | tool | MIT | yes, record it first |
| Tailwind CSS | https://tailwindcss.com/docs | tool | MIT | yes, record it first |
| axe-core | https://github.com/dequelabs/axe-core | tool | MPL-2.0 (unmodified) | yes, unmodified only |
| Lighthouse (GitHub) | https://github.com/GoogleChrome/lighthouse | tool | Apache-2.0 | yes, record it first |
| Playwright | https://playwright.dev/docs/intro | tool | Apache-2.0 | yes, record it first |

Links checked on 2026-10-21 (`node scripts/rick-reference-links.mjs` re-checks them; each answered). Count: 27 references.
