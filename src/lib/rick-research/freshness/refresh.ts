/**
 * Stage 11 — content fingerprint + refresh outcome helpers.
 * Refresh creates NEW evidence; never mutates historical evidence.
 */
import { createHash } from "node:crypto";
import type {
  ContentRefreshOutcome,
  ContentRefreshStatus,
  ResearchEvidence,
  ReusedEvidenceReference,
  HistoricalReuseDecision,
  FreshnessAssessment,
} from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";

/** Normalized content fingerprint for PAGE_CONTENT (not truth evidence). */
export function contentHashFromText(text: string): string {
  const normalized = text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^\w\s.%$/-]/g, "")
    .trim();
  return createHash("sha256").update(normalized).digest("hex").slice(0, 24);
}

export function evidenceContentHash(evidence: ResearchEvidence): string | undefined {
  const existing = evidence.metadata?.contentHash;
  if (typeof existing === "string" && existing) return existing;
  const text = evidence.rawEvidence ?? evidence.excerpt ?? "";
  if (!text.trim()) return undefined;
  return contentHashFromText(text);
}

export type CompareContentOpts = {
  sourceRunId: string;
  sourceEvidenceId: string;
  oldEvidence: ResearchEvidence;
  /** New fetch text (page body). */
  newText?: string;
  requestedUrl?: string;
  finalUrl?: string;
  httpStatus?: number;
  newEvidenceId?: string;
  assessedAt?: string;
};

export function compareHistoricalContent(
  opts: CompareContentOpts,
): ContentRefreshOutcome {
  const assessedAt = opts.assessedAt ?? nowIso();
  const warnings: string[] = [];
  const oldHash = evidenceContentHash(opts.oldEvidence);
  let status: ContentRefreshStatus = "SKIPPED";
  let newHash: string | undefined;

  if (opts.httpStatus === 404) {
    status = "SOURCE_NO_LONGER_AVAILABLE";
    warnings.push("Historical URL returned 404 — historical evidence preserved");
  } else if (opts.httpStatus != null && opts.httpStatus >= 400) {
    status = "FETCH_FAILED";
    warnings.push(`Refresh fetch failed with HTTP ${opts.httpStatus}`);
  } else if (
    opts.finalUrl &&
    opts.requestedUrl &&
    opts.finalUrl !== opts.requestedUrl
  ) {
    // May still have content — check hash if present
    if (opts.newText != null) {
      newHash = contentHashFromText(opts.newText);
      status =
        oldHash && newHash === oldHash ? "UNCHANGED" : "CONTENT_CHANGED";
      if (status === "CONTENT_CHANGED") {
        warnings.push("CONTENT_CHANGED after redirect — both versions preserved");
      }
    } else {
      status = "REDIRECTED";
    }
    warnings.push(
      `Redirect: ${opts.requestedUrl} → ${opts.finalUrl}`,
    );
  } else if (opts.newText != null) {
    newHash = contentHashFromText(opts.newText);
    if (oldHash && newHash === oldHash) {
      status = "UNCHANGED";
    } else if (oldHash) {
      status = "CONTENT_CHANGED";
      warnings.push("CONTENT_CHANGED — old and new evidence both retained; no winner selected");
    } else {
      status = "CONTENT_CHANGED";
      warnings.push("No prior contentHash — treating as changed/new snapshot");
    }
  } else {
    status = "FETCH_FAILED";
    warnings.push("No new content returned");
  }

  return {
    id: newResearchId("refresh"),
    sourceRunId: opts.sourceRunId,
    sourceEvidenceId: opts.sourceEvidenceId,
    requestedUrl: opts.requestedUrl ?? opts.oldEvidence.url,
    finalUrl: opts.finalUrl,
    status,
    oldContentHash: oldHash,
    newContentHash: newHash,
    newEvidenceId: opts.newEvidenceId,
    assessedAt,
    warnings,
  };
}

/**
 * Build a reuse reference for a new run. Does not mutate the source run/evidence.
 */
export function buildReusedEvidenceReference(opts: {
  sourceRunId: string;
  evidence: ResearchEvidence;
  decision: HistoricalReuseDecision;
  freshness?: FreshnessAssessment;
  reusedAt?: string;
}): ReusedEvidenceReference {
  return {
    sourceRunId: opts.sourceRunId,
    sourceEvidenceId: opts.evidence.id,
    reusedAt: opts.reusedAt ?? nowIso(),
    originalRetrievedAt: opts.evidence.retrievedAt,
    originalDataKind: opts.evidence.dataKind,
    reuseDecision: opts.decision,
    freshness: opts.freshness,
  };
}

/**
 * Create a NEW evidence object from a refresh fetch (new id + retrievedAt).
 * Does not mutate oldEvidence.
 */
export function createRefreshedEvidence(opts: {
  oldEvidence: ResearchEvidence;
  runId: string;
  text: string;
  retrievedAt?: string;
  finalUrl?: string;
  httpStatus?: number;
}): ResearchEvidence {
  const retrievedAt = opts.retrievedAt ?? nowIso();
  const hash = contentHashFromText(opts.text);
  return {
    id: newResearchId("evidence"),
    runId: opts.runId,
    query: opts.oldEvidence.query,
    title: opts.oldEvidence.title,
    sourceName: opts.oldEvidence.sourceName,
    sourceType: opts.oldEvidence.sourceType,
    url: opts.finalUrl ?? opts.oldEvidence.url,
    dataKind: "LIVE",
    retrievedAt,
    excerpt: opts.text.slice(0, 480),
    rawEvidence: opts.text.slice(0, 50_000),
    claims: [],
    metadata: {
      evidenceKind: "PAGE_CONTENT",
      contentHash: hash,
      refreshedFromEvidenceId: opts.oldEvidence.id,
      refreshedFromRunHint: opts.oldEvidence.runId,
      httpStatus: opts.httpStatus,
      requestedUrl: opts.oldEvidence.url,
      finalUrl: opts.finalUrl ?? opts.oldEvidence.url,
    },
  };
}
