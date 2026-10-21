# Skill: app-build
Item type `app-build` (a phone app Michael may sell or use: Android first; iPhone later when Michael decides on a Mac). It builds on `code-feature` (read it too). Output: an app that builds from a clean checkout, installs and opens on a virtual phone, passes a tap-through test with screenshots, and has the store checklist done. The proving tool is the Rick App Test Lab (plan in `RickVault/07 Knowledge/Skills/mobile-apps.md`).

## Steps that produce an A
1. **Name the user and the one job of the app** and the three screens that deliver it. A small app that does one thing well beats a big one.
2. **Pick the toolkit on purpose:** Kotlin with Jetpack Compose for an Android-only app (Rick's own app), Flutter when one codebase for Android and iPhone is wanted later. Say why in the PR; use the architecture guide (UI layer, state holder, data layer).
3. **Design before code:** a Material 3 based design for each screen (colours, type, spacing, empty and error states), kept as tokens in one place; the same screenshots later prove the build matches.
4. **Build small and run it every step:** build from a clean checkout with one command, install on an Android emulator (or a Robolectric render when no emulator is available), open it and look at it. A screen that was never seen on a phone-sized display is not done.
5. **Write the tap-through as a test:** a Maestro flow (or Appium when more control is needed) installs the app, opens it, taps through the main journey, enters real input, and takes a screenshot at each step. Keep the flows in the repo; they are the regression test.
6. **Read the crash log:** after the run, `adb logcat` has no crash, no ANR and no unexpected error; attach the filtered log. A run that finishes with a crash in the log is a fail.
7. **Handle the unhappy paths:** no network, empty data, a slow response, rotation, a permission denied, the back button. Each has a screen or a message and a test.
8. **Permissions and data:** ask only for what the app needs, at the moment it is needed; write the privacy and Play Data safety answers from what the code really does (nothing overstated); no secret in the app or the repo.
9. **Store-ready checklist:** icon, name, short and long description, screenshots from the real build, content rating answers, target audience (a kids app needs the parent gate and the extra policy checks), version and signing process written down without any secret; read the Google Play policy pages and the Android core app quality list and tick each.
10. **Money and publishing stay gated:** nothing is uploaded to a store, no real account or payment is used; the PR says exactly where Michael's approval is needed.
11. **iPhone later:** write the Apple requirements (Mac, developer account, review guidelines) in plain words and stop; no iPhone work is done without Michael's decision on a Mac.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Read the reference library first:** `RickVault/07 Knowledge/References/apps.md` (links and short notes only; official sources before blogs). Copy code or assets only with an allowed license, recorded in the asset library first.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (the page in a browser, the PDF pages, the video frames, the running app) and look at at least 3 pieces of it; verify from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test or check fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
