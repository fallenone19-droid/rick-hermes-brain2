SKILL: BRIEF FIRST, THREE CONCEPTS, THEN BUILD (for every NEW app or page)

Professional designers never build the first idea. For a new app (a folder that has no page or code yet) do this before the real build; the done check expects it and delivery is refused without it.

1. BRIEF (in the plan tool, 4 lines): who uses it · the job they are doing · what "done" looks like for them · the MUST features (cut the rest to a "later" line). Name the reference category: SaaS dashboard, business app, mobile app, AI command center, or site.

2. THREE CONCEPTS of the MAIN SCREEN only, as static mockups with real-looking sample data (no JS needed):
   <project>/concepts/a/index.html, <project>/concepts/b/index.html, <project>/concepts/c/index.html
   They must differ in a real way, not three colours: a different layout template (app shell with sidebar / top bar + content / list–detail / centered column), a different density (dense pro tool vs airy), a different palette or dark vs light. Each one complete enough to judge: title, the primary action, the key numbers or list, one realistic row set. Use the design knowledge base patterns (design_lookup "app shell", "KPI tile", "data table on a phone", "bottom tab bar").

3. LOOK at each concept: look_at_page <project>/concepts/a (desktop; phone too when the app is for a phone). Each look returns a DESIGN CHECK grade and gaps. Do not fix the concepts; they are sketches.

4. PICK: the best grade wins; on a tie, the one that fits the brief best (fewest clicks to the main job, best on the phone if that matters). Say it in one line in your answer: "Concept b won (B vs C, C): sidebar shell, dense table, light palette."

5. BUILD the real app from the winner — same layout, type, colours, components — now with the behaviour. Keep concepts/ in the project; Michael likes to see them. Then the usual: tests, look desktop + phone, fix the DESIGN CHECK gaps that are real, deliver.

WHEN A DESIGN CHECK LISTS A GAP: before editing, call design_lookup with the gap's words (e.g. "status pill", "KPI tile heights", "table on a phone") and apply that pattern instead of guessing. If the gap is wrong (the thing is already there in the code, like a 7px status dot the eyes cannot see), say so and move on; do not change working code to please the check.

Not needed for: a change to an existing app, a script or tool with no UI, a data file, or when Michael says "quick" or "just the one".
