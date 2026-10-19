# Config separation: what in Rick is Michael's, and how to make it config

Plain-English summary for Michael (2026-10-19). Measured with `npx tsx scripts/rick-personal-config-scan.mts` on the files git tracks.

## Where things stand

| | Files | Personal values |
|---|---|---|
| Code that runs in the product (src, control-center, scripts) | 154 | 465 |
| Tests and smokes | 63 | 185 |
| Notes, plans, evidence, skills, data | 183 | 364 |
| **All tracked files** | **400 of 3,952** | **1,014** |

What the values are (all areas): Windows user folder paths 340, the Rick folder and Hermes folder paths 219 + 201, GitHub names 100, Discord ids 99, the vault path 37, the person's name 18.

The worst runtime files (values per file): `scripts/rick-loop-doctor.mts` 20, `scripts/sync-hermes.ps1` 13, `control-center/lib/local-diagnostics/aliases.js` 12, the two copies of `rick-post-approve-auto-sync.ps1` 11, `scripts/rick-loop-doctor.ps1` 9, `control-center/lib/local-actions/params.js` 8. The full list is one command away.

A customer's Rick cannot run with Michael's folders, GitHub repository and Discord channel written into its code, so they have to come from one place.

## The plan (not built yet)

**One config file** (`rick.config.json`, outside the code folder, with an environment variable to point somewhere else) read by one small module. Five values do almost all the work:

1. `hermesHome`: where Rick keeps its own state (today `/mnt/c/Users/falle/AppData/Local/hermes`, `%LOCALAPPDATA%\hermes`).
2. `windowsUserDir`: the Windows user folder the WSL side reaches through `/mnt/c/Users/...`.
3. `repoDir` and the runtime folder: where Rick's code is checked out (today `/home/omni/rick-dev`).
4. `vaultDir`: where the notes live (today a OneDrive Desktop folder). Optional; a customer may have none.
5. `forge`: the GitHub-style repository name and the command that talks to it.

Then the per-person values: Discord channel and user ids (an install may use none), the person's name.

Order of work, smallest safe step first:

1. **Ratchet (done in this change):** `--check` fails if any runtime file gains a personal value. The number can only go down. The baseline is `rick/productize/personal-config-baseline.json`.
2. A config module with the five values, defaults equal to today's values so nothing changes for Michael.
3. Move the paths in the worst ten runtime files onto it (about a third of all values), one small pull request each. After each, re-run the scan and lower the baseline.
4. The PowerShell scripts: each has its own copy of the paths; they read the same config file.
5. Per-person values (Discord ids, names).

What stays personal and does NOT go in a sellable copy: Michael's notes and skill notes (the `RickVault` copy and `rick/` plans), his evidence and report files, and everything in the sellable-package check (Rick Studio and FFmpeg; see `src/lib/rick-asset-library/sellable-package.ts`).

## Honest limits

- The scan counts text. A value built from pieces at run time is not found, and some hits are harmless (a name in a comment).
- The runtime/test/documents split is by file name; a few files are in the wrong group.
- Until step 2 exists, the ratchet only stops the problem growing; it does not fix any of the 465 values.
