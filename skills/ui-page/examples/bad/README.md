# Bad examples: ui-page
- **Inline styles:** the Command Center CSP blocks inline `<style>` and `style=""`; a dead `labDecorHtml` inline style shipped and silently did nothing. Line 4.
- **Folder outside the sync allowlist:** a new `control-center/` folder never reached the PC (the theme had to move to `lib/themes/`). Line 7.
- **A page that approves with a literal actor:** `actor: "michael"` passed in every real flow (722/723). Line 6.
- **A UI nobody looked at:** audit reviewers had no renderer and graded pages from source. The rule now: render it and view it. Lines 2, 3.
