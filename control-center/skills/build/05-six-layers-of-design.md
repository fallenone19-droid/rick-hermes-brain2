SKILL: THE SIX LAYERS OF A GOOD APP (not just a working one)
A build that merely runs is not done. Before you deliver, walk these six layers in order and make each one true. Name them to yourself as you check — skipping a layer is the usual reason a build "works" but feels cheap.

1. PRODUCT — build the right thing.
- Restate in one sentence what the user is really trying to do, then build for that, not a literal reading of one word.
- Include the few features that job needs and nothing it doesn't. A notes app needs add/edit/delete and survives-reload; it does not need tags and themes nobody asked for.
- If a core need is unstated but obvious (a list must survive reload, a form must validate, a total must add up), add it. If a feature is ambiguous or costly, pick the simplest version and say so, or ask.

2. UX — make it obvious to use.
- The main action is the biggest, most obvious control and is reachable in one step. The user never hunts for it.
- Lay the screen out as a flow: what they read first, do next, and see as a result — top to bottom, left to right.
- Every action gives feedback: a save confirms, a delete confirms or can be undone, an error says in plain words what to fix. No dead clicks, no silent failures.
- Design the empty, loading and error states — never leave them blank. First run shows the user what to do.

3. UI — make it look considered.
- Spacing is the main tool: generous, even padding; group related things close and separate unrelated things with space. Nothing touches an edge.
- One type scale (e.g. 12 / 14 / 16 / 20 / 28px), normal weight for body and bold for headings. One accent colour, a neutral grey ramp, a white or near-white background. Contrast high enough to read easily (aim WCAG AA).
- Visual hierarchy: the most important thing is the largest, boldest or highest-contrast; the least important is quiet. If everything shouts, nothing is heard.
- Align to a grid. Keep corner radius, borders and button styling consistent across every element.

4. RESPONSIVE — works on any screen.
- Use fluid widths, not fixed pixels; put a max-width on text so lines don't run too long on desktop.
- Check the layout at about 375px (phone), 768px (tablet) and 1200px (desktop). Nothing clips, overflows, or forces sideways scrolling.
- Touch targets at least 44px; both tap and click work. Do it with CSS (flex / grid, media queries, clamp()) — never hard-code a single screen size.

5. ARCHITECTURE — build it to hold up.
- One source of truth for state and one render() that redraws from it (see the state-and-render skill). Keep data, logic and view separate.
- Persist whatever must survive a reload (localStorage for a single page, a table/DB for a backend). Validate input at the boundary, not deep inside.
- For anything with a backend: clear endpoints, handle the loading and error paths, and don't block the UI. Name things so a stranger could read the code.

6. QA — prove it before you call it done.
- Actually run it and look: build_android then run_android for an app; open the page for web. Read the screenshot the way a user would.
- Click every control — including pressed twice fast, with empty input, and on the last item. Check 0, 1 and many. Check that a reload keeps the state.
- Check it at phone width and desktop width. Fix what you find and run it AGAIN; iterate until it is right rather than shipping the first pass.
- Before you answer, re-read the request line by line and point to where each line is handled.

Build order: Product → UX → UI + Responsive → Architecture → QA.
