# Data patterns: tables, charts, progress

## Data table (desktop) that becomes cards on a phone
tags: pattern, table, responsive table, cards, mobile, phone, rows, overflow, narrow
```html
<table class="tbl"><thead><tr><th>Customer</th><th>Plan</th><th class="num">Amount</th><th>Status</th></tr></thead>
<tbody><tr><td data-l="Customer">Acme Co.</td><td data-l="Plan">Growth</td><td data-l="Amount" class="num">$1,240.00</td><td data-l="Status"><span class="pill ok"><i></i>Paid</span></td></tr></tbody></table>
```
```css
.tbl{width:100%;border-collapse:collapse;font-size:13px}.tbl th{text-align:left;font-weight:600;color:var(--muted);font-size:12px;padding:10px 12px;border-bottom:1px solid var(--border);position:sticky;top:0;background:var(--surface)}
.tbl td{padding:12px;border-bottom:1px solid var(--border);vertical-align:middle}.tbl .num{text-align:right;font-variant-numeric:tabular-nums}
.tbl tbody tr:hover{background:var(--raised)}
@media (max-width:640px){.tbl thead{display:none}.tbl tr{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;padding:12px;border-bottom:1px solid var(--border)}
  .tbl td{display:block;padding:0;border:0}.tbl td::before{content:attr(data-l);display:block;font-size:11px;color:var(--muted)}.tbl td.num{text-align:left}}
```
Why: on desktop the columns align for comparison; on a phone the same markup becomes labelled cards instead of a sideways scroll.

## Sticky header and scroll region
tags: pattern, table, sticky header, scroll, overflow
```css
.tbl-wrap{max-height:60vh;overflow:auto;border:1px solid var(--border);border-radius:var(--r-lg)}
.tbl-wrap thead th{position:sticky;top:0;z-index:1;background:var(--surface)}
```
Why: the header stays while 200 rows scroll, so the numbers never lose their meaning.

## Pagination and counts
tags: pattern, pagination, count, page size, list footer
```html
<div class="pager"><span>12 of 142</span><div><button class="btn sm" disabled>Previous</button><button class="btn sm">Next</button></div></div>
```
```css
.pager{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;font-size:12px;color:var(--muted)}.pager div{display:flex;gap:6px}
```
Show "x of total" rather than page numbers when the user cares about progress through a filtered set; disable rather than hide the unavailable direction. Why: the count answers "how much is there" and the disabled button says "you are at the end" without a surprise.

## CSS bar chart (no library)
tags: pattern, chart, bars, css, comparison, categories
```html
<div class="bars"><div class="bar" style="--v:52%"><span>Organic</span><i></i><b>52%</b></div><div class="bar" style="--v:26%"><span>Paid</span><i></i><b>26%</b></div></div>
```
```css
.bars{display:grid;gap:10px}.bar{display:grid;grid-template-columns:90px 1fr 44px;align-items:center;gap:10px;font-size:13px}
.bar i{height:8px;border-radius:4px;background:var(--raised);position:relative;overflow:hidden}.bar i::after{content:"";position:absolute;inset:0;width:var(--v);background:var(--accent);border-radius:4px}
.bar b{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
```
Sort bars largest first; one accent colour; the value as text, not only as length. Why: a horizontal bar with its label and value is the most legible comparison of categories and needs no chart library.

## Sparkline and line chart in SVG
tags: pattern, chart, line, sparkline, svg, trend
```html
<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none"><polyline fill="none" stroke="var(--accent)" stroke-width="2" points="0,24 15,20 30,21 45,14 60,15 75,9 100,4"/></svg>
```
```css
.spark{width:100%;height:36px;display:block}
```
For a full chart: a 600×220 viewBox, 3 light horizontal gridlines (`stroke:var(--border)`), the main series in the accent, comparisons in muted grey dashed, the last value labelled at the line's end (`<text>` 12px). Points are scaled: x = i/(n−1)·width, y = height − (v−min)/(max−min)·height. Why: a trend is read as a shape; a sparkline inside a KPI tile tells the story of the number in 36 pixels.

## Progress bar with label
tags: pattern, progress, jobs, loading, percent, status, running, agents, command center
```html
<div class="prog"><div class="row"><span>peekaboo-apk · agent-3</span><b>72%</b></div><div class="track"><i style="width:72%"></i></div></div>
```
```css
.prog .row{display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px}.prog .row b{font-variant-numeric:tabular-nums}
.prog .track{height:6px;border-radius:3px;background:var(--raised);overflow:hidden}.prog .track i{display:block;height:100%;background:var(--accent);border-radius:3px;transition:width .25s}
```
Why: name, number and bar on one unit; the number is the truth, the bar is the feel.

## Log / live feed
tags: pattern, log, feed, monospace, live, terminal, realtime, agents, jobs, activity, command center
```html
<pre class="feed"><span class="t">09:14:02</span> agent-3 picked job <b>peekaboo-apk</b>
<span class="t">09:15:02</span> <em class="err">ERR</em> agent-7 model timeout, retrying</pre>
```
```css
.feed{margin:0;padding:12px;height:300px;overflow:auto;border-radius:var(--r);background:#0b0f14;color:#d6dde6;font:12px/1.6 var(--mono);white-space:pre-wrap}
.feed .t{color:#7c8794}.feed .err{color:#f87171;font-style:normal;font-weight:700}.feed b{color:#fff}
```
New lines append at the bottom and the box stays scrolled to the end unless the user scrolled up; show "nothing new for 12s" when quiet. Why: aligned timestamps and a dark monospace box make a stream scannable, and the quiet message tells the difference between idle and broken.

## Definition list for a record
tags: pattern, detail view, key value, record, properties, sidebar
```html
<dl class="props"><dt>GPU</dt><dd>RTX 3090</dd><dt>VRAM</dt><dd>19.5 / 24 GB</dd><dt>Health</dt><dd><span class="pill ok"><i></i>ok</span></dd></dl>
```
```css
.props{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:0;font-size:13px}.props dt{color:var(--muted)}.props dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
```
Why: labels left and values right in a two-column grid is the fastest way to read a record's properties.
