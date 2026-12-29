SKILL: START CRUD APPS FROM THE SCAFFOLD, NOT FROM A BLANK FILE

Most apps Michael asks for are a list of things with search, filters, numbers at the top, an add/edit form and a detail view (customers, orders, invoices, leads, jobs, appointments). You have a tool that writes that app WORKING, tested and lint-clean on a generated design system in one call: scaffold_app.

1. Turn the request into fields. First field = the row's title. Types: text (default), enum "status:open|scheduled|done" (becomes the filter and the status pill), date "when:date", money "price:money", phone, email, text (long notes). Up to 8.
   Example: "track work orders: customer, address, issue, technician, priority low/normal/urgent, status open/scheduled/done, scheduled date, price" →
   scaffold_app {folder: "<project>", name: "HVAC Orders", entity: "work order", fields: ["customer","address","issue:text","technician","priority:low|normal|urgent","status:open|scheduled|done","scheduled:date","price:money"], layout: "sidebar", hue: "blue"}

2. Concepts (skill 10) with scaffolds: scaffold each concept folder with a DIFFERENT layout/mood/theme/hue (sidebar·calm·light / topbar·warm·light / phone·technical·dark), look at each, pick, then scaffold the real project with the winner's choices. Concepts in minutes, each one a real working screen.

3. Then ADAPT instead of rewriting: the request's extra behaviour (a "mark done" action, a second screen, a chart, a different KPI) goes into app.js / index.html on top of what is there. run_tests first (they pass as written), keep them passing, add tests for what you add. Never rewrite index.html from scratch; never redefine design-system classes in styles.css.

4. api:true when the request needs data shared between devices or a real backend: server.js (node:http + node:sqlite, /api/items) + API tests come with it; start it with dev_server and look at the URL.

5. Not for: content sites, landing pages, games, dashboards without a list, Android. Those still follow skills 10 and 11 by hand.

Why: in three real builds every raw colour, redefined class and wrapped phone number came from the first two files written from scratch. The scaffold already passes the lint; what you add on top is small and reviewable.
