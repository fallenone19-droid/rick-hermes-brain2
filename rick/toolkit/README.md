# Rick Toolkit (roadmap item #23, Rick's own versions)

One thin layer per capability, so Rick calls `rick-evals`, `rick-voice`, `rick-memory` and never a vendor name. Which engine sits behind a name is one line in `toolkit.config.json`.

- `src/lib/rick-toolkit/` is the interface Rick calls (TypeScript): config, status rows, and one module per capability.
- `rick/toolkit/<capability>/` holds pinned requirements, runner scripts and notes for each engine.
- `toolkit.config.json`: capability -> main engine, fallbacks, pinned versions, license, whether it needs a GPU.
- `ASSETS.json`: asset-library records for every installed engine (license re-read at the pinned version).
- `NOTICE.md`: attribution for the open-source engines used.

Every capability has: mock mode (answers without any engine), a status row (`installed` / `waiting_for_gpu` / `error`), and tests. `npx tsx scripts/rick-toolkit-status.mts` prints the rows and writes `%HERMES_HOME%/rick-toolkit/status.json` for Health.

Install rules: **scan the whole dependency tree, not just the top-level LICENSE** (`src/lib/rick-toolkit/license-scan.ts`, run by the tests): copyleft and LGPL libraries hide in optional and transitive dependencies (promptfoo pulls sharp's LGPL libvips, Kokoro pulls GPL espeak-ng). Pinned versions only; npm with `--ignore-scripts --omit=optional` (set in `.npmrc`); Python wheels with sha256 checked or `uv pip install name==x.y.z`; Python tools live in `~/.rick-toolkit/venvs/<capability>` (outside git); no CUDA installs and no model weights over 5 GB without Michael's OK; excluded folders stay excluded (Unsloth `studio/`, Axolotl `src/axolotl/integrations/`, Langfuse `ee/`).

## rick-evals (group 1)

Main engine **promptfoo 0.123.1** (MIT), backup **DeepEval 4.2.7** (Apache-2.0), and the in-repo graders (`src/lib/rick-evals`) as the last fallback. The text areas (code, books, video scripts, research) share one rubric file, `evals/rubrics.json`, so both engines judge the same way. The `listings` area is structured and stays in the in-repo graders. The engines run Rick's existing golden candidates through a no-model `echo` provider: no model, key, account or network is involved.

Install on a new PC:

```bash
cd rick/toolkit/evals && npm ci   # .npmrc sets omit=optional and ignore-scripts: do not override
uv venv ~/.rick-toolkit/venvs/evals && uv pip install --python ~/.rick-toolkit/venvs/evals/bin/python -r requirements.txt
```

## rick-hear and rick-voice (group 2)

- **rick-hear**: speech to text. Engine `whispercpp` (pywhispercpp 1.5.1, MIT, CPU, `base.en` model 148 MB). WAV in (the runner reads it with the standard library, no ffmpeg). Proven: it transcribes the bundled fixture exactly.
  Why not faster-whisper (the original pick)? It needs PyAV, and PyAV's wheel bundles LGPL FFmpeg, gnutls and lame libraries. The config keeps it as a **blocked** engine with that reason.
- **rick-voice**: text to WAV. Mock mode works (silent WAV). **No engine runs yet.** Kokoro is blocked: its English pipeline imports `misaki.espeak` at startup, which needs `phonemizer-fork` (GPL-3.0) and espeak-ng (GPL-3.0), and misaki needs `num2words` (LGPL); verified that Kokoro does not start without them. Chatterbox (MIT) is configured for the 3090 PC, but its dependency tree must pass the license scan before it is switched on. The status row shows `error: license_blocked` until Michael decides.

```bash
uv venv --python 3.12 ~/.rick-toolkit/venvs/hear && uv pip install --python ~/.rick-toolkit/venvs/hear/bin/python -r rick/toolkit/hear/requirements.txt
```

## rick-memory and rick-trace (group 3)

- **rick-memory**: `memoryStore` / `memorySearch` / `memoryCount` over embedded **Chroma 1.5.9** (Apache-2.0). Picked over Qdrant because it runs inside the Python process: no server, no Docker (none on this PC). Data lives in `%HERMES_HOME%/rick-toolkit/memory`. Embeddings are offline feature hashing (lexical similarity, no model download, deterministic); a semantic embedder (Ollama nomic-embed-text, which this PC has on the Windows side but WSL cannot reach, or ONNX MiniLM) replaces `embed()` in `memory/memory_runner.py` without changing the interface. Qdrant is a blocked "framework only" engine for the 3090 PC.
- **rick-trace**: `trace({jobId, event, detail})` appends one redacted JSON line to `%HERMES_HOME%/rick-toolkit/trace/YYYY-MM-DD.jsonl` (API keys, tokens, `password=...` are replaced by `[redacted]`). Langfuse (core only, never `ee/`) is a blocked "framework only" engine: self-hosting needs Docker.
- Nothing is hooked to jobs, lessons or skills yet (group 8, read-only first).

```bash
uv venv --python 3.12 ~/.rick-toolkit/venvs/memory && uv pip install --python ~/.rick-toolkit/venvs/memory/bin/python -r rick/toolkit/memory/requirements.txt
~/.rick-toolkit/venvs/memory/bin/python -I rick/toolkit/license_scan.py   # must print []
```

## rick-research (group 4)

`readPage(url)`: Playwright + headless Chromium load **one page** and return title, text and links. **Read only**: it never clicks, types, submits a form or logs in, so it cannot do outreach. `checkResearchUrl` refuses anything but public http(s) (no credentials in the URL, no localhost / private / link-local hosts, no file:// unless a test opts in; hosts are checked by name, not DNS).

`browser-use` (agent-style browsing) is **installed but not wired**: it needs a cloud model key and the $5/week research cap, and its dependencies include posthog telemetry and a cloud SDK. Wiring is group 8, after the cap is enforced in code.

Chromium needs a few system libraries; on this PC (no root) they are unpacked from Ubuntu packages into `~/.rick-toolkit/syslibs` (libnss3, libnspr4, libasound2t64) and `readPage` adds them to `LD_LIBRARY_PATH` itself.

```bash
uv venv --python 3.12 ~/.rick-toolkit/venvs/research && uv pip install --python ~/.rick-toolkit/venvs/research/bin/python -r rick/toolkit/research/requirements.txt
PLAYWRIGHT_BROWSERS_PATH=~/.rick-toolkit/browsers ~/.rick-toolkit/venvs/research/bin/python -m playwright install --only-shell chromium && rm -rf ~/.rick-toolkit/browsers/ffmpeg-*
~/.rick-toolkit/venvs/research/bin/python -I rick/toolkit/license_scan.py   # must print []
```

## rick-code (group 5)

- **Aider 0.86.2** (Apache-2.0) is installed. `buildAiderArgs` is the only way Rick builds an Aider command: analytics off, no update checks, no auto-commits, no `.gitignore` edits, `--dry-run` on unless a task turns it off, files can never be flags. `repoMap(dir)` runs Aider's repo map (tree-sitter, **no model call**, nothing written, no commit) and is proven on a sandbox git repo.
- **mini-swe-agent 2.4.6** (MIT) is installed in its own venv `~/.rick-toolkit/venvs/code-mini` (81 packages, whole tree scanned 2026-10-26, no copyleft; see ASSETS.json). It is the first agent of the local workers pilot (Michael, 2026-10-26) and is **not wired**: nothing launches it yet.
- A dry run that calls a model waits for a model WSL can reach: this PC's Ollama runs on the Windows side and WSL cannot connect to it, and there are no cloud keys (no accounts, no spending). It runs on the 3090 PC.
- **Not wired**: nothing here launches a coding worker. Wiring Aider / OpenHands / Cline into worker launching is the core loop (RED gate, Michael approves separately).
- The OpenHands **app** (`openhands-ai`) is license-**blocked** (its dependencies include GPL and LGPL libraries); the **OpenHands SDK** (`openhands-sdk`, MIT) is a framework-only row for the 3090 PC; Cline is a VS Code extension, also framework only. Qwen3-Coder is a model for the 3090 PC.
- `unavailable` (not a license problem: Docker, a GPU PC, a key) is a separate marker from `blocked` (a dependency license problem).

```bash
uv venv --python 3.12 ~/.rick-toolkit/venvs/code && uv pip install --python ~/.rick-toolkit/venvs/code/bin/python -r rick/toolkit/code/requirements.txt
~/.rick-toolkit/venvs/code/bin/python -I rick/toolkit/license_scan.py   # must print []
```

```bash
~/.local/bin/python3.12 -m venv ~/.rick-toolkit/venvs/code-mini && ~/.rick-toolkit/venvs/code-mini/bin/pip install -r rick/toolkit/code-mini/requirements.txt
~/.rick-toolkit/venvs/code-mini/bin/python -I rick/toolkit/license_scan.py   # must print []
npx tsx scripts/rick-toolkit-export-licenses.mts   # rewrites rick/toolkit/code-mini/dependency-licenses.json from the venv; read the unknown rows and update ASSETS.json
```

## rick-games (group 6a)

- **Phaser 4.2.1** (MIT) starter in `games/phaser-starter`: a square you steer, coins to collect, a score, drawn only with shapes (no copyrighted art, fonts or sounds). `checkPhaserGame()` loads it in headless Chromium (through the research venv) and proves it runs: the player moves, a coin is collected, no page errors.
- **Godot 4.7.2** (MIT) installed as a portable Windows app in `C:\Users\falle\Tools\Godot\4.7.2` (release zip sha512 verified). `runGodotHeadless(projectDir, "res://check.gd")` runs a script headless and reads its output. Starter project: `games/godot-starter`. **Export templates are not installed**: their notices have to be read before any export. Godot's third-party notices (`games/godot-starter/licenses/COPYRIGHT.txt`) must travel with any game we ship.

```bash
cd rick/toolkit/games/phaser-starter && npm ci   # .npmrc: omit=optional, ignore-scripts
```

## rick-upscale (group 6b)

- **Smooth (works now)**: `interpolateFrame(a, b, out)` makes the in-between frame of two images with **RIFE** (rife-ncnn-vulkan 20221029, MIT, model rife-v4.6 17 MB). It is a Windows program driven from WSL and **ran on the AMD RX 6600 XT through Vulkan**: test squares at x=16 and x=40 give a middle frame with the square at x=28. Files are staged under `C:\Users\falle\Tools\tmp` and copied back. Video in and out needs ffmpeg (not installed here); the Rick Studio pipeline feeds frames.
- **Sharpen (waiting for Michael)**: Real-ESRGAN's ncnn-vulkan code is MIT and its repo BSD-3-Clause, but the **pretrained model weights have no license statement of their own**, and the rule checks weights separately (unknown is refused). Nothing was downloaded. A possible alternative to check (not verified yet): waifu2x-ncnn-vulkan, which is anime-oriented.
- Licenses of both tools are copied to `upscale/licenses/`.

## rick-image, rick-music, rick-video (group 6c, framework only: waiting for the 3090 PC)

| Name | Engine | State here | Notes |
|---|---|---|---|
| rick-image | FLUX.1 schnell via diffusers (Apache-2.0, repo gated: accept the terms once) | `waiting_for_gpu` | `image/flux_runner.py` is written but **not run**; about 24 GB of weights, needs Michael's OK before download |
| rick-music | ACE-Step (Apache-2.0) | `waiting_for_gpu` | the runner is written on the 3090 PC after the dependency tree passes the license scan |
| rick-video | Wan 2.2 (main), Mochi 1 (fallback), through the existing rick-studio `services/wan-clip` | `waiting_for_gpu` | this wrapper will call that service; weights need Michael's OK |

Each has mock mode (a real placeholder PNG / WAV; video writes a marked `.mp4.mock` file because there is no ffmpeg here), argument checks, and refuses with `waiting_for_gpu` when no GPU is present. Licenses were read from the repositories and Hugging Face model cards on 2026-10-16: Wan 2.2 repo and weights Apache-2.0, Mochi 1 repo and weights Apache-2.0, FLUX.1 schnell Apache-2.0. **Dependency trees are not scanned yet**: the 3090 install scripts (group 7) run `license_scan.py` and stop on a flag.

## rick-brain, rick-train and the 3090 install scripts (group 7)

- **rick-brain**: `brainChat` and `brainHealth` talk to a local OpenAI-compatible server (vLLM main, Ollama and ExLlamaV2 as fallbacks; models Qwen3 32B and Qwen3 30B-A3B). The client only talks to this machine or a private network (`checkBrainUrl`): prompts never leave through it; cloud routing is #22's job. `brainHealth` never throws, so #22 can use it as `localAvailable`. Tested against a local stub server (health, chat body, errors, dead server). The real engine waits for the 3090 PC. This PC's Ollama is Windows-side and WSL cannot reach it; its `llama3` model (Llama community license) must not be used by Rick.
- **rick-train**: `planTrainJob` builds a validated LoRA job spec (allowed Apache-2.0 base models only, `.jsonl` dataset, output inside a root, sane hyperparameters; excluded folders refused) and `runTrainJob` waits for the GPU. Engine **TRL + PEFT** (Apache-2.0). **Unsloth and Axolotl are license-blocked**: their pip packages need `unsloth_zoo` (LGPL-3.0+) and `axolotl-contribs-lgpl` (LGPL); `studio/` (AGPL) and `integrations/` (Community License) stay out anyway.
- **`install-3090/`**: one reviewed script per GPU group (`brain.sh`, `train.sh`, `code.sh`, `image.sh`, `video.sh`), shared `lib.sh`. Dry-run first (`bash rick/toolkit/install-3090/brain.sh --dry-run`); a real run needs `--approved-by-checker`, pinned versions, `--michael-ok-weights` above 5 GB, and ends with the dependency license scan. Nothing has run on a GPU.

### Dependency-license findings (2026-10-16, PyPI metadata, direct and transitive)
| Package | Result |
|---|---|
| vllm 0.30.0 (177 packages) | no copyleft; NVIDIA's proprietary CUDA runtime libraries come with torch (cuda-toolkit, cudnn, nccl, nvshmem): needed on any NVIDIA box |
| trl, peft, exllamav2 0.3.2, ollama client | no copyleft |
| openhands-sdk | no copyleft by metadata; `agent-client-protocol` has no license metadata: read its LICENSE first |
| **openhands-ai** (the app) | **bashlex GPL-3.0+, html2text GPL-3.0+, pygithub LGPL** |
| **unsloth** | **unsloth_zoo LGPL-3.0+** |
| **axolotl** | **axolotl-contribs-lgpl LGPL** |
| **chatterbox-tts 0.1.7** | **pykakasi GPL-3.0+** |
| **kokoro / misaki[en]** | **phonemizer-fork GPL-3.0, espeak-ng GPL-3.0, num2words LGPL** |

## Wiring into Rick (group 8): adapters only, nothing launched

All of it is in `src/lib/rick-toolkit/integration.ts`, tested, and **none of it is called by the loop yet**: calling it from worker launching is a core-loop change (RED gate, a separate loop PR with Michael's approval).

- **#22 routing**: `routeWithToolkit(request)` asks `brainHealth` whether a local model server is answering and feeds that as `localAvailable` into the existing `routeRequest`. A live local server gives `local / LOCAL_DEFAULT`; no server, or a non-local URL, gives the cloud with `NO_LOCAL`. With `hermesHome` and `jobId` it writes a `route` trace line.
- **rick-trace**: `scripts/rick-toolkit-trace.mts --job <id> --event <name> [--detail k=v]` appends one redacted line. The loop PR will call it per job.
- **rick-evals**: `evalsCrossCheck()` runs the golden cases through the configured engine and through Rick's in-repo graders and checks they agree (a drift detector for the rubric port). The existing `rick-evals-run` script and Health row are unchanged.
- **rick-memory**: `indexKnowledge()` reads `lessons/LESSONS.md` and `RickVault/07 Knowledge/Skills/*.md` **read only** (never written; tested with a clean `git status`), chunks them at headings, and stores them in the toolkit's own Chroma folder; `searchKnowledge(query)` finds them. Lexical (hashing) embeddings for now.
