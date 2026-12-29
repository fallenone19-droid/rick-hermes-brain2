SKILL: DESIGN EXAMPLE — BUSINESS APPLICATION (CRM, admin, back office)
See it: look_at_page {{SKILLS_DIR}}/design-gallery/business-app.html (desktop, then phone), then read_file it. Read its "Why this works" panel.
What it looks like: light theme, page #f6f7f9 with white cards, a 240px sidebar grouped into sections (Workspace / Sales / Analytics), a breadcrumb and page title, a filter bar (date range, pipeline, search), three stat cards, a bar chart of monthly revenue, then a leads table with status pills, owner avatars and a row-actions menu, with pagination at the bottom.
Why it works:
- Business screens are dense; they stay readable through ALIGNMENT, not decoration: text columns left-aligned, numbers right-aligned in tabular figures, one 1px line between rows, no zebra stripes, 44px rows, 13px body text.
- Status is never colour alone: a pill shows a coloured dot AND the word ("Qualified", "Won", "Lost"), so it works for colour-blind users and in print.
- The sidebar groups by job to be done, so a stranger can find "Leads" without a tour. Breadcrumb + title tell the user where they are at all times.
- Forms follow one rule set: label above input, helper text below, ONE primary button bottom-right, cancel as plain text, destructive actions in red and always confirmed.
- Filters sit above the data they filter and show as removable chips when applied, so "why am I seeing only 12 rows?" is always answerable.
How to reproduce: layout `grid-template-columns: 240px 1fr`; max 7 visible table columns, hide the least important ones under 1024px and turn rows into stacked cards under 640px; sticky table header; stat cards `repeat(auto-fit, minmax(220px,1fr))`; one accent (blue) for links and the primary button; greys for everything else.
