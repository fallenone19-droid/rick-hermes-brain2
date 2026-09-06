/**
 * Phase 0 — error taxonomy for Rick Core.
 * Operational throws should prefer RickError so callers can branch on code.
 */

export type RickErrorCode =
  | "UNSAFE_PATH"
  | "NOT_FOUND"
  | "NOT_APPROVED"
  | "ALREADY_EXISTS"
  | "INVALID_ARGUMENT"
  | "UNKNOWN_TOOL"
  | "STRAY"
  | "PHASE_GATED"
  | "INTERNAL";

export class RickError extends Error {
  readonly code: RickErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: RickErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "RickError";
    this.code = code;
    this.details = details;
  }
}

export function isRickError(err: unknown): err is RickError {
  return err instanceof RickError;
}

export function rickErrorFromUnknown(err: unknown): RickError {
  if (isRickError(err)) return err;
  if (err instanceof Error) {
    if (/Unsafe vault path/i.test(err.message)) {
      return new RickError("UNSAFE_PATH", err.message);
    }
    if (/not approved|Rejected:/i.test(err.message)) {
      return new RickError("NOT_APPROVED", err.message);
    }
    if (/not found/i.test(err.message)) {
      return new RickError("NOT_FOUND", err.message);
    }
    if (/already exists/i.test(err.message)) {
      return new RickError("ALREADY_EXISTS", err.message);
    }
    if (/STRAY/i.test(err.message)) {
      return new RickError("STRAY", err.message);
    }
    return new RickError("INTERNAL", err.message);
  }
  return new RickError("INTERNAL", String(err));
}

export function formatRickError(err: RickError): string {
  const detail =
    err.details && Object.keys(err.details).length
      ? ` ${JSON.stringify(err.details)}`
      : "";
  return `[${err.code}] ${err.message}${detail}`;
}
