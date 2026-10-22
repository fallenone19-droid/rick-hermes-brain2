# Skill: game-godot
Item type `game-godot` (a game made with the Godot engine, MIT: a one-screen arcade game up to a bigger multi-level game; sold on itch.io, Steam or the Play Store later, or kept as a tool for learning). Rick drives Godot entirely through project text files and the command line, so every step can be repeated and tested without a window. It builds on `code-feature` (read it too) and sits beside `kids-game` for anything aimed at children.

## Steps that produce an A
1. **Pick the rung and the one idea:** the practice ladder is (1) a one-screen arcade game, (2) a platformer, (3) a top-down adventure, (4) a puzzle game with levels, (5) a bigger multi-level game. Each rung adds one new system. State the rung, the one idea of the game and what makes it fun in one sentence.
2. **Everything is text:** `project.godot`, scenes (`.tscn`), scripts (`.gd`) and resources are written as plain files in the repo; no binary editor state. Follow the project organization and the GDScript style guide from the games library.
3. **Run it headless first:** `godot --headless --path <project> --quit-after N` (or a test scene) runs without a window; a script returns a non-zero exit code on any error. Import with `--import` before the first run.
4. **Test the logic, not just the start:** GUT or gdUnit4 tests cover game rules (scoring, collisions, win and lose, level loading, save and load) and run headless in CI.
5. **Build a play-test bot:** a script that plays by simulating input (move, jump, shoot) through the real input path and must reach the win state of the level within a time limit; it also checks that a bad strategy loses. A game that its own bot cannot finish is not done.
6. **See it:** capture screenshots (viewport capture or `--write-movie`) at the title, mid-play, win and lose; compare with the design sketch; check at the target resolutions.
7. **Game feel:** input response, screen shake or hit-stop where it helps, sound on actions, clear feedback for every player action; the first ten seconds teach the game without text.
8. **Assets with allowed licenses only:** Kenney (CC0) and other CC0, MIT or Apache items; each recorded in the ledger; fonts OFL; no unlicensed art or sound; outputs must be sellable.
9. **Performance and size:** 60 frames per second on the target in the test scene, no memory growth over a ten-minute bot run, export size stated.
10. **Export for the target:** Windows, Android and Web presets exist in `export_presets.cfg`; the export runs from the command line and the result opens and plays; Android needs the SDK and signing set up without any secret in the repo.
11. **Draft only:** nothing is uploaded to any store, no account is used, nothing is charged; the PR says where Michael's approval is needed.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Read the reference library first:** `RickVault/07 Knowledge/References/games.md` (links and short notes only; official sources before blogs). Copy code or assets only with an allowed license, recorded in the asset library first.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (the page in a browser, the PDF pages, the video frames, the running app) and look at at least 3 pieces of it; verify from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test or check fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
