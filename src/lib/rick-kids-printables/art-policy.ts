/**
 * Printable art provenance — production art must be self-made, licensed, or local/Ollama.
 */
import type { ArtProvenance, BlockedArtProvider } from "./contracts";

const BLOCKED: ReadonlySet<string> = new Set([
  "openai",
  "anthropic",
  "midjourney",
  "dalle",
  "dall-e",
  "gpt-4",
  "gpt-4o",
  "gpt-image",
  "premium_cloud",
  "cursor_cloud_image",
  "stable-diffusion-api-cloud",
]);

export function normalizeProvider(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

export function isBlockedArtProvider(
  provider: string | null | undefined,
): boolean {
  const p = normalizeProvider(provider);
  if (!p) return false;
  if (BLOCKED.has(p)) return true;
  return /openai|anthropic|midjourney|dall-?e|premium/.test(p);
}

export function assertProductionArtAllowed(opts: {
  provenance: ArtProvenance;
  provider?: string | null;
  model?: string | null;
}): void {
  if (opts.provenance === "fixture" || opts.provenance === "self_made") return;
  if (opts.provenance === "licensed") return;
  if (opts.provenance === "ollama_local") {
    if (isBlockedArtProvider(opts.provider)) {
      throw new Error(
        `ART_POLICY_BLOCKED: provider ${opts.provider} is not allowed for production printables.`,
      );
    }
    const m = normalizeProvider(opts.model);
    if (m && /gpt|claude|dall|midjourney/.test(m)) {
      throw new Error(
        `ART_POLICY_BLOCKED: model ${opts.model} is not allowed for production printables.`,
      );
    }
    return;
  }
  throw new Error(`ART_POLICY_BLOCKED: unknown provenance ${opts.provenance}`);
}

export function blockedProviderLabel(p: BlockedArtProvider): string {
  return p;
}
