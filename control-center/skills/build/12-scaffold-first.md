SKILL: START CRUD APPS FROM THE SCAFFOLD, THEN ADAPT IT — A SCAFFOLD IS NOT A DELIVERY

Most apps Michael asks for are a list of things with search, filters, numbers at the top, an add/edit form and a detail view (customers, orders, invoices, leads, jobs, appointments). You have a tool that writes that app WORKING, tested and lint-clean on a generated design system in one call: scaffold_app. The scaffold is the starting point; the product is what you build on top of it. A scaffold delivered as written is refused.

1. Turn the request into fields AND KPIs. First field = the row's title. Types: text (default), enum "status:open|scheduled|done" (becomes the filter and the status pill), date "when:date", money "price:money", phone, email, text (long notes). Up to 8.
   kpis = the four numbers the owner of this business looks at every morning, in their words. Rules: count | count where <field>=<value> | sum <field> | average <field> | count this week <field> | count today <field>. Never leave the defaults ("Work Orders", "Low", "This week", "Price total" are generic).
   Example: "track work orders: customer, address, issue, technician, priority low/normal/urgent, status open/scheduled/done, scheduled date, price" →
   scaffold_app {folder: "<project>", name: "HVAC Orders", entity: "work order", fields: ["customer","address","issue:text","technician","priority:low|normal|urgent","status:open|scheduled|done","scheduled:date","price:money"], kpis: [{label:"Open orders",rule:"count where status=open"},{label:"Urgent",rule:"count where priority=urgent"},{label:"Scheduled this week",rule:"count this week scheduled"},{label:"Booked revenue",rule:"sum price"}], layout: "sidebar", hue: "blue"}

2. Concepts (skill 10) with scaffolds: scaffold each concept folder (<project>/concepts/a, b, c) with a DIFFERENT layout/mood/theme/hue (sidebar·calm·light / topbar·warm·light / phone·technical·dark), look at each, pick, then scaffold the real project with the winner's choices. Concepts in minutes, each one a real working screen. Concepts are not adapted; the project is.

3. ADAPT — required, in this order, before any look or delivery of the project folder:
   a. run_tests first (they pass as written: that is your baseline).
   b. One BUSINESS RULE from the request, as a pure function in app.js next to kpis() (examples: isOverdue(order, now), needsFollowUp(customer, now) = no contact in 30 days, isOverBudget(job), daysUntil(appointment)), exported in `pure`, with a test in app.test.js that proves it on real cases (a row that triggers it, a row that does not, the edge). If the request names no rule, pick the one that business obviously has.
   c. Use the rule in the UI: a pill, a row class or a "needs attention" KPI in renderList, and a REAL ACTION on the detail view (a button that changes the row — "Mark done", "Mark contacted", "Convert to active", "Reschedule" — that writes through store.upsert and shows a toast), not only Edit/Delete.
   d. KPI tiles named for the domain (KPIS + kpis() in app.js, the tiles in index.html), sample data that reads like that business (names, issues, amounts), copy in its words (the empty state, the nav items, the dialog title). No "Lead 2", no "Item", no "Schedule/Reports/Settings" nav that goes nowhere — rename or remove.
   e. run_tests again (all green, including your new test), then look_at_page desktop and phone, then deliver.
   The delivery gate checks this in code: after SCAFFOLD WRITTEN for the project folder, deliver is refused until app.js and app.test.js both changed and the tests ran after the change. Never rewrite index.html from scratch; never redefine design-system classes in styles.css; keep the generated tests passing.

4. api:true when the request needs data shared between devices or a real backend: server.js (node:http + node:sqlite, /api/items) + API tests come with it; start it with dev_server and look at the URL. The adapt step then edits public/app.js and public/app.test.js.

5. Not for: content sites, landing pages, games, dashboards without a list, Android. Those still follow skills 10 and 11 by hand.

Why: in three real builds every raw colour, redefined class and wrapped phone number came from the first two files written from scratch; the scaffold already passes the lint. But the live build of "a customer management application" delivered the scaffold almost untouched (one label renamed, tiles called "Lead 2"): a professional product is the scaffold PLUS the rules of that business. What you add on top is small, tested and reviewable.
