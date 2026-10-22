# Skill: video-edit
Item type `video-edit` (a short or long video made from footage, images, voice and music Rick has the right to use: for YouTube, Shorts, TikTok or a client). Rick Studio and FFmpeg are PERSONAL USE ONLY (Michael, 2026-10-19): they are banned from any copy of Rick that could be sold or hosted, so this pack makes drafts for Michael; it is not a service Rick sells. AI video generation waits for the 3090s (see the video models research); this pack covers editing, captions, audio and export.

## Steps that produce an A
1. **Write the brief:** the platform, the length, the one idea, the hook in the first three seconds, the call to action and the audience. A video without a hook line is not started.
2. **Collect licensed material only:** footage, images, sounds and music with a recorded allowed license or Michael's own; the ledger has name, link, license and date for every item. No ripped clips, no unlicensed music, no stock with a no-resale clause.
3. **Script and shot list:** the words, then the picture for each line; keep every shot to its purpose and cut anything that does not serve the hook or the point.
4. **Assemble in Rick Studio or with FFmpeg from plain files:** cuts, transitions that serve the story (not decoration), titles inside the platform's safe areas, a consistent look, and a version of the edit that can be rebuilt from the project files.
5. **Audio is half the video:** voice clear, music ducked under speech, loudness near the platform target (about minus 14 LUFS), no clipping, no silence gaps, sound effects only where they help.
6. **Captions from the audio:** make them with Whisper, fix errors by reading them against the audio, keep lines short, burn in or ship as WebVTT or SRT as the platform needs.
7. **Export to the platform's numbers:** resolution, aspect ratio (16:9, 9:16), frame rate, codec, bitrate and length limits from the platform's own page; make the thumbnail at the right size and readable when small.
8. **Check the file, then watch it:** ffprobe prints resolution, duration, frame rate, codecs and loudness and each is compared with the target; then look at frames at the start, middle and end and listen to the whole thing once.
9. **Policy check:** the platform's reused-content, AI-disclosure and monetization rules were read on the day and the answers written down; nothing in the video claims what cannot be backed.
10. **Draft only:** nothing is uploaded or published; the files go to Michael with the ledger and the checks.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Read the reference library first:** `RickVault/07 Knowledge/References/video.md` (links and short notes only; official sources before blogs). Copy code or assets only with an allowed license, recorded in the asset library first.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (the page in a browser, the PDF pages, the video frames, the running app) and look at at least 3 pieces of it; verify from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test or check fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
