# Typography and colour

## Type scale: five sizes are enough
tags: typography, type scale, font size, headings, hierarchy
Use a fixed scale and nothing in between: 12px (captions, labels, table meta), 14px (body in dense tools), 16px (body on sites and phones), 20px (section titles), 28–32px (page title, hero numbers). Weight does hierarchy within a size: 600 for titles and numbers, 400 for body, 500 for labels. Line height 1.2 for headings and big numbers, 1.5 for body. Why it works: a scale makes every text element one of a few known things; random sizes make the page feel built by several people.

## System font stack
tags: font, system font, typography, performance
Default to the system UI font: `font-family: system-ui, -apple-system, "Segoe UI", Roboto, Inter, sans-serif;`. It loads instantly, matches the platform and has good numerals. Use a monospace stack (`ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`) for code, logs, IDs and anything aligned by character. Add a web font only when brand demands it, and then one family, two weights. Never leave the browser default serif: it is the surest sign of an unfinished page. Why it works: fonts are judged in the first glance; a native stack looks intentional on every device.

## Numbers: tabular, aligned, formatted
tags: numbers, tabular, currency, formatting, kpi, tables
Numbers that will be compared use tabular figures (`font-variant-numeric: tabular-nums`) so digits line up; right-align them in columns; format them like a human would (12,840 not 12840; $72.40 not 72.4; 3.8% with one decimal). Big KPI numbers are 28–32px, weight 600, with their unit in the label not glued to the digits. Show deltas with a sign, an arrow or colour and a word (▲ 12.4% vs last month). Why it works: an unformatted number is a database leak into the UI; alignment makes comparison instant.

## Colour system: neutral ramp, one accent, semantic set
tags: colour, color, palette, accent, neutral, semantic, system
A complete palette is small: a neutral ramp (background, surface, border, muted text, text — about 6 steps), one accent (plus a hover and a soft tint), and four semantic colours (success green, warning amber, danger red, info blue) each with a text and a soft background variant. Define them as CSS variables once; components only use variables. Accent is for the primary action and key highlight; semantic colours are only for meaning. Why it works: a system makes the page coherent and lets dark mode be a variable swap instead of a redesign.

## Dark mode is stepped surfaces, not inverted colours
tags: dark mode, dark theme, surfaces, contrast
On dark themes do not use pure black with pure white text: background about #0e1116, surface #151a21, raised #1b222b, borders white at 8%, text #e6e9ef, muted #9aa3ad. Lighter means closer. Reduce saturation of accents slightly and avoid large bright fills. Keep contrast of body text at 4.5:1 or better. Why it works: stepped surfaces give depth without shadows, and softened contrast avoids the glare of white-on-black.

## Contrast you can read
tags: contrast, accessibility, text colour, wcag, legibility
Body text needs 4.5:1 contrast against its background; large text (24px+ or 19px bold) and icons need 3:1. Muted text is usually the first failure: on white keep it at #6b7280 or darker, on dark at #9aa3ad or lighter. Do not put text on images or gradients without a scrim. Check the actual rendered colours, not the intent. Why it works: low contrast is invisible to the builder on a bright monitor and unreadable on a phone in sunlight.

## Colour is never the only signal
tags: colour, status, redundancy, accessibility, icon
Any meaning carried by colour gets a second cue: a status is a dot and a word, a trend is colour and an arrow, an error is red and a message and an icon. Around 8% of men cannot tell red from green; everyone loses colour on a bad screen or a printout. Why it works: the second cue makes the meaning survive every viewing condition, and the colour then adds speed rather than carrying the whole load.

## Icons: one set, one size, always labelled where it matters
tags: icons, iconography, labels, buttons
Use one icon family at one stroke width, sized 16px inline and 20px in buttons and nav. Primary navigation and any action that is not universally understood gets a text label next to the icon; an icon-only button gets a tooltip and an aria-label. Do not mix outline and filled styles. Why it works: icons are fast only when recognised; a consistent set is recognised, a mixed one is decoded.
