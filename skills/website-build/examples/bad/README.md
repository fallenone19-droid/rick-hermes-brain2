# Bad examples: website-build
- **PR 584 (replacement-site demos):** one template page with a name, three blurbs, a hex palette and a fake phone; no images, real copy, hours or map; all three previews the same CSS; an unproven "Licensed" claim; a test called "rejects empty prospects" that did not test rejection. Lines 2, 3, 6.
- **Inline styles blocked by the Command Center CSP** shipped and silently did nothing (internal pages). Line 4.
- **A page that is right in code and wrong on screen:** the live page was never opened at 390 px, so a hero image ran off the edge and a button was under 44 px. Open it and look (MUST 3).
- **A Lighthouse number with no report:** "performance 95" in the PR text, no file; the real report showed 71 because a 3 MB hero image was not resized (A 10).
- **Lorem ipsum or a made-up testimonial left in:** an automatic FAIL from the inspection rubric; every claim must be true or confirmed (MUST 2).
- **One-off styling everywhere:** twelve slightly different greys and three button styles because there was no design system (A 9).
