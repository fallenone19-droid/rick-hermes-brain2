# Product thinking, software architecture, quality

## Start from the user and the job
tags: product, requirements, user, job to be done, scope
Before any screen, write one line: who uses this, what they are trying to get done, and what "done" looks like for them. Every feature is justified by that line or cut. A dashboard for a shop owner answers "are we making money today", not "here is every table in the database". Why it works: the job decides the first screen, the primary action and what can be left out; without it every feature looks equally important.

## Cutting features: must, should, later
tags: mvp, prioritisation, scope, features, first version
Sort every idea into must (the job cannot be done without it), should (makes it clearly better), later (nice). Build all of must, polish it, then add shoulds one at a time. A first version with three excellent features beats ten half-done ones. Keep a visible "later" list so cuts feel safe. Why it works: quality is per feature; spreading effort thin makes everything feel unfinished.

## Information architecture and naming
tags: information architecture, naming, structure, navigation, labels
Name things the way users say them, use one name per concept everywhere (UI, URL, code, database), and arrange the top-level sections by frequency of use and by job. If a section needs a sentence to explain, it is misnamed or misplaced. Draw the sitemap before designing a page. Why it works: structure is the product's grammar; a clear one makes every new screen predictable.

## Measure what matters
tags: metrics, success, analytics, product, outcome
Define how you will know the product works before building it: a task completion rate, a time to first value, a retention number. Instrument the key actions. Avoid vanity metrics (page views) in favour of job metrics (invoices sent). Why it works: a goal you can measure guides every later decision and settles design arguments with data.

## Module boundaries: UI, state, data
tags: architecture, modules, separation, structure, maintainability
Keep three layers apart: UI (render from state, raise events), state/logic (one source of truth, pure functions where possible), data (API, storage). The UI never fetches directly inside a component with its own ad-hoc state; the data layer never knows about pixels. Each module has one reason to change and a small public surface. Why it works: a change to the look does not break the data, a change to the API does not break the screens, and each layer can be tested alone.

## One source of truth, one render path
tags: state, state management, single source of truth, render
All screen state lives in one place (a store, a single object, the URL for navigation state); the UI is a function of it; events update the state and the UI re-renders. Never keep the same fact in two places (a count in the state and a count in the DOM). Derived values are computed, not stored. Why it works: most UI bugs are two copies of the truth disagreeing.

## API design basics
tags: api, rest, endpoints, errors, pagination, json
Resources are nouns in the plural (`/invoices`, `/invoices/42`), actions are HTTP verbs, responses are consistent JSON with the same envelope, errors carry a status code and a machine-readable code plus a human message, lists are paginated (limit + cursor or page) and filterable by query string, every write is idempotent where possible, and the API is versioned from day one (`/api/v1`). Why it works: a predictable API means the front end can be written from the docs and the next client costs nothing to add.

## Database schema basics
tags: database, schema, sqlite, postgres, migrations, indexes
Every table has an id, created_at and updated_at; foreign keys are declared; columns that are searched or joined are indexed; money is stored in integer minor units; times are UTC ISO strings or timestamps; schema changes are numbered migrations applied in order and never edited after they ship. Keep the schema small and normalised until a measured reason says otherwise. Why it works: these habits are cheap on day one and ruinous to retrofit.

## Configuration and secrets
tags: config, secrets, environment, env, security
Configuration comes from the environment (or a config file outside the repo), with safe defaults for development; secrets never enter source control, logs or error messages; the app fails fast and clearly when a required setting is missing. Why it works: the same build runs everywhere, and a leaked log never becomes a leaked key.

## Scalability basics that cost nothing
tags: scalability, performance, caching, queues, pagination, backend
Paginate every list, index every filter, cache what is read often and changes rarely, move slow work (email, image processing, reports) to a background job with a status the UI can poll, keep requests stateless so a second server can be added, and measure before optimising anything else. Why it works: these five habits cover the first 100× of growth; everything beyond needs data you do not have yet.

## Visual inspection checklist
tags: qa, visual, inspection, checklist, screenshot, review
Look at every screen at desktop and phone widths and check: nothing clipped, overlapping or overflowing; alignment on one left edge; one type scale, one radius, one accent; all five states present; touch targets 44px; contrast readable; no browser-default styling; the primary action obvious; loading and empty states not blank; the title matches the nav. Fix, then look again — do not trust a fix you have not seen. Why it works: most visual defects are invisible in code and obvious in a screenshot.

## Usability test in ten minutes
tags: usability testing, user testing, tasks, qa, feedback
Give someone (or yourself, pretending to be the user) five real tasks ("find last month's unpaid invoices", "add a lead and mark it won") and watch without helping. Note every hesitation, wrong click and question. Three hesitations on one step is a design bug, not a user problem. Fix the worst thing and test again. Why it works: five tasks with one person find the majority of serious problems; opinions find none.

## Definition of done for a screen
tags: definition of done, qa, checklist, delivery, quality
A screen is done when: it works for the task end to end; it has all five states; it is checked at phone and desktop widths; its tests pass; it has been looked at and its visible defects fixed; its words are final (no lorem ipsum, no TODO); its behaviour matches the rest of the app; and someone has used it for the real task once. Why it works: "it renders" is where the work begins; this list is where it ends.

## Iteration: ship, look, fix, repeat
tags: iteration, improvement, feedback loop, process
Build the smallest complete version, look at it on a real device, list the three worst things, fix them, look again. Keep a running list of smaller issues and clear it in batches. Each round should be short; a day's worth of unlooked-at building is a day of hidden defects. Why it works: quality comes from the number of honest looks, not from the length of the first attempt.
