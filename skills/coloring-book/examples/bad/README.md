# Bad examples: coloring-book
## PR 735 (grade D)
- "Jungle Friends: cute animals for ages 4-8" was full of rockets, houses, stars, crowns, sailboats and trees all labelled "Color the animal": the art did not match the theme and the gate passed it. Animal pages were reused dot-to-dot outlines with grey debug spokes and a line through the shape (placeholder-grade). Landscape pages were one fixed drawing where only grass tufts moved, so about half the pages were near-duplicates. The variety check could never fail because its key included each page's unique seed. Lines 2, 4, 5.
## PR 741 (grade D)
- L-040 for the third time: `runIncomeRoadmapDraftJob` was called by no loop, doctor or worker file, only by its own smoke; the "wiring" tests grepped source text. The drawing-coverage check was inert (pooled x and y numbers; the border rectangle always gave 1.0; forcing it true failed no test). The 25-primitive bar was met by about 20 fixed shapes on every page, so a 3-circle owl on the shipped background would pass. Lines 8, 9.
Pattern: a gate that cannot fail, art nobody opened, and a function nothing calls.
