# Layout patterns (copy, then keep the reasons)

## App shell with sidebar
tags: pattern, layout, app shell, sidebar, navigation, dashboard, admin
Use for tools people live in (dashboards, admin, CRM). Fixed 240px nav, top bar, scrolling content; the nav becomes a top bar under 900px.
```html
<div class="shell">
  <nav class="side"><div class="brand">Buildly</div><a class="on" href="#">Dashboard</a><a href="#">Reports</a><a href="#">Settings</a></nav>
  <header class="top"><input class="search" placeholder="Search…"><button class="btn primary">New</button></header>
  <main class="content">…</main>
</div>
```
```css
.shell{display:grid;grid-template-columns:240px 1fr;grid-template-rows:56px 1fr;min-height:100dvh}
.side{grid-row:1/3;padding:16px 12px;border-right:1px solid var(--border);background:var(--surface)}
.side a{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:8px;color:var(--muted);text-decoration:none}
.side a.on{background:var(--raised);color:var(--text);font-weight:600}
.top{display:flex;align-items:center;gap:12px;padding:0 24px;border-bottom:1px solid var(--border)}
.content{padding:24px;max-width:1400px}
@media (max-width:900px){.shell{grid-template-columns:1fr}.side{grid-row:auto;display:flex;overflow-x:auto;border-right:0;border-bottom:1px solid var(--border)}}
```
Why: the nav is always in the same place, the current section is marked, and the content gets a bounded width; on a phone the same links become a scrolling bar instead of disappearing.

## Responsive card grid
tags: pattern, grid, cards, responsive, auto-fit, kpi row
A grid that needs no breakpoints: as many columns as fit, never narrower than the minimum.
```css
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
.kpis{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))} /* 4 tiles at 1100px, 2 on a phone */
```
Why: `auto-fit` + `minmax` reflows by content width instead of device width, so it is right on screens you did not test.

## List–detail split
tags: pattern, layout, master detail, split view, list detail, crm, mail
A list on the left (340px) and the selected item on the right; on a phone the detail replaces the list with a back button.
```css
.split{display:grid;grid-template-columns:340px 1fr;height:100dvh}
.list{overflow:auto;border-right:1px solid var(--border)}
.detail{overflow:auto;padding:24px}
@media (max-width:760px){.split{grid-template-columns:1fr}.split.showing .list{display:none}.split:not(.showing) .detail{display:none}}
```
Why: the list stays as context while the detail changes; on a phone there is only room for one at a time, so the state (`showing`) decides.

## Centered page (forms, sign-in, settings)
tags: pattern, layout, centered, form page, sign in, login, settings
```css
.page{min-height:100dvh;display:grid;place-items:start center;padding:48px 16px}
.panel{width:min(100%,480px);background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:28px}
.panel h1{font-size:22px;margin:0 0 4px}.panel p.lead{color:var(--muted);margin:0 0 20px}
```
Why: a narrow column keeps label, field and button in one glance; `min(100%, 480px)` is full-width on phones and bounded on desktop.

## Sticky bottom action bar
tags: pattern, action bar, sticky, primary action, mobile, form footer
The primary action stays reachable while a long form or detail scrolls.
```css
.actions{position:sticky;bottom:0;display:flex;gap:8px;justify-content:flex-end;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:var(--surface);border-top:1px solid var(--border)}
@media (max-width:640px){.actions .btn{flex:1}}
```
Why: the user never scrolls to find Save; on a phone the buttons go full-width into the thumb zone.

## Top bar for sites and phones
tags: pattern, header, top bar, navigation, mobile nav, website
```html
<header class="bar"><a class="brand" href="/">Lawn & Co</a><nav class="links"><a href="#services">Services</a><a href="#prices">Prices</a><a class="btn primary" href="#quote">Get a quote</a></nav></header>
```
```css
.bar{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:space-between;height:60px;padding:0 20px;background:var(--bg);border-bottom:1px solid var(--border)}
.links{display:flex;gap:20px;align-items:center}
@media (max-width:640px){.links a:not(.btn){display:none}} /* keep brand + the one action; a menu button reveals the rest */
```
Why: on a phone the one thing a visitor wants (the action) survives; the rest goes behind a menu rather than shrinking to illegibility.

## Section rhythm on a marketing page
tags: pattern, landing page, website, sections, hero, spacing
```css
section{padding:64px 20px}.wrap{max-width:1100px;margin:0 auto}
.hero{padding:96px 20px;text-align:center}.hero h1{font-size:clamp(32px,5vw,56px);line-height:1.1;margin:0 0 16px}.hero p{font-size:18px;color:var(--muted);max-width:620px;margin:0 auto 28px}
.features{display:grid;gap:24px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
```
Why: equal vertical rhythm between sections and a fluid headline (`clamp`) give a finished feel at every width without per-device tweaks.
