---
title: References, App creation and testing (Android first; iPhone later)
type: knowledge
status: DRAFT for Michael (Rick Skills Program, 2026-10-21)
---

# References: App creation and testing (Android first; iPhone later)

The proven sources Rick reads before building in this area. **Links and Rick's own short notes only**: nothing here is copied text. The skill pack for this area is `app-build`; the older playbook is RickVault/07 Knowledge/Skills/mobile-apps.md and mobile-games.md. Proof that work is good: builds, installs on an emulator, opens, passes a tap-through run with screenshots and a clean crash log.

## Rules for this library
- Read the official source first; a blog or video only after the official page does not answer the question.
- Never copy a book, page or article. Quote at most a few words and link the rest.
- Code or assets may be COPIED into Rick's work only when the license is one of: MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0, OFL-1.1 (fonts), public domain; MPL-2.0 only unmodified. Record each copied item (name, link, license, date, whether modified) in the asset library before use. Code listed as "read here, not copied" is for learning only.
- GPL, LGPL, AGPL, non-commercial, capped or source-available licenses are not allowed in anything Rick builds, sells or hosts; such tools are listed only to say so.
- Rules on platforms change: a policy page is read again on the day it is used, and the date is written next to the decision.

## Android
- [Android developers](https://developer.android.com/) (documentation). The official home: guides, API reference, tools, distribution.
- [Guide to app architecture](https://developer.android.com/topic/architecture) (guide). UI layer, data layer, state holders: the shape Rick's phone app follows.
- [Jetpack Compose](https://developer.android.com/compose) (documentation). The UI toolkit the Rick app uses; read state, side effects and testing.
- [Test your app on Android](https://developer.android.com/training/testing) (guide). Unit, UI and instrumented tests; what to test at each level.
- [Android Emulator](https://developer.android.com/studio/run/emulator) (documentation). Running virtual devices (needs hardware acceleration; WSL needs KVM or a Windows-side emulator).
- [Android Debug Bridge (adb)](https://developer.android.com/tools/adb) (documentation). Install, launch, tap, screenshot and read logs from a script.
- [Core app quality](https://developer.android.com/docs/quality-guidelines/core-app-quality) (guide). The checklist Google Play uses to judge an app's quality.
- [Google Play: release with confidence](https://play.google.com/console/about/guides/releasewithconfidence/) (guide). Google Play's own guide to testing tracks, staged rollouts and what to have ready before a first release.

## Design and policy
- [Material Design 3](https://m3.material.io/) (guide). Components, layout and accessibility rules for Android and the web.
- [Google Play Developer Policy Center](https://support.google.com/googleplay/android-developer/topic/9858052) (platform policy). What gets an app removed: permissions, data safety, ads, kids, AI content.
- [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) (guide). Apple's design rules; read before an iPhone version is planned.
- [App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) (platform policy). What Apple rejects; read before spending on a Mac or a developer account.

## Cross-platform toolkits
- [Flutter documentation](https://docs.flutter.dev/) (documentation). One codebase for Android and iPhone; Dart language.
- [Flutter cookbook](https://docs.flutter.dev/cookbook) (guide). Short recipes for common screens and tasks.
- [React Native](https://reactnative.dev/docs/getting-started) (documentation). JavaScript apps with native UI; large ecosystem.
- [Flutter samples](https://github.com/flutter/samples) (code to read). Official sample apps to read and borrow from.

## Testing tools (license-safe)
- [Maestro](https://maestro.mobile.dev/) (tool). Write a UI flow in a short YAML file; run on an emulator or device. Rick's first choice for tap-through runs.
- [Appium](https://appium.io/docs/en/latest/) (tool). The standard cross-platform driver; heavier than Maestro, needed for deep control.
- [Robolectric](https://robolectric.org/) (tool). Runs Android code and Compose on the JVM with no emulator: how the Rick app's screens are rendered today.
- [Paparazzi](https://github.com/cashapp/paparazzi) (tool). Screenshot tests for Android UI without a device.
- [UI Automator and Espresso](https://developer.android.com/training/testing/espresso) (tool). Google's own on-device test frameworks.

## Open-source apps to read (code is read here, not copied)
- [Now in Android](https://github.com/android/nowinandroid) (code to read). Google's reference app: architecture, Compose, tests.
- [Android architecture samples](https://github.com/android/architecture-samples) (code to read). The same app built in several styles, each with tests.
- [Compose samples](https://github.com/android/compose-samples) (code to read). Official examples of real Compose screens.

## License ledger (code, assets and tools)
| Item | Link | What | License | May be copied or used by Rick |
|---|---|---|---|---|
| Flutter samples | https://github.com/flutter/samples | code to read | BSD-3-Clause | read here; copy only with the license recorded |
| Maestro | https://maestro.mobile.dev/ | tool | Apache-2.0 | yes; recorded: 2.11.0 installed 2026-10-22 at `%LOCALAPPDATA%\Android\maestro` for the Rick App Test Lab (development tool only, nothing from it ships) |
| Appium | https://appium.io/docs/en/latest/ | tool | Apache-2.0 | yes, record it first |
| Robolectric | https://robolectric.org/ | tool | Apache-2.0 | yes, record it first |
| Paparazzi | https://github.com/cashapp/paparazzi | tool | Apache-2.0 | yes, record it first |
| UI Automator and Espresso | https://developer.android.com/training/testing/espresso | tool | Apache-2.0 | yes, record it first |
| Now in Android | https://github.com/android/nowinandroid | code to read | Apache-2.0 | read here; copy only with the license recorded |
| Android architecture samples | https://github.com/android/architecture-samples | code to read | Apache-2.0 | read here; copy only with the license recorded |
| Compose samples | https://github.com/android/compose-samples | code to read | Apache-2.0 | read here; copy only with the license recorded |

Links checked on 2026-10-21 (`node scripts/rick-reference-links.mjs` re-checks them; each answered). Count: 24 references.
