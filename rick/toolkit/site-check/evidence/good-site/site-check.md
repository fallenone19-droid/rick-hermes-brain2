# Site check: A-ready

| Line | Result | Evidence |
|---|---|---|
| MUST 1 | REVIEW | first page headings: index.html: "Leaking tap or blocked drain? We fix it today."; contact.html: "Get a free quote" |
| MUST 2 | PASS | 2 page(s), no placeholder text, the home page has at least 120 words and every other page at least 40 |
| MUST 3 | PASS | 2 phone and 2 desktop screenshot(s) saved; no sideways scroll; smallest text 16px; no control under 44px |
| MUST 4 | PASS | 2 page(s): titles, descriptions, one h1, lang, viewport, alt text, labels, links and images all fine; no console errors or failed requests; contrast measured by Lighthouse; the form submitted and landed on a working page |
| MUST 5 | PASS | no form posts to another site and no payment script is loaded |
| A 7 | PASS | 4 run(s); lowest score 100; heaviest page 4 kB |
| A 8 | REVIEW | not something a tool can judge: the Inspector reads the pull request's pricing and comparison |

## Lighthouse

| Page | View | Performance | Accessibility | Best practices | SEO | Weight | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|---|---|
| index.html | mobile | 100 | 100 | 100 | 100 | 4 kB | 902 ms | 0 | 0 ms |
| index.html | desktop | 100 | 100 | 100 | 100 | 4 kB | 243 ms | 0 | 0 ms |
| contact.html | mobile | 100 | 100 | 100 | 100 | 3 kB | 752 ms | 0 | 0 ms |
| contact.html | desktop | 100 | 100 | 100 | 100 | 3 kB | 203 ms | 0 | 0 ms |

## Screenshots

- index.html at 390px: rick/toolkit/site-check/evidence/good-site/screens/index-html-390.png
- index.html at 1280px: rick/toolkit/site-check/evidence/good-site/screens/index-html-1280.png
- contact.html at 390px: rick/toolkit/site-check/evidence/good-site/screens/contact-html-390.png
- contact.html at 1280px: rick/toolkit/site-check/evidence/good-site/screens/contact-html-1280.png

## Pages

- index.html: "Harbor Plumbing Co. - Same-day plumbers in Springfield" (139 words, 1 images, 4 links)
- contact.html: "Contact Harbor Plumbing Co. - Get a free quote" (90 words, 0 images, 3 links)
