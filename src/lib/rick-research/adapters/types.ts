/**
 * General web-search provider contracts (Stage 3).
 * Adapters own provider-specific HTTP; callers use these shapes only.
 */
import type { ResearchEvidence } from "@/lib/rick-research/types";

export type GeneralWebSearchRequest = {
  query: string;
  maxResults?: number;
  country?: string;
  language?: string;
  freshness?: string;
  safeSearch?: boolean;
  /** Bound to a research run for evidence IDs. */
  runId: string;
};

export type GeneralWebSearchResult = {
  provider: string;
  query: string;
  retrievedAt: string;
  results: ResearchEvidence[];
  warnings: string[];
  /** Safe metadata only — never secrets. */
  providerMetadata?: Record<string, unknown>;
};

export type SearchProviderErrorCode =
  | "MISSING_CREDENTIALS"
  | "AUTHENTICATION_FAILED"
  | "RATE_LIMITED"
  | "PROVIDER_UNAVAILABLE"
  | "NETWORK_ERROR"
  | "INVALID_RESPONSE"
  | "INVALID_QUERY"
  | "NO_RESULTS"
  | "SECURITY_BLOCKED"
  | "PROVIDER_SECRET_SCOPE_VIOLATION"
  | "LIVE_RESEARCH_UNAVAILABLE";

export class SearchProviderError extends Error {
  readonly code: SearchProviderErrorCode;
  readonly provider: string;
  readonly status?: number;

  constructor(opts: {
    code: SearchProviderErrorCode;
    provider: string;
    message: string;
    status?: number;
  }) {
    super(opts.message);
    this.name = "SearchProviderError";
    this.code = opts.code;
    this.provider = opts.provider;
    this.status = opts.status;
  }
}

export type GeneralWebSearchAdapter = {
  id: string;
  provider: string;
  search(req: GeneralWebSearchRequest): Promise<GeneralWebSearchResult>;
};

export const MAX_SEARCH_RESULTS = 20;
export const DEFAULT_SEARCH_RESULTS = 10;
export const MAX_QUERY_LENGTH = 400;
