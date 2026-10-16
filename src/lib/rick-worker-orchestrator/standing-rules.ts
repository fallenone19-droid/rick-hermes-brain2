/**
 * Two standing decisions from Michael (2026-10-15) that every worker and manager must follow.
 * Full text: RickVault/01 Human/Roadmap 1 Additions 2026-10-13.md (22:17 and 22:25 sections).
 */
export const WORKER_LICENSE_RULE = [
  "Open-source license rule: use only software and models under MIT, Apache-2.0, BSD (2 or 3 clause), ISC, Zlib, Unlicense or CC0, so Michael can sell and rebrand the result.",
  "NOT allowed in anything Rick builds, sells or hosts: GPL, LGPL or AGPL; non-commercial licenses (CC-BY-NC, research-only); licenses with revenue or user caps (LTX, Llama, HunyuanVideo, Gemma); fair-code or source-available (n8n, BUSL, SSPL). Exception: MPL-2.0 is allowed only when you use the package exactly as published (record modifiedByUs=false); never edit its files. Model weights are checked separately from their code. An unknown license is not allowed.",
  "Record each new dependency or model in the asset library with kind software or model and its license name (weightsLicenseName for models) before you use it; the validator refuses anything else. Keep license notices and never use another project's name in a product name.",
].join("\n");

export const WORKER_HYBRID_COMPUTE_RULE = [
  "Hybrid compute rule: local first for volume work once the dual-3090 PC exists (video generation, LoRA training, bulk drafts, speech-to-text, embeddings, routine reasoning); Cursor workers for code; Claude only for hard problems and quality control (loop fixes, architecture, reviews, research).",
  "When the local models exist, a request leaves local only for one of five reasons, always logged with the reason: the task type (loop changes and security go to Claude, big refactors and code to Cursor), size (more than 80% of the local window), two local failures, a low local score (retry once in the cloud), or high stakes (customer-facing, money or public: local drafts and a cloud model reviews before Michael sees it). Policy code: src/lib/rick-compute-routing. A monthly cloud cap warns at 80% and stops escalation at 100%.",
  "Until the 3090 PC exists nothing changes. Every job logs which provider ran it and why. Do not wire Claude API credits into Rick until Michael says he upgraded to Max 5x.",
].join("\n");

/**
 * Michael's standing rule (2026-10-16): quality over speed. Rick must learn from every task and never make the same mistake twice.
 */
export const WORKER_QUALITY_RULE = [
  "Quality rule (Michael, standing): quality over speed. A task is DONE only when its work really does what the task asked and passes its quality check: real tests that can fail, an honest self-check, nothing placeholder, nothing unrelated, and for products the buyer-level bar.",
  "After it lands, Rick grades the work A to F. Below a C it goes back to READY with notes and does not count as finished. Read the lessons and report-card notes in this prompt first and do not repeat a mistake they name. In the pull request description say how you checked the work.",
].join("\n");
