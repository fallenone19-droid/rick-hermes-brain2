---
title: AI video generation (Rick Studio)
type: knowledge
status: DRAFT stage A (research only, no installs, no spending)
written_by: Claude Code
roadmap_item: rick-studio-video-model
follows: _SKILL-NOTE-TEMPLATE.md, research-method.md, platform-policy.md
---

# AI video generation (Rick Studio)

```yaml
area: video-generation
manager: agent_director
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-16
next_review_due: 2027-01-14
confidence: low           # secondhand web research; the official model cards still need to be read before use
has_real_results: no
```

## 1. What this is and how it makes money
- Rick Studio makes short videos by generating clips with an open video model (Wan 2.2) and cutting them together in our own editor (a rebranded OpenReel Video fork, MIT). Customers are YouTube/Shorts/TikTok audiences and, later, Runelock Labs clients who want video.
- Cost per clip on our own GPU is electricity only. No money number exists yet: `unknown` until the dual-3090 PC runs a real batch. Milestone served: first $100, then recurring income, through the video lanes in `video-editing.md`.

## 2. The playbook (default "quality + speed" pipeline, Michael approved 2026-10-16)
1. **Shot list** (local model). Done = numbered shots, each with prompt, length (about 5 s) and size.
2. **Start image per shot** with FLUX.1 schnell, the same character and look across shots (reuse the seed and a short style line).
3. **Three fast drafts per shot** at 480p with a few-step LoRA (Wan2.2-Lightning, 4 steps).
4. **Score the drafts** with the video eval rubric (`docs/RICK-STUDIO-PLAN.md` in the rick-studio repo); keep the best. Fail closed: if scoring is unavailable nothing is kept as "best".
5. **Final render of the winner**: more steps, 720p.
6. **Upscale** (Real-ESRGAN) and **interpolate** 16 to 30/60 fps (RIFE).
7. **Edit in Rick Studio**: cuts, color, stabilization, captions, voice (Kokoro or Chatterbox), music (ACE-Step). Export per platform. Publishing is a RED gate.
- **Quick** (Create panel, chat default) = steps 2 and 3, one draft, no scoring or final: seconds, not minutes. **Best** = all seven steps.
- Speed levers: few-step LoRAs, generate low then upscale, one clip per 3090 in parallel, night-shift batches, draft then final. The RTX 3090 (Ampere) has no FP8 compute, so quantization saves memory, not much speed.
- Quality levers: image-to-video from a strong start frame, best of three drafts, interpolation and upscaling, our own style LoRA, and the prompts and settings that score best saved here every week.
- Personal Studio jobs (Command Center Studio tab, Rick chat) use the same pipeline, are private and never published. Until the 3090 PC exists they wait with status "waiting for GPU".
Stage A (now): this note, the plan, the editor fork, the control layer, the mocked Wan client. Stage B starts when Michael says the 3090 PC is built or picks cloud GPU credits.

## 3. Tools and cost per unit (licenses read from the primary source, checked 2026-10-16)
| Step | Component | License | Source of the check | Notes |
|---|---|---|---|---|
| Video model | Wan 2.2 (TI2V-5B first; A14B later) | Apache-2.0 | Hugging Face API card for Wan-AI/Wan2.2-TI2V-5B-Diffusers | runs through `diffusers`, not ComfyUI |
| Backup video model | Mochi 1 | Apache-2.0 | Hugging Face card genmo/mochi-1-preview | |
| Few-step LoRA | Wan2.2-Lightning (lightx2v) | Apache-2.0 | Hugging Face card lightx2v/Wan2.2-Lightning | official diffusers pipelines did not load these LoRAs when last checked: re-test at stage B |
| Start images | FLUX.1 schnell | Apache-2.0 | Hugging Face card black-forest-labs/FLUX.1-schnell (access is "gated: auto", accept the conditions once) | NOT FLUX.1 dev (non-commercial) |
| Upscale | Real-ESRGAN | BSD-3-Clause | LICENSE file in xinntao/Real-ESRGAN | no separate weights license is stated; keep the notice |
| Interpolation | Practical-RIFE | MIT (code and trained models) | LICENSE and README in hzwer/Practical-RIFE | README: trained models are under the same MIT license |
| Voice | Kokoro-82M | Apache-2.0 | Hugging Face card hexgrad/Kokoro-82M, LICENSE in hexgrad/kokoro | |
| Voice | Chatterbox | MIT | LICENSE in resemble-ai/chatterbox | |
| Music | ACE-Step v1 (Apache-2.0) and v1.5 (MIT) | permissive | LICENSE files in ace-step/ACE-Step and ace-step/ACE-Step-1.5 | the roadmap said Apache for all; v1.5 is MIT, both are allowed |
| Editor | Rick Studio (OpenReel fork) | MIT | LICENSE | dependency problems: see `docs/LICENSE-AUDIT.md` in the rick-studio repo |
| LoRA training | ai-toolkit (MIT), DiffSynth-Studio (Apache-2.0) | | third-party docs, repo LICENSE files still to read | musubi-tuner and diffusion-pipe: not verified, do not use yet |
Rule reminder: record each of these in the asset library (kind `model` or `software`, `weightsLicenseName`) before first use. Cost target: under $0.10 per finished 30 s video once local; `unknown` how close we get.

## 4. Platform rules (dated)
| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| YouTube / TikTok / Meta | label realistic AI-generated content | see `platform-policy.md` | 2026-10-16 | CHECK against `rick-platform-policy-watch` before the first upload |
Everything else: see `platform-policy.md`; nothing here overrides it.

## 5. Quality checklist
Prompt matches shot; no morphing or jitter; start image consistency; sharp, no garbled text; timing fits the cut; captions in sync; no real person, logo or copyrighted character; AI disclosure set. Fails are regenerated or dropped.

## 6. Compliance checklist
License check recorded in the asset library for every tool and model (kind `software`/`model`, weights license separate). Keep Apache notices. Do not use "Wan" or "OpenReel" in product names. No training on material we do not own or license. Publishing = RED gate.

## 7. Reusable templates and prompts
None yet. First to write: shot-list template, start-image prompt template, the 10-prompt fixed eval set.

## 8. Teardowns
No data yet: no channel has been studied. Follow `research-method.md` when the first video lane starts.

## 9. Experiments log
Empty on purpose (no GPU, no clips yet). `has_real_results: no`.

## 10. What we have learned (rules)
- `[RESEARCH]` Wan 2.2 TI2V-5B fits a 24 GB card only with CPU offload and memory-saving settings; a reported run on an RTX 4090 completed all 50 steps (about 9 minutes for a 5 s 720p clip) and then ran out of memory at the final decode without them. (source: secondhand benchmark write-ups via web search, checked 2026-10-16; confidence low)
- `[RESEARCH]` Mochi 1: official model card gives about 22 GB VRAM for the bf16 example with `enable_model_cpu_offload()` and `enable_vae_tiling()`. (source: huggingface.co/genmo/mochi-1-preview and Diffusers docs, checked 2026-10-16; confidence medium)
- `[RESEARCH]` LoRA training for Wan 2.2: ai-toolkit baseline about 24 GB with quantization, 48 GB comfortable; musubi-tuner recommends 24 GB or more for video. (source: RunComfy guides, third-party docs, checked 2026-10-16; confidence low)

## 11. Unverified and open questions
1. ~~Wan license~~ Done 2026-10-16: the Hugging Face card for Wan2.2-TI2V-5B-Diffusers says Apache-2.0. Still to read for the A14B repos before downloading them.
2. Exact VRAM and speed on dual RTX 3090 (24 GB each, no NVLink assumed): measure at stage B.
3. LICENSE files of musubi-tuner and diffusion-pipe.
4. Allowed upscaler/interpolator (check licenses of RIFE, Real-ESRGAN variants).
5. Out by Michael's rule, not to be used: LTX-2.x, HunyuanVideo, OpenChatCut (AGPL), ComfyUI inside Rick Studio. LTX Desktop, Rendiv, Frame: not needed; only look if the rule changes.
6. Which 3090 PC parts and when (Michael).

## 12. Hand-offs
Feeds `video-editing.md` (editing and publishing), `short-videos`/`long-form-youtube` lanes, `asset-library.md` (license records), `platform-policy.md`. Depends on `rick-hybrid-compute` (local first), the license rule, `rick-evals`.

## Update log
| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-16 | Claude Code | Default quality+speed pipeline and verified component licenses (primary sources); Quick/Best modes | Michael approved the pipeline 09:50 |
| 2026-10-16 | Claude Code | First draft from web research; models limited to Wan 2.2 and Mochi 1 by the 10-15 license rule | Rick Studio stage A |
