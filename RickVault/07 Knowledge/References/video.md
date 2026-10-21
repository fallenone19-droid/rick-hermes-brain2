---
title: References, Video creation (editing now; generation after the 3090s)
type: knowledge
status: DRAFT for Michael (Rick Skills Program, 2026-10-21)
---

# References: Video creation (editing now; generation after the 3090s)

The proven sources Rick reads before building in this area. **Links and Rick's own short notes only**: nothing here is copied text. The skill pack for this area is `video-edit`; the older playbook is RickVault/07 Knowledge/Skills/video-editing.md and RESEARCH on VIDEO MODELS. Proof that work is good: the export plays, has the right size and length for its platform, captions match the audio, music and footage licenses are recorded.

## Rules for this library
- Read the official source first; a blog or video only after the official page does not answer the question.
- Never copy a book, page or article. Quote at most a few words and link the rest.
- Code or assets may be COPIED into Rick's work only when the license is one of: MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0, OFL-1.1 (fonts), public domain; MPL-2.0 only unmodified. Record each copied item (name, link, license, date, whether modified) in the asset library before use. Code listed as "read here, not copied" is for learning only.
- GPL, LGPL, AGPL, non-commercial, capped or source-available licenses are not allowed in anything Rick builds, sells or hosts; such tools are listed only to say so.
- Rules on platforms change: a policy page is read again on the day it is used, and the date is written next to the decision.

## Platform rules and sizes
- [YouTube: recommended upload encoding settings](https://support.google.com/youtube/answer/1722171) (platform policy). Container, codec, bitrate and frame rate YouTube expects.
- [YouTube: aspect ratios](https://support.google.com/youtube/answer/6375112) (platform policy). Sizes for standard video, Shorts and thumbnails.
- [YouTube channel monetization policies](https://support.google.com/youtube/answer/1311392) (platform policy). Reused content, AI disclosure and what blocks monetization.
- [YouTube Help: Shorts](https://support.google.com/youtube/topic/10343432) (platform policy). Length and format rules for Shorts.
- [TikTok Creator Academy](https://www.tiktok.com/creator-academy) (guide). Format, length and creator-program rules from the platform.

## Editing craft
- [Blender manual: Video Sequence Editor](https://docs.blender.org/manual/en/latest/video_editing/index.html) (documentation). Cutting, transitions and titles explained step by step (the manual is read, Blender itself is GPL and is not used by Rick).
- [FFmpeg documentation](https://ffmpeg.org/documentation.html) (documentation). Trimming, joining, scaling, captions and encoding from a command line. LGPL: only unmodified and only inside Rick Studio (personal use).
- [WebVTT specification](https://www.w3.org/TR/webvtt1/) (documentation). The caption file format.
- [Colin and Samir / creator advice (link only)](https://www.youtube.com/@ColinandSamir) (talk). Working creators explain hooks, pacing and retention; watch for the pattern, never copy.

## Captions and audio (license-safe)
- [Whisper](https://github.com/openai/whisper) (tool). Speech-to-text for captions; runs locally.
- [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (tool). A fast C++ port that runs well on a CPU or GPU.
- [YouTube Audio Library](https://www.youtube.com/audiolibrary) (assets). Free music and sound effects; each track lists its license (check attribution rules).
- [Pexels license](https://www.pexels.com/license/) (platform policy). Free photos and videos; what is and is not allowed.
- [Pixabay content license](https://pixabay.com/service/license-summary/) (platform policy). Free photos, video and music; read the limits before using.
- [Kenney assets (CC0)](https://kenney.nl/assets) (assets). Free sound effects and images with no restrictions.
- [Blender Studio open movies](https://studio.blender.org/films/) (assets). Full open films with source files to study how professional edits are built.

## Generation (waits for the 3090s)
- [Hugging Face: video generation models](https://huggingface.co/models?pipeline_tag=text-to-video) (documentation). Where open video models are listed; every model's license is checked before use (see the VIDEO MODELS research).
- [Open-Sora (code)](https://github.com/hpcaitech/Open-Sora) (code to read). An open video-generation project; weights are licensed separately and checked first.

## License ledger (code, assets and tools)
| Item | Link | What | License | May be copied or used by Rick |
|---|---|---|---|---|
| Whisper | https://github.com/openai/whisper | tool | MIT | yes, record it first |
| whisper.cpp | https://github.com/ggml-org/whisper.cpp | tool | MIT | yes, record it first |
| YouTube Audio Library | https://www.youtube.com/audiolibrary | assets | Per track (record it) | only items whose own license is allowed |
| Kenney assets (CC0) | https://kenney.nl/assets | assets | CC0-1.0 | yes, record it first |
| Blender Studio open movies | https://studio.blender.org/films/ | assets | CC-BY-4.0 (attribution required) | yes, record it first |
| Open-Sora (code) | https://github.com/hpcaitech/Open-Sora | code to read | Apache-2.0 (code); check weights | read here; copy only with the license recorded |

Links checked on 2026-10-21 (`node scripts/rick-reference-links.mjs` re-checks them; each answered, apart from two sites that block scripts but open in a browser: Pexels and Pixabay). Count: 18 references.
