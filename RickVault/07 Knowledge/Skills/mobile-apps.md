---
title: Mobile apps (after the game slice; accounts gated)
type: knowledge
status: DRAFT
written_by: Cursor worker (skills-remaining-areas)
roadmap_item: michael-skills-remaining-areas-429dea
task_id: rt_86e806e78208
---

# Mobile apps (utility / small iOS-Android)

**Decision:** **wait for the game slice** in `mobile-games.md`. Do not open a second store listing, do not pay a second developer fee, do not publish. If an app ships later, pick a **narrow tool** that reuses Rick work (the SaaS approval-ledger idea is web-first in `saas.md`; mobile is a client, not a new product). Confidence: **low**. Method: [`research-method.md`](research-method.md).

```yaml
area: mobile-apps
manager: agent_forge
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-19
next_review_due: 2027-01-17
confidence: low
has_real_results: no
```

## 1. What this is and how it makes money

**What we make:** a small utility (one job). **Who pays:** a user via paid download or subscription IAP.

**Profit per sale:** same **[STALE]** store math as `mobile-games.md` §1 ($0.99 → $0.70 on the 2012 Apple matrix; Playtika 2024 10-Q still cites 30% third-party fees). Subscription prices are **UNSOURCED** (no competitor page opened). Hosting for a backend would stack on the SaaS estimates in `saas.md` (already labelled estimates; Stripe unread).

**Opportunity-pool context:** `rick_built_tool_licensing` ranked composite **6.0** (rank 7) and `browser_extensions` **5.6** (rank 8) — **heuristics**, not demand (`income-opportunity-pool.md`, 2026-10-15). Do not treat those scores as “apps will sell.”

**Kill rules (proposed):**
- Kill a utility that needs a backend before one local-only version exists (reason: hosting is a spend gate; local proves the job).
- Kill if the same job is already a website we can bill in `websites.md` / `saas.md` without store fees.
- Same kids/privacy kill as games.

## 2. The playbook (step by step)

1. Finish `mobile-games.md` slice so store listing muscle exists once.
2. Write a one-page spec: job to be done, local-only v1, what data never leaves the phone.
3. Prefer existing MCP or OS APIs over a custom connector.
4. Prototype on desktop/simulator. Done = tests that fail on a stub.
5. Store submit only after Michael Approve + verified privacy labels (`platform-policy.md`).

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Build | Cursor | Existing | $0 | Log provider |
| Backend | none in v1 | — | $0 | |
| Store | Apple/Google | Paid | Gate | Amounts unverified this run |
| Test bench | Rick App Test Lab: Android emulator + Maestro (Apache-2.0) | Free | $0 | Plan in §12; the virtual phone runs on Windows with hardware acceleration (option B, Michael 2026-10-22); first flows live in `android/rick/testlab/` |
| iPhone build | Codemagic Mac minutes | Free tier, then paid | 500 free minutes a month, then per minute | See the Apple table below |
| iPhone build | Own Mac mini | Paid | about $599 once (unverified) | See the Apple table below |
| Store (Apple) | Apple Developer Program | Paid | $99 a year (verified 2026-10-22) | Only when an iPhone app ships |

Cost target until submit: **$0**. Shared developer accounts with games if Michael ever buys them (do not duplicate fees).

### Apple (iPhone) options and costs, in plain English
An iPhone app can only be built with Apple's tools, which run only on a Mac. A Windows or Linux PC cannot do it, and macOS may not be installed on a PC (Apple's license forbids it), so there is no legal workaround. Flutter or React Native let one codebase serve both phones, but the final iPhone build still needs a Mac somewhere. Prices were checked against the linked pages on 2026-10-22 where the page shows them to a script; "Unverified" means the page exists but the figure could not be read automatically and must be checked by a person before paying. Decision status: none yet (Michael, 2026-10-21); Android first.

| Option | Cost (approx.) | Source | Verified? | What you get | Fit for Rick |
|---|---|---|---|---|---|
| Buy a Mac mini (M4) | about $599 new at launch; refurbished cheaper | [apple.com: Mac mini](https://www.apple.com/shop/buy-mac/mac-mini) | Unverified (the shop page loads its price by script) | A Mac of your own that Rick can use all the time | Best long term if iPhone apps become a real business |
| Cloud Mac builds (Codemagic) | free: 500 Mac build minutes per month for an individual account; then pay per minute (about $0.10) | [codemagic.io/pricing](https://codemagic.io/pricing) | 500 free minutes verified; per-minute rate unverified | Builds and tests on a rented Mac only while a build runs; no Mac to look after | Best first step: $0 to start, pay only when used |
| GitHub Actions Mac runners | a small free allowance (Mac minutes count ten times); then per-minute billing | [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) | Unverified (rates are on the linked page) | Same idea inside GitHub | Fine if the code already lives on GitHub; Rick uses another host today |
| Rent a whole cloud Mac (AWS EC2 Mac) | hourly, with a 24-hour minimum per host (about a day's rent to start) | [aws.amazon.com: EC2 Mac](https://aws.amazon.com/ec2/instance-types/mac/) and [on-demand pricing](https://aws.amazon.com/ec2/pricing/on-demand/) | 24-hour minimum verified; hourly rate unverified | A full Mac you control over the network | For occasional hands-on work; costly if left running |
| Rent a cloud Mac (MacinCloud) | monthly or hourly plans | [macincloud.com](https://www.macincloud.com/) | Unverified (the price page could not be opened by script) | A shared or dedicated Mac over the network | Same use as above, smaller bills |
| Apple Developer Program | $99 per year | [Apple: compare memberships](https://developer.apple.com/support/compare-memberships/) | Verified | Required to publish to the App Store or use TestFlight; not required to run an app on your own iPhone for a few days with a free account | Only when an iPhone app is ready to ship |
| Web app (PWA) instead of an iPhone app | $0 | (no purchase) | n/a | Works on iPhone through Safari ("Add to Home Screen"); no App Store | A good first answer for many ideas |

**Recommendation:** build and prove everything on Android first (the Test Lab in §12); for iPhone start with a web app or a Codemagic free-tier build when a real app needs it; buy a Mac mini only when iPhone apps are earning. No iPhone work starts without Michael's decision.

## 4. Platform rules (dated)

Use the same Apple / Google rows as `mobile-games.md` §4 and `platform-policy.md` (privacy nutrition label; Data safety form). This worker could not open developer.apple.com or support.google.com (2026-10-19).

## 5. Quality checklist (before any gate)

- [ ] Does one job a stranger would pay for
- [ ] Works offline for the core path
- [ ] Privacy labels match code
- [ ] No GPL in the sold binary
- [ ] Screenshots are the real app

## 6. Compliance checklist

- [ ] Data map; no hidden SDK
- [ ] Secret-scan
- [ ] License record for libraries
- [ ] IAP restore if paid features exist
- [ ] Accessibility basics (Dynamic Type / content descriptions) — **UNVERIFIED** bar; list as open until we read current store examples

## 7. Reusable templates and prompts

- **Job story:** “When I [situation], I want [action], so I can [outcome].”
- **Privacy draft:** data collected, not collected, reason, deletion.

## 8. Teardowns: why the top performers win

None. App Store search unread. Next: Michael screenshots of 10 utilities in the chosen job (price, IAP, first screenshot, 1-star complaint themes).

## 9. Experiments log

| Date | What we made | Where | Hypothesis | Check date | Result (views, clicks, sales, payout) | Decision (scale, improve, kill) | Lesson |
|---|---|---|---|---|---|---|---|

## 10. What we have learned (rules)

1. `[RESEARCH]` Store accounts are spending gates; share them with games (`mobile-games.md`, 2026-10-19).
2. `[RESEARCH]` Pool scores for apps are heuristics (`income-opportunity-pool.md`, 2026-10-15).
3. `[RESEARCH]` Prefer web SaaS validation (`saas.md`) before a native client.

## 11. Unverified and open questions

1. Current developer fees (same gap as games).
2. Whether Flutter/React Native licenses in the tree are allowed (check per package before use).
3. Exact first utility — not chosen; do not invent a niche ranking without teardowns.
4. Apple/Mac: no decision yet (Michael, 2026-10-21); Android first. Mac mini, GitHub and AWS hourly, and MacinCloud prices in §3 are unverified by script; check the linked page before paying.
5. Nested virtualization for the Test Lab: the config line is in place (2026-10-21) but `/dev/kvm` was not present after the first WSL restart on 2026-10-22; next check is a second restart and the Windows VBS setting.

## 12. Hand-offs

Depends on `mobile-games.md`, `saas.md`, `platform-policy.md`, `research-method.md`, `asset-library.md`. Later `income-mobile-apps` / `income-apps-games-store-expert`. Command Center: no app-store adapter (`market-analysis.md`).

App Test Lab: Claude Code builds it in small pull requests after Michael's OK of the plan below; its results feed the `app-build` skill pack's proof lines (`skills/app-build/`).

### Rick App Test Lab: the plan (Michael approved option A on 2026-10-21; the rest of the plan waits for his OK)

#### What it is, in plain words
A test bench inside Rick for phone apps. Rick builds an app, installs it on a **virtual phone** (an Android emulator on this PC), opens it, taps through the main journey like a person, takes a picture of every screen, reads the crash log, and writes a result you can read in the Command Center. If a flow fails you see which tap failed, the pictures and the log, and one quiet row appears in Alerts. Nothing touches your real phone, real accounts or money, and nothing is uploaded anywhere. It is the proof tool for the `app-build` skill pack.

#### What is already here
- The Android toolkit (SDK, emulator, a phone image for Android 14 and a virtual phone called `rick-phone`) is installed in Rick's Linux (about 3 GB).
- The Rick phone app already renders its screens for tests without a phone (Robolectric); that stays, and the lab adds the real "install and tap" level on top.
- Two blockers found today: (1) the emulator needs one missing system library (a one-line install); (2) it is very slow without hardware acceleration, and Rick's Linux has none (no `/dev/kvm`). This PC is ready for it: Windows 11, Ryzen 5 3600 with virtualization on, 32 GB memory.

#### Three ways to get the speed (Michael chose A on 2026-10-21, 7:22 PM ET)
- **A. Turn on nested virtualization for Rick's Linux (WSL).** One line in `%USERPROFILE%\.wslconfig` (`[wsl2]` then `nestedVirtualization=true`) and one WSL restart (about a minute with Rick offline). Then the emulator runs inside Rick's Linux at near-normal speed. Cost: $0. Risk: low; the line can be removed to undo it. Status 2026-10-22: the line is in place and WSL was restarted once; `/dev/kvm` did not appear yet (the first restart happened with the config present), so a second restart or a VBS check is the next step; see §11.
- **B. Run the emulator on Windows** (Android Studio's emulator using Windows' own acceleration) and let Rick drive it over the network. Cost: $0. More moving parts (two machines' worth of tools), so second choice.
- **C. Use a real Android phone** on the same network (Wi-Fi debugging). Cost: $0 but it uses a real device and cannot run on its own at night. Good as a final check, not as the main bench.

#### The tools (all license-safe)
Android SDK tools and `adb` (the SDK's own terms; development tool only, nothing from it is shipped), **Maestro** (Apache-2.0) for the tap flows written as short plain files, **Appium** (Apache-2.0) when deeper control is needed, Robolectric and Paparazzi (Apache-2.0) for pictures without a phone. Each is recorded in the asset library before use.

#### How a run works
1. Build the app from a clean checkout (one command). 2. Start the virtual phone (or reuse it). 3. Install and open the app. 4. Run each Maestro flow: tap, type, wait, check, take a picture. 5. Read the filtered crash log (no crash, no frozen screen). 6. Write `rick-app-test-lab/RESULTS.json` and the pictures in Rick's folder. 7. The Command Center shows it; a failure adds one quiet Alerts row, once. A run takes about three minutes for five flows.

#### What you will see
The App Test Lab panel on the Health page: last run, virtual phone status, the flows with pass or fail, the pictures, the crash log, and a "Run all flows now" button that asks you first. Mockup: `Claude Handoff/screens-test-lab/v1-2026-10-21-test-lab-panel/` (`1-test-lab-panel.png` and `2-run-detail.png`, an example of a failed run).

#### Safety
Test data only; the virtual phone has no Google account and no payment method; no secrets in the flows; nothing is uploaded to a store; a run can be stopped by the Stop button; Rick stops nothing and spends nothing because of a result.

#### Build order (small pull requests, after your OK)
1. The runner script, the Maestro install and the first flows for the Rick app, run once by hand. 2. The results file and the Health page panel (the mockup). 3. The doctor starts a run after an app change lands and files the quiet Alerts row on a failure. 4. The `app-build` pack's proof lines use the lab's results.

#### Status (2026-10-22)
- Option A (nested virtualization for WSL) was tried twice and never reached Rick's Linux on this PC; Michael chose **option B**: the
  emulator runs on Windows (Windows Hypervisor Platform, "WHPX is installed and usable") and Rick drives it from WSL. VBS stays as it is.
- Step 1 is built: `scripts/rick-app-test-lab.mts` (runner, WSL), `scripts/rick-app-test-lab.ps1` (Windows: boot or reuse the phone,
  install, Maestro, crash log), `android/rick/testlab/` (nine flows: the five journeys plus wrong password, empty Approvals, the PC-off state and a restart; the stand-in Command Center `fake-pc.mjs`; README; the last hand run's pictures). Results go to
  `%LOCALAPPDATA%\hermes\rick-app-test-lab\RESULTS.json` with a dated run folder holding the pictures. Maestro 2.11.0 (Apache-2.0)
  is installed at `%LOCALAPPDATA%\Android\maestro` and recorded in the ledger of `References/apps.md`.
- Next: step 2 (the Health page panel from the approved mockup), then steps 3 and 4.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Created playbook; defer to game slice; no publish | Remaining stub list |
| 2026-10-21 | Claude Code (`skills-packs-program`) | Added the App Test Lab plan (§12) and the Apple/Mac options and costs (§3); recorded Michael's choice of option A | Rick Skills Program |
| 2026-10-22 | Claude Code (`loop-app-test-lab`) | Option B recorded (emulator on Windows); Test Lab step 1 built: runner, Windows script, nine Maestro flows, stand-in PC | Rick App Test Lab PR 1 |
