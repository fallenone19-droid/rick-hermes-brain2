# Installer plan for a sellable Rick (plan only: nothing here is built)

Written 2026-10-19 for Michael. Rick is not for sale today; this says what an install of a sellable copy would need, what already exists to build on, and what Michael has to decide. If Rick is ever sold, a lawyer must look at it first.

## What a customer would get

- The sellable Rick: the loop doctor and watchdog, the Command Center (local web page), the training kit, the Inspector hooks. Code and dependencies under MIT, Apache-2.0, BSD or ISC (MPL-2.0 only unmodified).
- NOT included: Rick Studio and FFmpeg (the packaging step must run `npx tsx scripts/rick-license-check-package.mts <folder>` and ship only on `SELLABLE_LICENSE_CHECK=PASS`); Michael's notes and skills vault; his accounts (the customer brings their own Cursor/Claude/Discord/GitHub access).

## Where it would run

Today Rick needs Windows 11 with WSL2 Ubuntu: the doctor, watchdog and tests run in WSL; the Windows side holds the scheduled tasks, the outside guard and the phone push. A first sellable version should say so plainly. A Linux-only mode is possible later because the doctor is Node and bash; the Windows-only pieces (task scheduler, guard, PowerShell sync) would need their Linux equivalents.

## The install, step by step (what the installer must do)

1. **Preflight, changes nothing:** Windows version, WSL2 present, Node 22 or newer, git, free disk, no other Rick install; prints what is missing in plain words.
2. **Verify the package:** checksum of the release, then the sellable license check on the unpacked folder.
3. **Config wizard:** writes `rick.config.json` (see CONFIG-SEPARATION.md): Rick's folders, the repository name, optional Discord, the person's name. Nothing personal comes from the code.
4. **Keys:** the customer pastes each key once; stored outside the code folder, never printed, never committed, never sent anywhere except the service it belongs to.
5. **Install the services:** the watchdog scheduled task, the Command Center keepalive, the outside guard (the existing `Install-RickGuard.ps1` is the model: pinned file, hash check, restart budget).
6. **First-run proof:** doctor smoke, the nine fire drills, a dry-run of the training kit on the tiny model; the installer ends with one plain-English page saying what passed.
7. **Updates:** a new release is verified the same way (steps 2 and 6) before it replaces the old one; the old one is kept for a one-step rollback.
8. **Uninstall:** removes the tasks and services, leaves the customer's data folder unless they say otherwise.

## What exists to build on

`sync-hermes.ps1` and `rick-canonical-sync.ps1` (install from an exact commit, list of installed scripts, hash check), `RICK_INSTRUCTION_SCRIPTS.txt`, the outside guard installer, the doctor smoke and the fire drills, the license policy and the sellable-package check.

## What is missing

The config layer (CONFIG-SEPARATION.md steps 2 to 5), a package builder that leaves out the excluded parts (including the Command Center Studio panel and its route and menu entry), a clean-machine install test (a fresh WSL distro and a fresh Windows user), the preflight and wizard, the update and rollback path, customer-facing documentation.

## Decisions for Michael

1. Which license does Rick itself ship under when sold (the dependencies must stay permissive; Rick's own terms are a separate choice)?
2. Windows + WSL only for the first version, or Linux too?
3. Who supports installs and updates, and how are problems reported without sending a customer's private data?
4. Does the sold Rick include the Inspector and Supervisor flow as is (it uses Claude and OpenAI accounts the customer would have to supply)?

## Milestones and what "done" means

| # | Milestone | Done when |
|---|---|---|
| 1 | Config layer | the five values come from one config; the personal-value count in runtime code is lower than today and the ratchet passes |
| 2 | Package builder | a packaged folder passes `SELLABLE_LICENSE_CHECK=PASS` and has no Rick Studio, FFmpeg or personal notes |
| 3 | Clean-machine install | the steps above run on a fresh WSL distro and Windows user and the first-run proof passes |
| 4 | Update, rollback, uninstall | each is run once on the clean machine |
| 5 | Documentation | a person who is not Michael installs it from the documents alone |

## Risks

| Risk | What reduces it |
|---|---|
| A banned part ends up in a package | the license check is the last step before any package is made |
| A personal value is left in the code | the ratchet, then the config layer |
| An install damages a customer's machine | preflight changes nothing; services are installed only after the package is verified; uninstall is tested |
| A key is leaked | keys are stored outside the code folder and never printed or committed |
| Selling Rick has legal consequences | a lawyer looks before any sale |
