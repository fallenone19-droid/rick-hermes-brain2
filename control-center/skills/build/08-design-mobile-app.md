SKILL: DESIGN EXAMPLE — MOBILE APPLICATION (phone-first, web or Android)
See it: look_at_page {{SKILLS_DIR}}/design-gallery/mobile-app.html with device "phone", then read_file it. Read its "Why this works" panel.
What it looks like: a 390px-wide screen with safe-area padding, a greeting and avatar on top, a big balance card (gradient, one number, two small stats), four round quick-action buttons with labels, a segmented control (Week / Month / Year), a small bar chart, a transaction list (icon, two text lines, amount right), and a fixed bottom tab bar with five items and one active.
Why it works:
- Thumb zone: the things people tap most (actions, tabs) sit in the bottom half where a thumb reaches; information people read sits at the top. One hand, no stretching.
- Phones are read at arm's length, so body text is 15-17px, headings 22-28px, and nothing important is under 13px. Touch targets are 44-48px with 8px between them; a list row is 56px.
- One number is the hero (the balance); everything else is quieter. The gradient card is the only decorated surface, which makes it the focal point.
- Each list row shows at most two lines; amounts are right-aligned tabular; money in shows "+" and green, money out shows plain, so the sign is readable without colour.
- No hover-only behaviour (there is no hover on a phone). Empty state for a new user says what to do first; loading uses skeleton rows, not a spinner on a blank screen.
How to reproduce: `max-width: 430px; margin: 0 auto`; `padding-bottom: calc(72px + env(safe-area-inset-bottom))` so the tab bar never covers content; tab bar `position: fixed; bottom: 0`; quick actions `grid-template-columns: repeat(4, 1fr)`; 16px side margins; 16px radius on cards; on a wider screen the same layout stays centred rather than stretching.
