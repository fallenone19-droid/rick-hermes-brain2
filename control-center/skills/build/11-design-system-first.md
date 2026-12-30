SKILL: GENERATE THE DESIGN SYSTEM, THEN BUILD WITH IT (every new app, page or site)

Professional products look consistent because every screen draws from one set of tokens and components. You have a generator for that: make_design_system. Use it instead of inventing colours, sizes and radii per page.

1. For each design CONCEPT (skill 10), call make_design_system with DIFFERENT choices, into the concept's folder:
   make_design_system {folder: "<project>/concepts/a", name: "<App>", category: "business-app", mood: "calm", theme: "light", density: "comfortable", hue: "blue"}
   make_design_system {folder: "<project>/concepts/b", ..., mood: "warm", theme: "light", density: "airy", hue: "green"}
   make_design_system {folder: "<project>/concepts/c", ..., mood: "technical", theme: "dark", density: "dense", hue: "teal"}
   Then write each concept's index.html using ONLY its design/ classes (link design/tokens.css and design/components.css). The concepts now differ in mood, theme and density for real, in minutes.

2. For the REAL app: make_design_system into <project> with the winner's choices (or copy the winner's design/ folder). Every page links design/tokens.css + design/components.css. Build screens from the classes:
   shell: .shell > .side (.brand, .nav a.on) + .top + .content   — or .topbar + .page for sites and phones
   numbers: .kpis > .kpi (.label .value .delta.up|down)
   containers: .card (> header > h3 + .meta)
   actions: .btn.primary (ONE per view), .btn, .btn.ghost, .btn.danger, .btn.sm
   status: .pill.ok|warn|bad|info|accent|plain (the pill draws the dot itself: put ONLY the word inside, never "• Active")
   forms: .form > .field (label + input/select/textarea + .help), .field.err, .form .actions
   tables: .tbl-wrap > table.tbl, th.num / td.num for numbers, data-l="Column" on every td (phones turn rows into cards), .pager
   filtering: .toolbar (.input, select.input, .count), .chips > .chip
   lists for phones: .list > a.item (.ic .txt .amt);   tabs: .seg;   phone nav: .tabs (+ body.has-tabs)
   states: .empty, .alert.info|warn|bad|ok, .sk (skeleton), .toast, dialog.dlg
   Never put a raw colour, font-size, radius or shadow in a page or app.css: use var(--accent), var(--fs-lg), var(--r), var(--s4). A new component goes into design/components.css.
   Never redefine a system class (.shell, .side, .nav, .kpis, .kpi, .card, .btn, .pill, .tbl, .field …) in your own css: a bare rule on one of them (.shell{…}, .btn.primary{…}) overrides it everywhere and breaks the phone rules built into it. Reaching INSIDE a component for one spot is fine (.shell>.top{…} in a phone media query, #detail .btn{…}), and the lint allows it. Your own css holds only NEW classes for this app's specific layout (.detail, .route-map …), written with the tokens.
   Table cells do not wrap by default (phones and dates stay on one line); add class="wrap" to a long-text cell such as an address or a note.

3. Look at design/preview.html once (desktop) when you generate a system: it shows every component in the real palette, and the DESIGN CHECK grades the system itself. If the preview grades below B, change the choices (mood/hue/density), do not hand-edit tokens.

4. Every look_at_page ends with a DESIGN LINT block. Unlike the eyes' gaps, these are MEASURED (contrast ratios, pixel sizes, raw colours in your css, redefined system classes): MUST FIX items are facts and block delivery — fix them in the code, do not argue with them. SHOULD FIX items are what separates B from A; do them when cheap.
5. In your answer, name the system in one line: "Design system: calm · light · comfortable · blue (contrast 12/12 pass)."

Why: a small model loses consistency first — the third screen drifts from the first. Tokens computed once and components that only use tokens make the app coherent by construction, and dark mode or a rebrand is a one-file change.
