# Data display: tables, dashboards, charts

## Tables that can be scanned
tags: table, data table, columns, alignment, density, rows
Text left, numbers right, headers aligned with their data, one unit per column with the unit in the header. Row height 40–48px, 13–14px type, subtle row dividers rather than zebra stripes, a sticky header when the table scrolls. Put the identifying column first and the action column last. Limit to 6–8 columns on desktop; the rest goes in a detail view. Why it works: alignment lets the eye run down a column and compare without reading each cell.

## Table actions, sorting and selection
tags: table, sort, bulk actions, selection, row actions
Sortable columns show the sort direction on the active column only. Row actions appear on hover or in a trailing "⋯" menu, with the most common one visible. Bulk actions appear in a bar that replaces the toolbar when rows are selected ("3 selected · Export · Delete"). Clicking a row opens its detail; checkboxes select. Why it works: the table stays calm by default and reveals power on intent.

## Dashboards answer a question
tags: dashboard, kpi, metrics, overview, analytics, saas
Start from the question the viewer asks ("how are we doing this month?") and order the page as the answer: 3–5 headline KPIs with a comparison (vs last period) at the top, one trend chart that explains them, then the breakdowns and the detail table. Every number has a label, a unit, a period and a comparison. No more than one accent colour in charts; red/green only for good/bad. Why it works: a dashboard is read top-left to bottom-right in seconds; if the answer is not in the first row, it is not a dashboard, it is a report.

## KPI tiles
tags: kpi, stat, tile, metric card, numbers
A KPI tile is: a small muted uppercase label (12px), the number large (28–32px, tabular, weight 600), a delta line (arrow + value + "vs last 30 days") coloured by meaning, optionally a tiny sparkline. All tiles identical in height and inner layout, 4 per row on desktop, 2 on tablet, 1–2 on phone. Why it works: identical tiles make the numbers comparable at a glance; the comparison turns a number into information.

## Choosing a chart
tags: chart, graph, visualization, line, bar, pie
Trend over time: line (or area for one series). Comparison across categories: horizontal bars, sorted. Part of a whole: a stacked bar or a short list with percentages; avoid pies beyond three slices and never 3D. Distribution: histogram. Relationship: scatter. If the chart needs a legend with more than 5 entries, split it or show a table. Why it works: each chart type answers one kind of question; the wrong type makes the reader do the math.

## Chart details that matter
tags: chart, axis, labels, legend, colour, gridlines
Start bar axes at zero; label axes with units; use 3–4 light horizontal gridlines and no vertical ones; put the legend where the series end or directly on the lines; use one accent for the main series and grey for comparisons; show exact values on hover or as a label at the last point. Keep text at 12px minimum. Why it works: a chart is a sentence; axes, units and labels are its grammar.

## Lists versus cards versus tables
tags: list, cards, table, choosing, layout
Use a table when rows are compared by their fields (many columns, numbers). Use a list when each item is one line with a title and a little meta (messages, tasks, files). Use cards when the item is visual or needs its own actions and is browsed, not compared (products, projects, templates). Do not use cards for 200 rows of data. Why it works: the container should match how the content is read: scanned, compared or browsed.

## Status and badges
tags: status, badge, pill, tag, colour, semantic
Status is a small pill with a dot and a word (● Active), using semantic colour with a soft background and dark text so it stays readable; the set of statuses is fixed and documented. Tags (user-defined labels) are neutral pills. Counts are small round badges on the item they count. Never more than 5–6 statuses in one table. Why it works: the dot gives speed, the word gives meaning, the fixed set gives trust.

## Date, time and relative time
tags: date, time, timestamps, formatting, relative
Show relative time for recent events ("2 min ago", "yesterday") with the absolute time in a tooltip; absolute dates for anything older than a week; always the user's time zone. Use one unambiguous format (14 Mar 2026 or 2026-03-14, never 03/14). In tables, keep dates in one column with consistent width. Why it works: relative time answers "how fresh", absolute time answers "when exactly"; both are needed, in that order.

## Live and monitoring views
tags: monitoring, live, logs, realtime, command center, ops, agents, jobs, servers, gpu, workers, watch, status page
Live data needs: a visible freshness indicator (pulsing dot + "updated 12s ago"), a stable layout that does not jump when new rows arrive (new entries at the bottom of a scrolling log, or at the top with a "3 new" pill to reveal), state and controls on the same row (a job's progress and its Stop button together), and a monospace feed for logs with timestamps aligned. Errors are red and persist until seen. Why it works: in an operations view the question is always "what is happening now and what do I do"; freshness and co-located controls answer both.
