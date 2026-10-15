/**
 * Puzzle content policy — procedural code only (zero AI cost per book).
 */
import type { BlockedContentProvider, ContentProvenance } from "./contracts";

const BLOCKED = new Set([
  "openai",
  "anthropic",
  "ollama",
  "ollama_cloud",
  "gpt",
  "claude",
  "premium_cloud",
  "cursor_cloud",
  "midjourney",
  "dalle",
]);

export function normalizeProvider(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

export function isBlockedContentProvider(provider: string | null | undefined): boolean {
  const p = normalizeProvider(provider);
  if (!p) return false;
  if (BLOCKED.has(p)) return true;
  return /openai|anthropic|ollama|gpt|claude|premium|cursor_cloud/.test(p);
}

export function assertProceduralContentAllowed(opts: {
  provenance: ContentProvenance;
  provider?: string | null;
}): void {
  if (opts.provenance === "fixture" || opts.provenance === "self_made") {
    if (opts.provider && isBlockedContentProvider(opts.provider)) {
      throw new Error(
        `CONTENT_POLICY_BLOCKED: provider ${opts.provider} — activity books must be pure code.`,
      );
    }
    return;
  }
  throw new Error(`CONTENT_POLICY_BLOCKED: unknown provenance ${opts.provenance}`);
}

export function blockedProviderLabel(p: BlockedContentProvider): string {
  return p;
}
