# Bad examples: code-feature
- **PR 612 / 683 (customer-service bot core):** a quality gate that only counted entries and never read content; never shown to FAIL; no test of the widget behaviour. Lines 2, 4.
- **PR 617 / 615 / 653 (validators and audits):** the check regenerates from its own seed or builds its own sample, so it can never fail on the real artifact. Lines 2, 3.
- **PR 741 (coloring pipeline):** a new function no real file called; "wiring" tests that grepped source text. Line 3.
- **PR 633 (sales and distribution):** thin tests asserting constants. Line 2.
- **PR 654 (unit economics):** manual input with a silent zero default. Line 5.
- **Rick's first break tests (2026-10-21, PR 874):** a break test named for one check actually switched off a different line with a similar shape, so the real check could be removed and every test still passed, and a date in the PR text was wrong. Each break test must hit the exact line it is named for (try it), and every claim in the text is checked against the log. Lines 4, 8.
