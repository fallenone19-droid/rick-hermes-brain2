SKILL: DESIGN EXAMPLE — AI COMMAND CENTER (agents, jobs, servers; the kind of app Michael runs)
See it: look_at_page {{SKILLS_DIR}}/design-gallery/ai-command-center.html (desktop, then phone), then read_file it. Read its "Why this works" panel.
What it looks like: a slim dark header with the product name and a live dot, a status strip of four numbers (agents running, jobs today, errors, success rate), then three columns: a live activity feed (left), a throughput chart over running jobs with progress bars and Stop / Inspect buttons (centre), and a right rail with GPU/VRAM, model name and server health. Light neutral surfaces, monospace only for logs and ids.
Why it works:
- An operator needs STATE at a glance and CONTROL right next to it. Every running job shows its name, elapsed time, a progress bar and its own Stop and Inspect buttons on the same row — never a separate "manage" page.
- "Live" is visible: a pulsing dot on the header, a relative time ("12s ago") that updates, newest log lines at the bottom with autoscroll. If nothing moves for a while, the UI says so instead of looking frozen.
- Red is reserved for failures and Stop; green for healthy; everything else is grey. So a glance across the screen finds the one red thing.
- Logs are monospace, 12-13px, in a fixed-height scroll region with a copy button — a long log never pushes the controls off screen.
- No modals: details open in the right rail or inline, so the live feed is never hidden behind a dialog.
How to reproduce: `grid-template-columns: 280px 1fr 300px` collapsing to one column under 1000px (rail first, then jobs, then feed); progress bars 6px tall with the percent as text beside them; the pulse is a CSS keyframe on a 8px dot; numbers in the strip 24px/600 tabular; header 48px; a danger button is outlined red, not filled, until hovered.
