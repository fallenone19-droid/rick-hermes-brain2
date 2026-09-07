/**
 * PAGE_FETCH contracts (Rick Eyes Stage 4).
 * Provider-neutral — adapters own HTTP; callers use these shapes.
 */
import type { ResearchEvidence } from "@/lib/rick-research/types";

export type PageFetchRequest = {
  url: string;
  runId: string;
  query?: string;
  timeoutMs?: number;
  /** Link to Stage 3 search evidence that discovered this URL. */
  discoveredFromEvidenceId?: string;
  /** Search-provider title (not page-verified). */
  searchTitle?: string;
};

export type PageFetchStatus =
  | "SUCCESS"
  | "NO_CONTENT"
  | "BLOCKED"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "INVALID_URL"
  | "BLOCKED_PRIVATE_TARGET"
  | "UNSUPPORTED_CONTENT"
  | "INVALID_RESPONSE"
  | "OVERSIZED";

export type ExtractedPage = {
  url: string;
  finalUrl: string;
  title?: string;
  retrievedAt: string;
  contentType?: string;
  text: string;
  textLength: number;
  truncated: boolean;
  metadata?: Record<string, unknown>;
};

export type PageFetchResult = {
  status: PageFetchStatus;
  provider: string;
  requestedUrl: string;
  finalUrl?: string;
  retrievedAt: string;
  httpStatus?: number;
  contentType?: string;
  bytesRetrieved?: number;
  durationMs?: number;
  page?: ExtractedPage;
  evidence?: ResearchEvidence;
  warning?: string;
  errorMessage?: string;
};

export type PageFetchAdapter = {
  id: string;
  provider: string;
  fetchPage(req: PageFetchRequest): Promise<PageFetchResult>;
};

/** Defaults — documented in Stage 4 report. */
export const PAGE_FETCH_TIMEOUT_MS = 12_000;
export const PAGE_FETCH_MAX_BYTES = 1_500_000; // 1.5 MB response body cap
export const PAGE_FETCH_MAX_REDIRECTS = 5;
export const PAGE_FETCH_MAX_TEXT_CHARS = 40_000; // downstream text cap
export const PAGE_FETCH_MIN_USEFUL_CHARS = 40;
export const PAGE_FETCH_CONCURRENCY = 4;
export const PAGE_FETCH_DEFAULT_MAX_PAGES = 5;

export const PAGE_FETCH_SOURCE_ID = "web_page_fetch";
export const PAGE_FETCH_PROVIDER = "http_page_fetch";
