# Open-source toolkit (roadmap item #23)

Every tool Rick may adopt, in Michael's order, with the license read from the project's own LICENSE file or model card on 2026-10-16. `TOOLKIT.json` is the list; `src/lib/rick-compute-routing/toolkit.test.ts` checks that every entry passes the asset-library license rule.

Order: (1) evals: promptfoo first (MIT, Node/TypeScript) for `rick-evals`, DeepEval (Apache-2.0) as the Python alternate; (2) voices and speech: Kokoro, Chatterbox, faster-whisper; (3) local coding workers on the 3090s: OpenHands, Aider, Cline with Qwen3-Coder; (4) the rest: FLUX.1 schnell, ACE-Step, Phaser, Godot, Qdrant or Chroma, Langfuse, browser-use, Playwright, Unsloth, Axolotl; (5) model serving: vLLM, Ollama, ExLlamaV2; (6) the brain model candidates.

Traps found while checking (a top-level LICENSE hides these):
- **Unsloth**: the core library is Apache-2.0, but the `studio/` app is AGPL-3.0. Use the core pip library only.
- **Axolotl**: core Apache-2.0, but everything under `src/axolotl/integrations/` is under the Axolotl Community License. Do not use those plugins until each one is read.
- **Langfuse**: MIT except the `ee/` folders.

Nothing here is installed: this is a license-checked shopping list. Adopting a tool means: re-read its license, add it to the asset library (`kind: "software"` or `"model"`, with `modifiedByUs: false` where MPL applies), then install. No spending, no downloads of model weights without Michael.
