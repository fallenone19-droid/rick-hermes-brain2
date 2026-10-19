# Website checker

Grades a finished website folder against the website-build rubric: Lighthouse (phone and desktop, 90+ in speed, accessibility, best practice, SEO), screenshots at phone and desktop width, sideways scroll, text size, console errors, broken links and images, placeholder text, and any form or script that reaches outside the site.

```
npx tsx scripts/rick-site-check.mts <site-folder> [--out <report-folder>] [--pages index.html,contact.html] [--no-lighthouse]
```

Result lines: `SITE_CHECK=A-ready`, `B-ready` or `FAIL`, and a report at `<out>/site-check.md` with the exact misses.

## Set up once

```
cd rick/toolkit/site-check
npm ci
PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64 npx playwright install chromium   # the override is only for Ubuntu 26.04
```

If Chromium needs system libraries and there is no root access, unpack them into a folder and point `RICK_SITE_CHROME_LIBS` at it (`apt-get download libnspr4 libnss3 libasound2t64`, then `dpkg -x` each). `RICK_SITE_TOOLS` points at a different tools folder.

Without the tools the check refuses to grade and says what to run; it never passes a line it did not measure.

## Licensing

Development tool for the PC only. It is NOT part of the sellable Rick package: the Chromium that Playwright downloads bundles FFmpeg. Records are in `rick/toolkit/ASSETS.json` and `rick/toolkit/NOTICE.md`.
