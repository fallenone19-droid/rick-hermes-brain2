/**
 * Content change detection — prefer normalized main content over raw HTML hash.
 */
import { createHash } from "node:crypto";
import type { ContentChangeKind } from "./types";
import { contentHashFromText } from "@/lib/rick-research/freshness/refresh";

/** Aggressive normalize for semantic/main-content compare. */
export function normalizeMainContent(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, " ")
    .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, " ")
    .replace(
      /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s*\d{0,4}/gi,
      " ",
    )
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^a-z0-9\s.%$/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizedContentHash(text: string): string {
  return createHash("sha256")
    .update(normalizeMainContent(text))
    .digest("hex")
    .slice(0, 24);
}

export function rawContentHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 24);
}

/** Stage-11-compatible evidence hash (same algorithm as freshness/refresh). */
export function evidenceCompatibleHash(text: string): string {
  return contentHashFromText(text);
}

export function classifyContentChange(opts: {
  oldRaw?: string;
  newRaw: string;
  oldNormalizedHash?: string;
  oldRawHash?: string;
}): {
  kind: ContentChangeKind;
  rawHash: string;
  normalizedHash: string;
  evidenceHash: string;
  previousRawHash?: string;
  previousNormalizedHash?: string;
} {
  const newRawHash = rawContentHash(opts.newRaw);
  const newNorm = normalizedContentHash(opts.newRaw);
  const evidenceHash = evidenceCompatibleHash(opts.newRaw);
  const prevRaw =
    opts.oldRawHash ?? (opts.oldRaw ? rawContentHash(opts.oldRaw) : undefined);
  const prevNorm =
    opts.oldNormalizedHash ??
    (opts.oldRaw ? normalizedContentHash(opts.oldRaw) : undefined);

  if (!prevNorm && !prevRaw) {
    return {
      kind: "FIRST_SEEN",
      rawHash: newRawHash,
      normalizedHash: newNorm,
      evidenceHash,
    };
  }
  if (prevNorm && prevNorm === newNorm) {
    if (prevRaw && prevRaw !== newRawHash) {
      return {
        kind: "CONTENT_UNCHANGED",
        rawHash: newRawHash,
        normalizedHash: newNorm,
        evidenceHash,
        previousRawHash: prevRaw,
        previousNormalizedHash: prevNorm,
      };
    }
    return {
      kind: "UNCHANGED",
      rawHash: newRawHash,
      normalizedHash: newNorm,
      evidenceHash,
      previousRawHash: prevRaw,
      previousNormalizedHash: prevNorm,
    };
  }
  if (prevNorm && prevNorm !== newNorm) {
    return {
      kind: "MEANINGFUL_CONTENT_CHANGED",
      rawHash: newRawHash,
      normalizedHash: newNorm,
      evidenceHash,
      previousRawHash: prevRaw,
      previousNormalizedHash: prevNorm,
    };
  }
  return {
    kind: "RAW_CHANGED",
    rawHash: newRawHash,
    normalizedHash: newNorm,
    evidenceHash,
    previousRawHash: prevRaw,
    previousNormalizedHash: prevNorm,
  };
}
