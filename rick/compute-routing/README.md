# Hybrid compute routing (roadmap item #22, Michael 10-15 22:17 and 10-16 10:28)

Policy code: `src/lib/rick-compute-routing/routing.ts` (tests next to it). It decides where one request should run and why. It is **not wired to any job yet**: until the dual-3090 PC exists nothing changes and everything keeps running on Cursor, Claude Code, the OpenAI Supervisor and Ollama.

**GPU layout (when the PC exists):** GPU 1 = Rick's brain (a ~30B Apache model such as Qwen3 32B or 30B-A3B, later Rick's own fine-tune); GPU 2 = creative (Wan 2.2, FLUX, voices). At night both GPUs run video batches when little reasoning is needed. One giant model is not split across both cards by default.

**Serving:** vLLM (Apache-2.0) is the main server (many manager agents at once, OpenAI-compatible API); Ollama (MIT) is the simple fallback; ExLlamaV2 (MIT) only if single-user speed matters. All are in `rick/open-source-toolkit/TOOLKIT.json` with their licenses.

**Automatic escalation, local to cloud, per request, logged with the reason (order of checks in the code):**
1. Task type: loop changes and security go straight to Claude; big refactors and code go to Cursor.
2. Size: more than 80% of the local model's context window goes to the cloud.
3. Failure: two local failures on the same task go to the cloud.
4. Confidence: a local self-check or eval/Supervisor score below 0.6 retries once in the cloud.
5. Stakes: customer-facing, money or public work is drafted locally and a cloud model reviews it before it reaches Michael.

**Budget:** a monthly cloud cap. Warning at 80% (Health page), and at 100% cloud escalation stops and the request waits for Michael (ordinary local work continues). The Claude API credits join the cloud side only after Michael says he upgraded to Max 5x.

**Health page (later):** `shareSummary()` gives the local versus cloud share and the reasons; target about 90% local. Every job logs provider and reason (`routeLogLine()`), extending PR 595's provider logging.
