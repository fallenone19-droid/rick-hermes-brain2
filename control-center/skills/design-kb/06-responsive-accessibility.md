# Responsive design and accessibility

## Mobile-first breakpoints
tags: responsive, breakpoints, mobile first, media query, tablet, desktop
Write the phone layout first (one column, full-width controls), then add columns as width allows: about 640px (two columns, side-by-side short fields), 900–1024px (sidebar appears, 3–4 column grids), 1280px+ (max content width, extra panels). Use `min-width` queries and `grid-template-columns: repeat(auto-fit, minmax(240px, 1fr))` so most layouts need no breakpoint at all. Why it works: adding is easier than removing; a layout that works at 390px works everywhere.

## What changes at each width
tags: responsive, navigation, tables, grid, adaptation, phone
Phone: sidebar becomes a top bar or bottom tabs; table rows become cards or a two-line list; KPI rows go 2-up; dialogs become full-screen sheets; hover actions become visible or in a menu; primary action sticks to the bottom. Tablet: two columns, nav as icons with labels. Desktop: everything visible, hover affordances allowed. Decide these per component, not per page. Why it works: responsive is not shrinking, it is re-choosing the best form of each piece for the space.

## Touch versus pointer
tags: touch, hover, pointer, mobile, interaction
On touch there is no hover: anything revealed on hover needs another path (visible on small screens, or a tap on the row). Targets are 44px+, swipe is a shortcut not the only way, and long-press is undiscoverable. Use `@media (hover: hover)` to add hover styles only where hover exists. Why it works: half of users never see a hover state; a design that depends on it hides its features from them.

## Safe areas, viewport and keyboard
tags: safe area, notch, viewport, mobile, keyboard, fixed
Fixed bars respect the device's safe areas: `padding-bottom: env(safe-area-inset-bottom)` on a bottom tab bar, `viewport-fit=cover` in the meta tag. Use `100dvh` not `100vh` for full-height layouts so the browser chrome does not clip the bottom. When the on-screen keyboard opens, the focused field must stay visible and the primary button reachable. Test at 390×844. Why it works: the bottom 34px of a modern phone is where the home indicator lives; content there is unreachable.

## Images and performance on small screens
tags: images, performance, loading, responsive images, lazy
Set width and height (or aspect-ratio) on every image so the layout does not jump; use `loading="lazy"` below the fold; serve sizes that match the slot (srcset) and modern formats. Keep the first screen under about 200KB of CSS and JS where possible. Why it works: layout jumps and slow first paint are the two things mobile users feel most and forgive least.

## Keyboard and focus
tags: accessibility, keyboard, focus, tab order, focus ring
Everything clickable is reachable by Tab in a sensible order and activates with Enter/Space; the focus ring is visible (2px accent outline with 2px offset; never `outline: none` without a replacement); dialogs trap focus and return it on close; Escape closes overlays. Why it works: keyboard users, power users and screen-reader users all depend on focus; a missing ring makes the page unusable without a mouse.

## Semantics and labels
tags: accessibility, aria, semantics, labels, screen reader, html
Use real elements: `<button>` for actions, `<a>` for navigation, `<label for>` on every input, headings in order (one h1, then h2s), lists for lists, `<table>` with `<th>` for data. Icon-only controls get `aria-label`. Images get alt text that says what they are for (or `alt=""` when decorative). Why it works: semantics give assistive tech and the browser the structure for free; divs with click handlers give nothing.

## Motion and reduced motion
tags: animation, motion, transitions, reduced motion, accessibility
Animate only to explain (a sheet sliding in from where it belongs, a row fading when deleted), 150–250ms with an ease-out, never on page load for its own sake. Respect `@media (prefers-reduced-motion: reduce)` by removing non-essential motion. Avoid anything that flashes. Why it works: motion that explains helps everyone; motion that decorates makes some people ill and everyone wait.

## Content accessibility basics
tags: accessibility, contrast, text size, zoom, readable
Text can be zoomed to 200% without breaking the layout (use rem units, avoid fixed heights on text containers); contrast meets 4.5:1; links are distinguishable by more than colour; error messages are tied to their field (`aria-describedby`); nothing relies on sensing colour, sound or precise timing. Why it works: these are the rules that make the app usable by the widest range of people and the test of a layout's real robustness.
