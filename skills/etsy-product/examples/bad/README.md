# Bad examples: etsy-product
## PR 606 (grade F)
- The listings said "Included: 2 PDF files", "PNG/PDF", "CSV/XLSX" but none of those files existed. The trademark scan was marked "Completed" yet the sample said "Scan date (fixture)". Fonts were "system-safe placeholders". The buyer review stayed PENDING on all three. The provenance table said "layout by shop owner" for files that did not exist. A second Etsy tree was added beside 608's (two sources of truth). Lines 1, 3, 4, 6, 7.
## PR 608 (grade F)
- Every product was a stub: the format said printable_pdf but the file was .md; "export to PDF after approval". No quality gate checked content, size or format, so a placeholder passed; the tests asserted only constants from a hand-mirrored copy. (The publish block and OFF flags were real and good.) Lines 2, 3, 8.
## PR 698 (Inspector C, fixed in 705)
- Listings promised an XLSX and 300 DPI PNGs that did not exist, the builder was not wired in and the bars were too thin. Fixed in 705 and then passed. Lines 1, 8.
