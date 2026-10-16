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

## 2. The playbook (stage A to B)
1. **Script and shot list** (local model). Done = numbered shots, each with prompt, length (about 5 s), and a start image.
2. **Start image per shot** for consistency (self-made or licensed only; no real people, no copyrighted characters).
3. **Wan 2.2 image-to-video** through Hugging Face `diffusers`, not ComfyUI (ComfyUI is GPL-3.0, refused by the license rule). One clip per GPU, night-shift batches.
4. **Upscale/interpolate** with MIT/Apache tools only (check each).
5. **Assemble in Rick Studio** (cuts, captions, voice, music) through the control layer; **export** per platform preset.
6. **Review** with the eval rubric (`docs/RICK-STUDIO-PLAN.md` in the rick-studio repo). Publishing is a RED gate for Michael.
Stage A (now): this note, the plan, the editor fork. Stage B starts when Michael says the 3090 PC is built or picks cloud GPU credits.

## 3. Tools and cost per unit
| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Video model | Wan 2.2 (TI2V-5B first; A14B later) | free | electricity | Apache-2.0 per secondhand sources |
| Backup model | Mochi 1 | free | electricity | Apache-2.0 (Diffusers docs) |
| Runner | Hugging Face `diffusers` | free | none | `WanPipeline`; Wan-AI/Wan2.2-TI2V-5B-Diffusers |
| Editor | Rick Studio (OpenReel fork, MIT) | free | none | see license audit in that repo |
| LoRA training | ai-toolkit (MIT), DiffSynth-Studio (Apache-2.0); musubi-tuner and diffusion-pipe: license NOT verified | free | GPU time | do not use until the LICENSE file is read |
Cost target: under $0.10 per finished 30 s video once local. `unknown` how close we get.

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
1. Read the official Hugging Face model cards for Wan-AI/Wan2.2-TI2V-5B-Diffusers and the A14B repos and copy the exact license text (the Apache-2.0 claim is secondhand). Who: Rick, stage A. 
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
| 2026-10-16 | Claude Code | First draft from web research; models limited to Wan 2.2 and Mochi 1 by the 10-15 license rule | Rick Studio stage A |
