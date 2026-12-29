SKILL: DESIGN EXAMPLE — SAAS DASHBOARD
See it before you build one: look_at_page {{SKILLS_DIR}}/design-gallery/saas-dashboard.html (desktop, then phone), then read_file it for the exact CSS. The page has a "Why this works" panel; the reasons matter more than the code.
What it looks like: dark canvas (#0f1115), 220px left nav with one highlighted item, top bar with search and ONE primary button, a greeting line, then four KPI tiles in a row (small muted label, big number, delta chip), under them a wide line chart (2/3 width) beside a "traffic sources" card (1/3), then a recent-activity table.
Why it works:
- The screen answers "how is the business doing right now?" before any scrolling: numbers first, trend second, detail last. That order IS the visual hierarchy.
- All KPI tiles share one exact size and inner layout, so the eye compares values, not boxes. Green/red appear ONLY on up/down deltas; the single accent colour (orange) is reserved for the primary button and the main chart line. Nothing else competes.
- Dark UI reads well only when contrast is stepped: text #e8eaf0 on cards #15181f on page #0f1115, 1px borders rgba(255,255,255,.06). Never pure white on pure black.
- Rhythm: 24px page padding, 16px gutters, 8px radius everywhere, 12px uppercase labels with letter-spacing, 28px/600 numbers in tabular-nums. Nothing touches an edge.
- Loading and empty states exist (skeleton bars, "no data yet" text), so a fresh account does not look broken.
How to reproduce: `grid-template-columns: 220px 1fr`; tiles `repeat(auto-fit, minmax(200px, 1fr))`; chart row `2fr 1fr`; under 900px the nav becomes a top bar and every row stacks to one column. Charts as inline SVG with a 1.5px stroke; no chart library needed.
