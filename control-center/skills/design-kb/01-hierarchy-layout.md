# Visual hierarchy, grouping and layout

## Visual hierarchy: one thing first
tags: hierarchy, emphasis, scanning, first impression, ui
The eye should land on the single most important element, then flow to the next, in the order the task needs. Build hierarchy with size, weight, contrast and position together: the page title or the main number is the largest and highest-contrast thing; secondary text is smaller and muted (not just smaller); the primary action is the one filled button. A screen where everything is bold is a screen where nothing is. Test: squint at the screenshot — the shapes that remain should be the ones that matter. Why it works: people scan before they read; hierarchy answers "what is this and what do I do here" in under a second.

## Gestalt grouping: proximity beats boxes
tags: grouping, proximity, similarity, spacing, cards, borders
Things that belong together sit closer to each other than to anything else. Use spacing first, then a shared background or a card, and a border only when the surface alone is not enough. A label is nearer its own field than the field above; a card's inner padding is smaller than the gap between cards. Similar things look the same (same height, radius, type), different things look different. Why it works: the brain groups by distance and likeness before it reads any text; wrong distances make correct content feel random.

## Alignment and the invisible grid
tags: alignment, grid, columns, layout, consistency
Pick a left edge and put everything on it: titles, body text, labels, the first column of a table, the card contents. Right-align numbers in columns so magnitudes compare. Use a column grid (12 columns on desktop, 4 on phone) with one gutter size, so widths are shares of the grid, not arbitrary pixels. Misalignment of 2–4px reads as sloppiness even when nobody can say why. Why it works: aligned edges create lines the eye follows for free; every broken line costs attention.

## Contrast and emphasis budget
tags: contrast, emphasis, colour, accent, attention
Spend emphasis like money: one accent colour for primary actions and the key highlight; semantic colours (green/amber/red) only for meaning (status, trend); everything else neutral. Muted text (about 60% of the foreground) for secondary information. Never emphasise with more than two devices at once (bold + colour is enough; bold + colour + size + underline is shouting). Why it works: emphasis is relative; a page with ten highlighted things has none.

## Whitespace is a material
tags: whitespace, spacing, breathing room, density, padding
Empty space is not wasted space: it separates groups, frames the important thing and sets the tone (generous = calm consumer app; tight = dense pro tool). Keep padding consistent within a kind of container (every card the same inner padding) and increase spacing with hierarchy: 4–8px inside a component, 16px between related components, 24–32px between sections, 48px+ between page regions. Why it works: spacing is the first thing a user perceives and the last thing a builder checks.

## Page layout templates
tags: layout, template, app shell, sidebar, centered, split, structure
Most screens are one of four templates. App shell: fixed left nav (220–260px) + top bar + scrolling content, for tools people live in. Top bar + content: for sites and phones, nav collapses into a bar. Centered column (max 640–720px): reading, forms, sign-in, settings. Split / list-detail: a list (320–380px) and a detail pane, for mail, CRM records, chats. Pick the template before choosing any component; mixing templates on one screen confuses the mental map. Why it works: users already know these shapes; a familiar frame makes new content legible.

## Max widths and line measure
tags: max-width, readability, wide screens, line length
Content should not stretch forever on wide screens: body text at 60–75 characters per line (about 640–720px), forms at 480–560px, dashboards up to about 1400px then centered. Full-width tables are fine; full-width paragraphs are not. Why it works: long lines make the eye lose the return path to the next line; narrow forms keep label, field and button in one glance.

## Radius, borders and shadows
tags: radius, border, shadow, elevation, surface, cards
Choose one corner radius for components (6–10px) and a larger one for containers (12–16px); keep buttons and inputs on the same radius. On light themes a 1px border at about 8–12% black plus a very soft shadow reads as a card; on dark themes use stepped surfaces (background darkest, card lighter, hover lighter again) with a 1px border at about 8% white instead of shadows. Shadows signal elevation (menus, dialogs), not decoration. Why it works: consistent radii and surfaces make unrelated components feel like one family.
