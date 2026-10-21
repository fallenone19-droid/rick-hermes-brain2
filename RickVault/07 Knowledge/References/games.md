---
title: References, Games with Godot, small to big
type: knowledge
status: DRAFT for Michael (Rick Skills Program, 2026-10-21)
---

# References: Games with Godot, small to big

The proven sources Rick reads before building in this area. **Links and Rick's own short notes only**: nothing here is copied text. The skill pack for this area is `game-godot`; the older playbook is RickVault/07 Knowledge/Skills/mobile-games.md and income-kids-puzzle-game-template.md. Proof that work is good: runs headless, the play-test bot clears the level, a screenshot matches the design, the export opens on the target (Windows, Android, Web).

## Rules for this library
- Read the official source first; a blog or video only after the official page does not answer the question.
- Never copy a book, page or article. Quote at most a few words and link the rest.
- Code or assets may be COPIED into Rick's work only when the license is one of: MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0, OFL-1.1 (fonts), public domain; MPL-2.0 only unmodified. Record each copied item (name, link, license, date, whether modified) in the asset library before use. Code listed as "read here, not copied" is for learning only.
- GPL, LGPL, AGPL, non-commercial, capped or source-available licenses are not allowed in anything Rick builds, sells or hosts; such tools are listed only to say so.
- Rules on platforms change: a policy page is read again on the day it is used, and the date is written next to the decision.

## Godot documentation (official)
- [Godot documentation](https://docs.godotengine.org/en/stable/) (documentation). The manual, class reference and tutorials; the source of truth.
- [Getting started: your first 2D game](https://docs.godotengine.org/en/stable/getting_started/first_2d_game/index.html) (guide). A complete small game step by step: the first rung of the ladder.
- [Command line tutorial](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html) (documentation). Headless run, import, export, scripts: how Rick drives Godot with no window.
- [Exporting projects](https://docs.godotengine.org/en/stable/tutorials/export/index.html) (documentation). Windows, Android and Web exports and their templates.
- [GDScript style guide](https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_styleguide.html) (guide). Names, order and formatting for readable scripts.
- [Project organization](https://docs.godotengine.org/en/stable/tutorials/best_practices/project_organization.html) (guide). Folders, scenes and what to keep together.
- [Scene organization and node best practices](https://docs.godotengine.org/en/stable/tutorials/best_practices/scene_organization.html) (guide). Loose coupling between scenes; avoids tangled games.

## Official demo projects and assets (copyable: license recorded)
- [Godot demo projects](https://github.com/godotengine/godot-demo-projects) (code to read). Small official games and technique demos (2D, 3D, networking, GUI) to read and adapt.
- [Godot Engine](https://github.com/godotengine/godot) (tool). The engine itself: the editor and runtime Rick drives headless from the command line.
- [Kenney assets](https://kenney.nl/assets) (assets). Thousands of sprites, tiles, UI, sound and music packs.
- [OpenGameArt (check each item)](https://opengameart.org/) (assets). Large library; many items need attribution or are not commercial: only CC0 items are used unless Michael decides.
- [Godot Asset Library](https://godotengine.org/asset-library/asset) (assets). Community add-ons; each lists its license (MIT is common); record before use.

## Testing and play-testing (license-safe)
- [GUT: Godot Unit Test](https://github.com/bitwes/Gut) (tool). Unit tests for GDScript; run headless.
- [gdUnit4](https://github.com/MikeSchulze/gdUnit4) (tool). Another test framework with scene runner and input simulation.

## Design and craft
- [Game Programming Patterns](https://gameprogrammingpatterns.com/) (free book). Free online book: game loop, state, observer, component; read the chapters before a bigger game.
- [GDC Vault (free talks)](https://gdcvault.com/) (talk). Free and paid talks; the free ones cover level design, feel and postmortems.
- [GDC on YouTube](https://www.youtube.com/GDConf) (talk). Free talks including 'Juice it or lose it' and many indie postmortems.
- [itch.io creator documentation](https://itch.io/docs) (platform policy). How to publish and sell a small game; page, builds and pricing.
- [Steamworks documentation](https://partner.steamgames.com/doc/home) (platform policy). What Steam needs before a game can be sold there.
- [Google Play: games policies](https://support.google.com/googleplay/android-developer/topic/9858052) (platform policy). Rules that also apply to a Godot Android export.

## License ledger (code, assets and tools)
| Item | Link | What | License | May be copied or used by Rick |
|---|---|---|---|---|
| Godot demo projects | https://github.com/godotengine/godot-demo-projects | code to read | MIT | read here; copy only with the license recorded |
| Godot Engine | https://github.com/godotengine/godot | tool | MIT | yes, record it first |
| Kenney assets | https://kenney.nl/assets | assets | CC0-1.0 | yes, record it first |
| OpenGameArt (check each item) | https://opengameart.org/ | assets | Per item (record it) | only items whose own license is allowed |
| Godot Asset Library | https://godotengine.org/asset-library/asset | assets | Per item (record it) | only items whose own license is allowed |
| GUT: Godot Unit Test | https://github.com/bitwes/Gut | tool | MIT | yes, record it first |
| gdUnit4 | https://github.com/MikeSchulze/gdUnit4 | tool | MIT | yes, record it first |

Links checked on 2026-10-21 (`node scripts/rick-reference-links.mjs` re-checks them; each answered). Count: 20 references.
