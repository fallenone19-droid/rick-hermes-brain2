# _to_delete

Parked files. Nothing here is run, built, type-checked or linted. Michael decides when to delete them (never delete without his OK).

## Discord retirement (2026-10-16)

Discord is retired (approvals happen in the Rick app). These Discord-only scripts had no references left except their own npm script lines, which were removed from package.json. They were moved with `git mv`, so history is kept and a move back restores them.

- scripts/rick-discord-auto-dispatch-gates-smoke.ts
- scripts/rick-discord-gate-identity-current-smoke.ts
- scripts/rick-discord-human-gate-attach-message-id.ts
- scripts/rick-discord-human-gate-dispatch-revalidate-smoke.ts
- scripts/rick-discord-human-gate-process-interaction.ts
- scripts/rick-discord-identity-sync-live-openai-review.ts
- scripts/rick-discord-live-activate-live-openai-review.ts
- scripts/rick-discord-transport-not-git-authority-smoke.ts
- scripts/rick-discord-verifier-packaging-live-openai-review.ts
- scripts/rick-dev-automation-live-discord-acceptance.ts
- scripts/rick-discord-human-gate-runtime-reconcile-smoke.ts
- scripts/rick-discord-status-heal-smoke.ts
- scripts/rick-roadmap-transition-discord-gate-smoke.ts

Not moved yet because the live loop still depends on them (install lists, the merger, tests): the Discord gate dispatch, auto-dispatch, daily summary, self-heal, version verify, live activate, runtime reconcile, status report and transport proof scripts (both copies of each), `discord-gate-inbox.js`, the phone-alert watcher, the post-approve auto-sync, and a few smoke tests that other tests read. They are all behind the RICK_DISCORD_ENABLED off-switch. They move after the code that calls them is changed.
