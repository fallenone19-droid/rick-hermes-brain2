# Forms, inputs and the five UI states

## Form layout: one column, labels above
tags: forms, layout, labels, inputs, fields
A single column of fields, labels above the input (left-aligned), 16–20px between fields, related short fields side by side only when they are one concept (first/last name, city/postcode). Group with headings every 4–6 fields. The primary button sits at the end, left-aligned under the fields on desktop and full-width on phones. Width 480–560px max. Why it works: one column has one path for the eye; labels above survive narrow screens and long labels.

## Validation: inline, on blur, specific
tags: validation, errors, forms, feedback, inline
Validate a field when the user leaves it, not on every keystroke, and show the message under the field in red with an icon and the field border red. Say what is wrong and what would be right ("Enter a date like 2026-03-14"). On submit, scroll to the first error and list the errors at the top if there are several. Never clear the user's input on error. Why it works: errors next to the cause are fixed in one glance; a generic "form invalid" at the top makes people hunt.

## Input types and keyboards
tags: inputs, html, mobile keyboard, input type, autocomplete
Use the right input type: `type="email"`, `tel`, `number` with `inputmode="decimal"`, `date`; add `autocomplete` values (name, email, postal-code) so browsers fill them. Use selects for 5–15 known options, radios for 2–5, a searchable combobox for more. Put units and formats in the placeholder or help text, never as the only label. Why it works: the right type gives the right phone keyboard and free validation; the wrong one makes every field a chore.

## Required, optional and help text
tags: required, optional, help text, forms, hints
Mark the minority: if most fields are required, mark the optional ones "(optional)"; if most are optional, mark required ones. Help text sits under the field in muted 12–13px and explains the why or the format. Placeholders are examples, not labels (they vanish on typing). Why it works: users should never have to guess what is needed to pass.

## The five states of every screen
tags: states, empty, loading, error, partial, ideal, ux
Every list, table, card and page has five states to design, not one: ideal (data present), empty (nothing yet), loading (data on the way), partial (some data, some missing or still loading), error (could not load or save). Design the ideal first, then write what each other state says and shows. A screen designed only in its ideal state breaks the first time a real user opens it. Why it works: most of a product's life is spent outside the ideal state.

## Empty states that teach
tags: empty state, onboarding, no data, placeholder
An empty state has three parts: what this area is for (one line), why it is empty or what will appear, and the one action that fills it (a button). Add a simple illustration or icon, not a wall of text. For search results, say what was searched and offer to clear filters. Why it works: an empty table with a toolbar looks broken; an empty state with a next step looks like the start of something.

## Loading: skeletons for layout, spinners for actions
tags: loading, skeleton, spinner, progress, perceived performance
When a whole area loads, show a skeleton in the shape of the content (grey bars where text will be, boxes where cards will be) so the layout does not jump. When a single action runs, show the state on its control (button spinner + disabled, "Saving…"). Show nothing for the first 200ms to avoid flicker, and a progress bar or step text past a few seconds. Why it works: a skeleton promises the shape of what is coming; a centered spinner promises nothing and shifts everything when it leaves.

## Error messages: what, why, what next
tags: error message, failure, recovery, copy
A good error says what happened in plain words, why if known, and what the user can do, with the action right there ("Couldn't load your leads. Check your connection. [Retry]"). Keep the user's work. Log the technical detail; do not show it. Errors appear where the problem is: field errors under the field, page errors in place of the content, action errors near the button or as a toast. Why it works: an error with a way out is a bump; an error without one is a dead end.

## Success and confirmations
tags: success, toast, confirmation, feedback, notification
Quiet success for routine actions: a short toast ("Saved") that disappears in 3–4 seconds, or the change simply visible in place. Loud success only for big moments (order placed, account created): a full state with what happened and what is next. Never block with a dialog to say something worked. Why it works: feedback must match the weight of the action; constant celebration becomes noise.

## Destructive actions
tags: delete, destructive, confirmation, danger, undo
Destructive buttons are visually distinct (red outline or text, filled red only in the confirmation), never the default focus, and separated from safe actions. Prefer undo (soft delete + "Undo" toast for ~8s) to confirmation; when confirming, name the item and the consequence ("Delete 3 invoices? This cannot be undone."). Why it works: separation prevents the slip, undo forgives it.
