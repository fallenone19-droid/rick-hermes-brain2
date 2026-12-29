# Feedback, state and mobile patterns

## Skeleton loading
tags: pattern, skeleton, loading, placeholder, shimmer
```html
<div class="sk-row"><span class="sk" style="width:40%"></span><span class="sk" style="width:20%"></span><span class="sk" style="width:15%"></span></div>
```
```css
.sk{display:inline-block;height:12px;border-radius:6px;background:linear-gradient(90deg,var(--raised) 25%,var(--border) 50%,var(--raised) 75%);background-size:200% 100%;animation:sk 1.2s infinite}
.sk-row{display:flex;gap:16px;padding:14px 12px}
@keyframes sk{to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.sk{animation:none}}
```
Show it after a 200ms delay, in the shape of the real rows. Why: the layout holds still and the user sees what is coming instead of a spinner that explains nothing.

## Toast
tags: pattern, toast, notification, success, undo, feedback
```html
<div class="toast" role="status">Lead deleted <button class="btn ghost sm">Undo</button></div>
```
```css
.toast{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;gap:12px;align-items:center;padding:10px 14px;border-radius:10px;background:#1b222b;color:#fff;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.25);z-index:50}
.toast .btn{color:#60a5fa;border:0}
```
Disappears after 4s (8s when it offers Undo); never stacks more than two; never used for errors that need action. Why: quiet confirmation where the eye already is, with a way to take it back.

## Modal dialog
tags: pattern, modal, dialog, confirm, overlay, focus
```html
<dialog class="dlg"><form method="dialog"><h2>Delete "Q3 report"?</h2><p>This cannot be undone.</p><div class="row"><button class="btn" value="cancel">Cancel</button><button class="btn danger primary" value="ok">Delete</button></div></form></dialog>
```
```css
.dlg{border:0;border-radius:14px;padding:24px;width:min(92vw,440px);background:var(--surface);color:var(--text)}.dlg::backdrop{background:rgba(0,0,0,.45)}
.dlg h2{margin:0 0 6px;font-size:18px}.dlg p{margin:0 0 20px;color:var(--muted)}.dlg .row{display:flex;gap:8px;justify-content:flex-end}
@media (max-width:640px){.dlg{width:100vw;max-width:none;margin:auto 0 0;border-radius:14px 14px 0 0}}
```
Open with `dlg.showModal()`; the native element traps focus and closes on Escape. Cancel first, the destructive button last and red. Why: the browser does focus and dismissal correctly; on a phone the dialog becomes a bottom sheet where the thumb is.

## Form field with label, help and error
tags: pattern, form field, input, label, error, validation
```html
<div class="field err"><label for="email">Email</label><input id="email" type="email" autocomplete="email" aria-describedby="email-err"><p class="msg" id="email-err">Enter an address like name@example.com</p></div>
```
```css
.field{display:grid;gap:6px;margin-bottom:18px}.field label{font-size:13px;font-weight:600}
.field input,.field select,.field textarea{height:40px;padding:0 12px;border:1px solid var(--border);border-radius:var(--r);background:var(--surface);color:var(--text);font:inherit}
.field textarea{height:auto;min-height:96px;padding:10px 12px}.field input:focus-visible{outline:2px solid var(--accent);outline-offset:1px;border-color:var(--accent)}
.field .msg{margin:0;font-size:12px;color:var(--muted)}.field.err input{border-color:var(--bad)}.field.err .msg{color:var(--bad)}
```
Why: label, control and message are one unit with fixed spacing; the error replaces the help in the same slot so nothing jumps.

## Empty state block
tags: pattern, empty state, no data, first run, placeholder
```html
<div class="empty"><div class="ico">📂</div><h3>No leads yet</h3><p>Leads you add or import will show up here with their status and value.</p><button class="btn primary">+ Add a lead</button></div>
```
```css
.empty{display:grid;justify-items:center;text-align:center;gap:8px;padding:48px 20px;color:var(--muted)}.empty .ico{font-size:32px}.empty h3{margin:4px 0 0;color:var(--text);font-size:16px}.empty p{margin:0 0 12px;max-width:360px}
```
Why: what this is, why it is empty, and the one action that fills it; an empty table with a toolbar reads as broken.

## Banner / inline alert
tags: pattern, alert, banner, warning, error, info, message
```html
<div class="alert warn"><b>TTS is disabled</b> until the second GPU arrives. The Speak button will say so.</div>
```
```css
.alert{padding:10px 14px;border-radius:var(--r);border:1px solid;font-size:13px}.alert.info{background:var(--accent-soft);border-color:transparent;color:var(--text)}
.alert.warn{background:var(--warn-soft);border-color:transparent}.alert.bad{background:var(--bad-soft);border-color:transparent}
```
Use for conditions that persist (offline, disabled feature, failed load) and place it where the condition applies. Why: persistent conditions need persistent, in-place messages, not toasts that vanish.

## Bottom tab bar (phone)
tags: pattern, mobile, phone app, tab bar, bottom navigation, safe area, app, tracker
```html
<nav class="tabs"><a class="on" href="#"><i>⌂</i>Home</a><a href="#"><i>↕</i>Activity</a><a href="#"><i>▦</i>Cards</a><a href="#"><i>☺</i>Me</a></nav>
```
```css
.tabs{position:fixed;left:0;right:0;bottom:0;display:grid;grid-auto-flow:column;height:calc(56px + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);background:var(--surface);border-top:1px solid var(--border)}
.tabs a{display:grid;justify-items:center;align-content:center;gap:2px;font-size:11px;color:var(--muted);text-decoration:none}.tabs a i{font-style:normal;font-size:20px}.tabs a.on{color:var(--accent)}
main{padding-bottom:calc(72px + env(safe-area-inset-bottom))}
```
3–5 tabs, labels always, the current one in the accent. Why: the thumb zone is the bottom; labels remove guessing; the safe-area padding keeps the tabs above the home indicator.

## Hero summary card (phone)
tags: pattern, mobile, phone app, hero card, balance, summary, gradient, tracker, home screen
```html
<section class="hero-card"><div class="l">Total balance</div><div class="v">$12,480.20</div><div class="s">▲ $320 this week</div></section>
```
```css
.hero-card{border-radius:18px;padding:20px;color:#fff;background:linear-gradient(135deg,#2563eb,#7c3aed)}
.hero-card .l{font-size:12px;opacity:.85}.hero-card .v{font-size:32px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums;margin:4px 0}.hero-card .s{font-size:12px;opacity:.9}
```
One per screen, at the top, the single most important number. Why: a phone screen has room for one headline; the card frames it and everything below is detail.

## Quick actions grid (phone)
tags: pattern, mobile, quick actions, buttons grid, shortcuts
```html
<div class="quick"><button><i>↑</i>Send</button><button><i>↓</i>Request</button><button><i>＋</i>Top up</button><button><i>⋯</i>More</button></div>
```
```css
.quick{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:16px 0}
.quick button{display:grid;justify-items:center;gap:6px;padding:12px 4px;border:0;border-radius:14px;background:var(--surface);font:inherit;font-size:12px;color:var(--text)}
.quick button i{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);font-style:normal;font-size:18px}
```
Why: four equal, labelled, thumb-sized targets for the most frequent tasks, right under the headline.

## List row (phone, 56px)
tags: pattern, mobile, phone app, list row, transactions, history, chevron, tap target, tracker
```html
<a class="row" href="#"><span class="ic">☕</span><span class="txt"><b>Blue Bottle Coffee</b><small>Today · Food</small></span><span class="amt">−$6.40</span></a>
```
```css
.row{display:grid;grid-template-columns:40px 1fr auto;align-items:center;gap:12px;min-height:56px;padding:8px 16px;color:inherit;text-decoration:none;border-bottom:1px solid var(--border)}
.row .ic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--raised)}.row .txt{display:grid}.row small{color:var(--muted);font-size:12px}.row .amt{font-variant-numeric:tabular-nums;font-weight:600}
```
Why: a 56px row is a comfortable tap target, the icon gives category at a glance, the two-line text and right-aligned amount are the shape every user already knows.

## Bottom sheet
tags: pattern, mobile, bottom sheet, drawer, actions, overlay
```css
.sheet{position:fixed;left:0;right:0;bottom:0;max-height:85dvh;overflow:auto;padding:12px 16px calc(16px + env(safe-area-inset-bottom));border-radius:18px 18px 0 0;background:var(--surface);box-shadow:0 -8px 30px rgba(0,0,0,.25);transform:translateY(100%);transition:transform .22s ease-out}
.sheet.open{transform:none}.sheet::before{content:"";display:block;width:36px;height:4px;border-radius:2px;background:var(--border);margin:0 auto 12px}
```
Use for filters, pickers and secondary actions on a phone instead of a centered modal. Why: it comes from where the thumb is, keeps context visible above it, and the handle says "drag me down".
