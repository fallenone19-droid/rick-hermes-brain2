# Bad examples: kids-game
## PR 597 leftovers (grade B, still misses)
- `build.test.ts` only scanned files for forbidden strings: gameplay and the parent gate were never run by a test (the PR cited a manual run and an external video). `validate.ts` regex-matched `ADS_ENABLED = true`, trivially bypassed. `compliance.js` network block: `startsWith("/")` let `//evil.com` through and img, script, WebSocket and sendBeacon were not blocked, so "network calls blocked" was overstated. The default mode was `paid`, so the unlock path was never exercised. Lines 2, 3, 4.
