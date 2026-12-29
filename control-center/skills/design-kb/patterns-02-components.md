# Component patterns

## Design tokens (light and dark)
tags: pattern, theme, css variables, tokens, dark mode, colours, spacing
Define once, use everywhere; dark mode is a variable swap.
```css
:root{--bg:#f6f7f9;--surface:#fff;--raised:#f1f3f6;--border:rgba(0,0,0,.1);--text:#111827;--muted:#6b7280;
  --accent:#2563eb;--accent-soft:#dbeafe;--ok:#15803d;--ok-soft:#dcfce7;--warn:#b45309;--warn-soft:#fef3c7;--bad:#b91c1c;--bad-soft:#fee2e2;
  --r:8px;--r-lg:14px;--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;
  --font:system-ui,-apple-system,"Segoe UI",Roboto,Inter,sans-serif;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--bg:#0e1116;--surface:#151a21;--raised:#1b222b;--border:rgba(255,255,255,.08);--text:#e6e9ef;--muted:#9aa3ad;--accent:#60a5fa;--accent-soft:#1e3a5f;--ok:#4ade80;--ok-soft:#14321f;--warn:#fbbf24;--warn-soft:#3a2a0a;--bad:#f87171;--bad-soft:#3b1515}}
body{margin:0;font:14px/1.5 var(--font);color:var(--text);background:var(--bg)}
*{box-sizing:border-box}
```
Why: every colour, radius and gap comes from one list, so the page is consistent by construction and re-themeable in one place.

## Buttons: primary, secondary, ghost, danger
tags: pattern, button, primary, secondary, danger, actions
```css
.btn{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border-radius:var(--r);border:1px solid var(--border);background:var(--surface);color:var(--text);font:inherit;font-weight:600;cursor:pointer}
.btn:hover{background:var(--raised)}.btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}.btn.ghost{border-color:transparent;background:transparent}
.btn.danger{color:var(--bad);border-color:var(--bad)}.btn.danger.primary{background:var(--bad);color:#fff}
.btn:disabled{opacity:.5;cursor:not-allowed}.btn.sm{height:30px;padding:0 10px;font-size:13px}
```
One primary per view; secondary for the rest; ghost in toolbars and cards; danger only for destructive actions, filled red only in the confirmation. Why: a button's look is its rank; a fixed set of four ranks tells the user what matters before they read.

## KPI tile
tags: pattern, kpi, stat, metric, tile, dashboard, number
```html
<div class="kpi"><div class="label">Total revenue</div><div class="value">$248,320</div><div class="delta up">▲ 12.4% <span>vs last 30 days</span></div></div>
```
```css
.kpi{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);padding:16px 18px;display:grid;gap:6px;min-height:112px}
.kpi .label{font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.kpi .value{font-size:28px;font-weight:600;line-height:1.1;font-variant-numeric:tabular-nums}
.kpi .delta{font-size:12px;font-weight:600;display:inline-flex;gap:6px;align-items:center}.kpi .delta span{color:var(--muted);font-weight:400}
.kpi .delta.up{color:var(--ok)}.kpi .delta.down{color:var(--bad)}
```
Why: one fixed inner layout (label, value, delta) makes every tile the same height and every number comparable; the delta turns the number into news.

## Card
tags: pattern, card, container, panel, surface
```css
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);padding:20px}
.card header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}.card h3{margin:0;font-size:15px}
.card .meta{font-size:12px;color:var(--muted)}
```
A card has a title row (title left, meta or action right), one kind of content, and the same padding as every other card. Do not nest cards. Why: a card is a unit of attention; identical frames let the content differ.

## Status pill (dot + word)
tags: pattern, status, pill, badge, semantic colour, table
```html
<span class="pill ok"><i></i>Active</span> <span class="pill warn"><i></i>Pending</span> <span class="pill bad"><i></i>Failed</span> <span class="pill"><i></i>Draft</span>
```
```css
.pill{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:600;background:var(--raised);color:var(--muted)}
.pill i{width:7px;height:7px;border-radius:50%;background:currentColor}
.pill.ok{background:var(--ok-soft);color:var(--ok)}.pill.warn{background:var(--warn-soft);color:var(--warn)}.pill.bad{background:var(--bad-soft);color:var(--bad)}
```
Why: the dot is read at a glance, the word carries the meaning without colour, the soft background keeps text readable.

## Segmented control
tags: pattern, segmented control, tabs, toggle, filter, mobile
```html
<div class="seg" role="tablist"><button class="on" role="tab" aria-selected="true">Week</button><button role="tab">Month</button><button role="tab">Year</button></div>
```
```css
.seg{display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:3px;border-radius:10px;background:var(--raised)}
.seg button{height:30px;padding:0 14px;border:0;border-radius:8px;background:transparent;color:var(--muted);font:inherit;font-weight:600;cursor:pointer}
.seg button.on{background:var(--surface);color:var(--text);box-shadow:0 1px 2px rgba(0,0,0,.08)}
```
Why: for 2–4 mutually exclusive views the whole set is visible, the selection is obvious and the control fits a phone.

## Toolbar with search, filters and chips
tags: pattern, toolbar, search, filters, chips, table header
```html
<div class="toolbar"><input class="search" placeholder="Search leads…"><select><option>All pipelines</option></select><button class="btn">Filter</button><span class="count">12 of 142</span></div>
<div class="chips"><span class="chip">Status: Qualified <button aria-label="Remove">×</button></span><a href="#" class="clear">Clear all</a></div>
```
```css
.toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.toolbar .search{flex:1;min-width:200px;height:36px;padding:0 12px;border:1px solid var(--border);border-radius:var(--r);background:var(--surface);font:inherit}
.toolbar .count{margin-left:auto;font-size:12px;color:var(--muted)}
.chips{display:flex;gap:6px;align-items:center;margin:8px 0;font-size:12px}.chip{display:inline-flex;gap:6px;align-items:center;padding:3px 8px;border-radius:999px;background:var(--accent-soft);color:var(--accent)}
```
Why: applied filters stay visible and removable, and the count tells the user what the filters did.

## Avatar + name row
tags: pattern, avatar, user, list row, people, identity
```html
<div class="who"><span class="avatar">JD</span><div><div class="name">Jane Doe</div><div class="sub">jane@acme.co</div></div></div>
```
```css
.who{display:flex;align-items:center;gap:10px}.avatar{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);font-size:12px;font-weight:700}
.who .name{font-weight:600}.who .sub{font-size:12px;color:var(--muted)}
```
Why: initials give a face when there is no photo; a two-line stack (name, meta) is the standard shape for a person in a list.
